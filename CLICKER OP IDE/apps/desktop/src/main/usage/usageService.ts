/**
 * Usage & billing — PRD §6.14/§6.27, Phase 13. Records every AI call with a
 * cost computed from a pricing table, persists events locally, and aggregates
 * by model/mode/provider/day. Budget caps + alerts come from settings.
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiUsage, Invoice, UsageAggregate, UsageBucket, UsageEvent } from '@clicker/shared';
import { getSettings } from '../settings/settingsService';
import { log } from '../output/output';

const emitter = new EventEmitter();
let events: UsageEvent[] = [];
const MAX_EVENTS = 5000;
let lastAlertPct = 0;

/** USD per 1M tokens [input, output]. Coarse defaults; refined over time. */
const PRICING: Record<string, [number, number]> = {
  'gpt-4o': [2.5, 10],
  'gpt-4o-mini': [0.15, 0.6],
  'o3-mini': [1.1, 4.4],
  'claude-opus-4-8': [15, 75],
  'claude-sonnet-4-6': [3, 15],
  'claude-haiku-4-5-20251001': [0.8, 4],
  'gemini-2.0-flash': [0.1, 0.4],
  'gemini-1.5-pro': [1.25, 5],
  'deepseek-chat': [0.27, 1.1],
  'deepseek-reasoner': [0.55, 2.19],
};
const DEFAULT_RATE: [number, number] = [0.5, 1.5];

function priceFor(model: string): [number, number] {
  if (PRICING[model]) return PRICING[model];
  const key = Object.keys(PRICING).find((k) => model.includes(k));
  return key ? PRICING[key] : DEFAULT_RATE;
}

function filePath(): string {
  return join(app.getPath('userData'), 'usage.json');
}

export function initUsage(): void {
  if (existsSync(filePath())) {
    try {
      events = JSON.parse(readFileSync(filePath(), 'utf8'));
    } catch {
      events = [];
    }
  }
}

function persist(): void {
  try {
    writeFileSync(filePath(), JSON.stringify(events.slice(-MAX_EVENTS)));
  } catch {
    /* best-effort */
  }
  emitter.emit('change');
}

export function onUsageChange(cb: () => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}

/** Record one AI call; returns the full usage record with cost. */
export function record(input: {
  provider: string;
  model: string;
  mode: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
}): AiUsage {
  const [inRate, outRate] = priceFor(input.model);
  const cost = (input.promptTokens / 1e6) * inRate + (input.completionTokens / 1e6) * outRate;
  const event: UsageEvent = { id: randomUUID(), ...input, cost, at: Date.now() };
  events.push(event);
  if (events.length > MAX_EVENTS) events.shift();
  persist();
  checkBudget();
  return {
    provider: input.provider,
    model: input.model,
    promptTokens: input.promptTokens,
    completionTokens: input.completionTokens,
    cost,
    latencyMs: input.latencyMs,
  };
}

function monthStart(): number {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

function checkBudget(): void {
  const { monthlyBudgetUsd, alertAtPct } = getSettings().billing;
  if (!monthlyBudgetUsd) return;
  const spent = events.filter((e) => e.at >= monthStart()).reduce((s, e) => s + e.cost, 0);
  const pct = (spent / monthlyBudgetUsd) * 100;
  if (pct >= alertAtPct && lastAlertPct < alertAtPct) {
    log('app', 'warn', `Budget alert: $${spent.toFixed(2)} of $${monthlyBudgetUsd} (${pct.toFixed(0)}%)`);
  }
  lastAlertPct = pct;
}

function bucketize(within: UsageEvent[], key: (e: UsageEvent) => string): UsageBucket[] {
  const map = new Map<string, UsageBucket>();
  for (const e of within) {
    const k = key(e);
    const b = map.get(k) ?? { key: k, tokens: 0, cost: 0, requests: 0 };
    b.tokens += e.promptTokens + e.completionTokens;
    b.cost += e.cost;
    b.requests += 1;
    map.set(k, b);
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost);
}

export function aggregate(days = 30): UsageAggregate {
  const periodStart = Date.now() - days * 86400_000;
  const within = events.filter((e) => e.at >= periodStart);
  const tokens = within.reduce((s, e) => s + e.promptTokens + e.completionTokens, 0);
  const cost = within.reduce((s, e) => s + e.cost, 0);
  const avgLatencyMs = within.length ? Math.round(within.reduce((s, e) => s + e.latencyMs, 0) / within.length) : 0;

  const dailyMap = new Map<string, { day: string; tokens: number; cost: number }>();
  for (const e of within) {
    const day = new Date(e.at).toISOString().slice(0, 10);
    const d = dailyMap.get(day) ?? { day, tokens: 0, cost: 0 };
    d.tokens += e.promptTokens + e.completionTokens;
    d.cost += e.cost;
    dailyMap.set(day, d);
  }

  const monthSpent = events.filter((e) => e.at >= monthStart()).reduce((s, e) => s + e.cost, 0);
  const budgetUsd = getSettings().billing.monthlyBudgetUsd;

  return {
    tokens,
    cost,
    requests: within.length,
    avgLatencyMs,
    byModel: bucketize(within, (e) => e.model),
    byMode: bucketize(within, (e) => e.mode),
    byProvider: bucketize(within, (e) => e.provider),
    daily: [...dailyMap.values()].sort((a, b) => a.day.localeCompare(b.day)),
    periodStart,
    periodEnd: Date.now(),
    budgetUsd,
    budgetUsedPct: budgetUsd ? Math.min(100, (monthSpent / budgetUsd) * 100) : 0,
  };
}

export function getEvents(limit = 200): UsageEvent[] {
  return events.slice(-limit).reverse();
}

export function invoices(): Invoice[] {
  const map = new Map<string, Invoice>();
  for (const e of events) {
    const period = new Date(e.at).toISOString().slice(0, 7);
    const inv = map.get(period) ?? { period, tokens: 0, cost: 0, requests: 0 };
    inv.tokens += e.promptTokens + e.completionTokens;
    inv.cost += e.cost;
    inv.requests += 1;
    map.set(period, inv);
  }
  return [...map.values()].sort((a, b) => b.period.localeCompare(a.period));
}

export function clearUsage(): void {
  events = [];
  lastAlertPct = 0;
  persist();
}
