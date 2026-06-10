/**
 * Heuristic agent-intent classifier — prompt §"REPLACE CHAT MODE WITH AGENT MODE".
 *
 * The default behavior of CLICKER is to ACT, not chat. When a user submits a
 * message we decide whether it's a build/edit/run instruction (→ agent runtime)
 * or a question/explanation (→ plain chat).
 *
 * This is a fast lexical heuristic, intentionally biased toward agent: it's
 * better to spin up the agent for an ambiguous "do" prompt than to leave the
 * user staring at a wall of text.
 */

const ACTION_VERBS = [
  // build / create
  'build', 'create', 'add', 'generate', 'scaffold', 'make', 'implement', 'write',
  'set up', 'setup', 'install', 'init', 'initialize', 'wire up', 'wire',
  // modify
  'fix', 'patch', 'repair', 'refactor', 'rename', 'move', 'extract', 'inline',
  'optimize', 'cleanup', 'clean up', 'simplify', 'rewrite', 'replace', 'update',
  'change', 'modify', 'edit', 'adjust', 'tweak', 'convert', 'migrate', 'port',
  // remove
  'delete', 'remove', 'drop', 'strip',
  // execute
  'run', 'execute', 'launch', 'start', 'serve', 'package', 'deploy', 'publish',
  'test', 'lint', 'format',
  // task verbs
  'do', 'go', 'apply', 'commit', 'push',
];

const QUESTION_STARTERS = [
  'what', 'why', 'how', 'when', 'where', 'who', 'which',
  'is ', 'are ', 'does ', 'do ', 'can ', 'could ', 'would ', 'should ',
  'explain', 'tell me', 'describe', 'show me where', 'help me understand',
];

const SLASH_AGENT = new Set(['/build', '/fix', '/refactor', '/test', '/run', '/install']);
const SLASH_CHAT = new Set(['/explain', '/docs', '/review']);

export type IntentKind = 'agent' | 'chat';

export interface IntentDecision {
  kind: IntentKind;
  /** confidence 0..1 — used only for telemetry/UI hints */
  confidence: number;
  /** which heuristic fired */
  reason: string;
}

export function classifyIntent(text: string): IntentDecision {
  const t = text.trim().toLowerCase();
  if (!t) return { kind: 'chat', confidence: 0, reason: 'empty' };

  // Slash commands take priority.
  const head = t.split(/\s+/)[0];
  if (SLASH_AGENT.has(head)) return { kind: 'agent', confidence: 0.95, reason: `slash:${head}` };
  if (SLASH_CHAT.has(head)) return { kind: 'chat', confidence: 0.9, reason: `slash:${head}` };

  // Plain question shape → chat.
  if (t.endsWith('?')) return { kind: 'chat', confidence: 0.8, reason: 'question-mark' };
  for (const q of QUESTION_STARTERS) {
    if (t.startsWith(q)) return { kind: 'chat', confidence: 0.7, reason: `q-starter:${q.trim()}` };
  }

  // Action verb anywhere in the first ~12 words → agent.
  const head12 = t.split(/\s+/).slice(0, 12).join(' ');
  for (const v of ACTION_VERBS) {
    // Word-boundary-ish match. Multi-word verbs like "set up" need substring.
    const pattern = v.includes(' ') ? v : `\\b${v}\\b`;
    const re = new RegExp(pattern, 'i');
    if (re.test(head12)) return { kind: 'agent', confidence: 0.85, reason: `verb:${v}` };
  }

  // Imperative-ish short prompt (no question, ≤ 8 words) → agent.
  if (head12.split(/\s+/).length <= 8) {
    return { kind: 'agent', confidence: 0.55, reason: 'short-imperative' };
  }

  return { kind: 'chat', confidence: 0.5, reason: 'default' };
}
