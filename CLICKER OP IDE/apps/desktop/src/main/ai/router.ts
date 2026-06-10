/**
 * Model Router — PRD §12.3. Resolves which provider/model serves a given mode.
 *
 * Resolution order:
 *   1. explicit ref passed with the request, IF usable
 *   2. per-mode route the user assigned (Hub → Routing), IF usable
 *   3. global defaultModel the user assigned, IF usable
 *   4. last-resort: the only usable (provider, model) pair, IF exactly one
 *      exists. This is a *safety net* so the agent never fails with
 *      "No model assigned" when the user has clearly already configured one.
 *      It only fires when the choice is unambiguous — multiple providers /
 *      multiple models still require an explicit selection.
 *   5. null → caller surfaces an actionable error
 *
 * "Usable" means: provider exists, is enabled, has a key (or is local), is
 * allowed by org policy, and the model id is in that provider's discovered
 * model list (so a stale route to a deleted model fails fast).
 */
import type { AiMode, ModelRef } from '@clicker/shared';
import { getSettings } from '../settings/settingsService';
import { getProviders } from './modelService';
import { isProviderAllowed } from '../enterprise/orgService';

function isUsable(ref: ModelRef | null | undefined): boolean {
  if (!ref || !ref.providerId || !ref.model) return false;
  if (!isProviderAllowed(ref.providerId)) return false; // org policy (Phase 17)
  const p = getProviders().find((x) => x.id === ref.providerId);
  if (!p || !p.enabled || !p.hasKey) return false;
  // The model must actually exist on the provider — protects against routes
  // that point to a model that was discovered, then later removed/renamed.
  return p.models.some((m) => m.id === ref.model);
}

/**
 * When the user has exactly one configured model, use it. This eliminates the
 * "I selected a model and the agent still says No model assigned" failure
 * mode: the typical path is one provider, one model — so there's nothing
 * ambiguous to fall back to.
 */
function soleUsableModel(): ModelRef | null {
  const candidates: ModelRef[] = [];
  for (const p of getProviders()) {
    if (!p.enabled || !p.hasKey) continue;
    if (!isProviderAllowed(p.id)) continue;
    for (const m of p.models) {
      candidates.push({ providerId: p.id, model: m.id });
      if (candidates.length > 1) return null;
    }
  }
  return candidates.length === 1 ? candidates[0] : null;
}

export function resolveModel(mode?: AiMode, explicit?: ModelRef): ModelRef | null {
  if (isUsable(explicit)) return explicit!;
  const ai = getSettings().ai;
  if (mode && ai.perMode[mode] && isUsable(ai.perMode[mode])) return ai.perMode[mode]!;
  if (isUsable(ai.defaultModel)) return ai.defaultModel!;
  return soleUsableModel();
}

export function fallbackChain(primary: ModelRef): ModelRef[] {
  const ai = getSettings().ai;
  const chain = [primary, ...ai.fallback.filter((f) => f.providerId !== primary.providerId)];
  return chain.filter(isUsable);
}
