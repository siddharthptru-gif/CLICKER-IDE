/**
 * Marketplace economy — PRD §25 (Phase 20). Paid extensions, agent packs, and
 * model presets with a publisher revenue share.
 *
 * Listings come from the Realtime Database (`marketplace/listings`) or a
 * self-hosted registry (org policy), falling back to a built-in catalog so the
 * surface is populated offline. Purchases are recorded locally; the per-listing
 * license key lives in the vault. Revenue is split publisher/platform by each
 * listing's `revenueShare`.
 *
 * Honest limit: there is no payment processor wired in, so a purchase is
 * recorded and licensed locally (a real checkout + payout settlement needs the
 * billing backend from Phase 13's Cloud Functions). Earnings aggregate sales of
 * listings published by the signed-in user from the local ledger.
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ref, get } from 'firebase/database';
import type {
  EarningsSummary,
  ListingKind,
  MarketplaceListing,
  Purchase,
  PurchaseResult,
  SimpleResult,
} from '@clicker/shared';
import { getFirebase } from '../firebase/app';
import { getCurrentUser } from '../auth/authService';
import { getPolicy } from '../enterprise/orgService';
import { setSettings } from '../settings/settingsService';
import { vaultSet, vaultGet } from '../vault/vault';
import { enqueue } from '../agent/queueService';
import { audit } from '../enterprise/auditService';
import { log } from '../output/output';

const emitter = new EventEmitter();
let purchases: Purchase[] = [];

const purchasesPath = () => join(app.getPath('userData'), 'commerce-purchases.json');
const licenseKey = (listingId: string) => `commerce.license.${listingId}`;

export function onCommerceChange(cb: () => void): () => void {
  emitter.on('change', cb);
  return () => emitter.off('change', cb);
}

export function initCommerce(): void {
  try {
    if (existsSync(purchasesPath())) purchases = JSON.parse(readFileSync(purchasesPath(), 'utf8'));
  } catch {
    purchases = [];
  }
}

function persist(): void {
  try {
    writeFileSync(purchasesPath(), JSON.stringify(purchases, null, 2));
  } catch {
    /* best-effort */
  }
  emitter.emit('change');
}

/* ------------------------------------------------------------------ *
 *  Built-in catalog (offline fallback / first-party listings)
 * ------------------------------------------------------------------ */

const BUILTIN: MarketplaceListing[] = [
  {
    id: 'clicker.pack.fullstack',
    kind: 'agent-pack',
    name: 'Full-Stack Sprint Pack',
    publisher: 'Clicker',
    version: '1.0.0',
    description: 'Ready-to-run agent goals: scaffold an API, add auth, write tests, and document.',
    rating: 4.8,
    installs: 1240,
    priceCents: 1900,
    currency: 'USD',
    revenueShare: 0.8,
    pack: [
      { title: 'Scaffold REST API', goal: 'Scaffold a REST API with CRUD routes, validation, and error handling.', mode: 'architect' },
      { title: 'Add authentication', goal: 'Add token-based authentication and a protected route to the existing API.', mode: 'agent' },
      { title: 'Generate test suite', goal: 'Generate an integration test suite covering all API routes and edge cases.', mode: 'testing' },
      { title: 'Write API docs', goal: 'Produce OpenAPI docs and a README usage guide for the API.', mode: 'document' },
    ],
  },
  {
    id: 'clicker.pack.refactor',
    kind: 'agent-pack',
    name: 'Refactor & Harden Pack',
    publisher: 'Clicker',
    version: '1.0.0',
    description: 'Behavior-preserving refactors, dead-code removal, and a security review pass.',
    rating: 4.6,
    installs: 870,
    priceCents: 1500,
    currency: 'USD',
    revenueShare: 0.8,
    pack: [
      { title: 'Refactor hotspots', goal: 'Identify and refactor the three most complex modules, preserving behavior.', mode: 'refactor' },
      { title: 'Remove dead code', goal: 'Find and remove unused exports, files, and dependencies.', mode: 'agent' },
      { title: 'Security review', goal: 'Review the codebase for security risks and propose fixes.', mode: 'review' },
    ],
  },
  {
    id: 'clicker.preset.fast-inline',
    kind: 'model-preset',
    name: 'Fast Inline Preset',
    publisher: 'Clicker',
    version: '1.0.0',
    description: 'Low-latency, low-temperature settings tuned for ghost-text and inline edits.',
    rating: 4.9,
    installs: 3200,
    priceCents: 0,
    currency: 'USD',
    revenueShare: 1,
    preset: [
      { label: 'Inline (fast)', model: { providerId: 'groq', model: 'llama-3.1-8b-instant' }, params: { temperature: 0.1, maxTokens: 512, streaming: true }, mode: 'edit' },
    ],
  },
  {
    id: 'clicker.preset.deep-architect',
    kind: 'model-preset',
    name: 'Deep Architect Preset',
    publisher: 'Clicker',
    version: '1.0.0',
    description: 'High-reasoning settings for architecture, planning, and Composer work.',
    rating: 4.7,
    installs: 1500,
    priceCents: 900,
    currency: 'USD',
    revenueShare: 0.8,
    preset: [
      { label: 'Architect (deep)', model: { providerId: 'anthropic', model: 'claude-opus-4-8' }, params: { temperature: 0.3, maxTokens: 8192, reasoning: 'high', streaming: true }, mode: 'architect' },
    ],
  },
];

/* ------------------------------------------------------------------ *
 *  Listings
 * ------------------------------------------------------------------ */

function normalize(id: string, e: Record<string, any>): MarketplaceListing {
  return {
    id,
    kind: (e.kind as ListingKind) ?? 'extension',
    name: e.name ?? id,
    publisher: e.publisher ?? 'unknown',
    version: e.version ?? '0.0.0',
    description: e.description,
    rating: e.rating ?? 0,
    installs: e.installs ?? 0,
    priceCents: e.priceCents ?? 0,
    currency: e.currency ?? 'USD',
    revenueShare: typeof e.revenueShare === 'number' ? e.revenueShare : 0.8,
    pack: e.pack,
    preset: e.preset,
  };
}

async function remoteListings(): Promise<MarketplaceListing[]> {
  // Self-hosted registry (org policy, Phase 17) overrides the RTDB listing.
  const registryUrl = getPolicy().registryUrl;
  if (registryUrl) {
    try {
      const res = await fetch(`${registryUrl.replace(/\/$/, '')}/listings.json`);
      if (res.ok) {
        const data = (await res.json()) as MarketplaceListing[];
        return Array.isArray(data) ? data : [];
      }
    } catch (err) {
      log('app', 'warn', `Self-hosted registry unavailable: ${err instanceof Error ? err.message : err}`);
    }
    return [];
  }
  try {
    const { db } = getFirebase();
    const snap = await get(ref(db, 'marketplace/listings'));
    if (!snap.exists()) return [];
    const val = snap.val() as Record<string, any>;
    return Object.entries(val).map(([id, e]) => normalize(id, e));
  } catch {
    return [];
  }
}

export async function listListings(kind?: ListingKind): Promise<MarketplaceListing[]> {
  const remote = await remoteListings();
  // Merge built-ins with remote, remote winning on id collision.
  const byId = new Map<string, MarketplaceListing>();
  for (const l of BUILTIN) byId.set(l.id, l);
  for (const l of remote) byId.set(l.id, l);
  const all = [...byId.values()];
  return kind ? all.filter((l) => l.kind === kind) : all;
}

async function findListing(listingId: string): Promise<MarketplaceListing | null> {
  return (await listListings()).find((l) => l.id === listingId) ?? null;
}

/* ------------------------------------------------------------------ *
 *  Purchases + entitlements
 * ------------------------------------------------------------------ */

export function listPurchases(): Purchase[] {
  return [...purchases].sort((a, b) => b.purchasedAt - a.purchasedAt);
}

export function owns(listingId: string): boolean {
  return purchases.some((p) => p.listingId === listingId);
}

export async function purchase(listingId: string): Promise<PurchaseResult> {
  const listing = await findListing(listingId);
  if (!listing) return { ok: false, error: 'Listing not found' };
  if (owns(listingId)) {
    return { ok: true, purchase: purchases.find((p) => p.listingId === listingId) };
  }

  const payoutCents = Math.round(listing.priceCents * listing.revenueShare);
  const purchaseRecord: Purchase = {
    id: randomUUID(),
    listingId: listing.id,
    kind: listing.kind,
    name: listing.name,
    publisher: listing.publisher,
    priceCents: listing.priceCents,
    currency: listing.currency,
    payoutCents,
    purchasedAt: Date.now(),
    licensed: true,
  };

  // Derive a deterministic, device-scoped license key and store it in the vault.
  const user = getCurrentUser();
  const license = createHash('sha256')
    .update(`${listing.id}:${user?.uid ?? 'local'}:${purchaseRecord.id}`)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase()
    .replace(/(.{4})(?=.)/g, '$1-');
  try {
    vaultSet(licenseKey(listing.id), license);
  } catch {
    purchaseRecord.licensed = false;
  }

  purchases.push(purchaseRecord);
  persist();
  audit('policy', 'purchase', `${listing.name} (${(listing.priceCents / 100).toFixed(2)} ${listing.currency})`, user?.uid ?? 'local');
  log('app', 'info', `Purchased ${listing.name} — publisher payout ${(payoutCents / 100).toFixed(2)} ${listing.currency}`);
  return { ok: true, purchase: purchaseRecord };
}

export function getLicense(listingId: string): string | null {
  try {
    return vaultGet(licenseKey(listingId));
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ *
 *  Apply owned content
 * ------------------------------------------------------------------ */

export async function applyPreset(listingId: string): Promise<SimpleResult> {
  if (!owns(listingId)) return { ok: false, error: 'Purchase this preset first' };
  const listing = await findListing(listingId);
  if (!listing || listing.kind !== 'model-preset' || !listing.preset?.length) {
    return { ok: false, error: 'Not a model-preset listing' };
  }
  const perMode: Record<string, { providerId: string; model: string }> = {};
  let firstModel = listing.preset[0].model;
  for (const entry of listing.preset) {
    if (entry.mode) perMode[entry.mode] = entry.model;
    firstModel = entry.model;
  }
  setSettings('user', {
    ai: {
      defaultModel: firstModel,
      perMode,
      temperature: listing.preset[0].params.temperature,
      maxTokens: listing.preset[0].params.maxTokens,
      reasoning: listing.preset[0].params.reasoning,
    },
  });
  log('app', 'info', `Applied model preset "${listing.name}"`);
  return { ok: true };
}

export async function installPack(listingId: string): Promise<SimpleResult> {
  if (!owns(listingId)) return { ok: false, error: 'Purchase this pack first' };
  const listing = await findListing(listingId);
  if (!listing || listing.kind !== 'agent-pack' || !listing.pack?.length) {
    return { ok: false, error: 'Not an agent-pack listing' };
  }
  for (const entry of listing.pack) {
    enqueue({ goal: entry.goal, mode: entry.mode, autoApprove: false });
  }
  log('app', 'info', `Queued ${listing.pack.length} goals from pack "${listing.name}"`);
  return { ok: true };
}

/* ------------------------------------------------------------------ *
 *  Earnings (publisher view)
 * ------------------------------------------------------------------ */

export function earnings(): EarningsSummary {
  const user = getCurrentUser();
  const me = (user?.displayName || user?.email || '').toLowerCase();
  // Sales of listings published by the signed-in user (local ledger only).
  const mine = me
    ? purchases.filter((p) => p.publisher.toLowerCase() === me)
    : [];
  const grossCents = mine.reduce((n, p) => n + p.priceCents, 0);
  const payoutCents = mine.reduce((n, p) => n + p.payoutCents, 0);
  const byListingMap = new Map<string, { listingId: string; name: string; sales: number; payoutCents: number }>();
  for (const p of mine) {
    const cur = byListingMap.get(p.listingId) ?? { listingId: p.listingId, name: p.name, sales: 0, payoutCents: 0 };
    cur.sales += 1;
    cur.payoutCents += p.payoutCents;
    byListingMap.set(p.listingId, cur);
  }
  return {
    currency: mine[0]?.currency ?? 'USD',
    grossCents,
    payoutCents,
    platformFeeCents: grossCents - payoutCents,
    sales: mine.length,
    byListing: [...byListingMap.values()].sort((a, b) => b.payoutCents - a.payoutCents),
  };
}
