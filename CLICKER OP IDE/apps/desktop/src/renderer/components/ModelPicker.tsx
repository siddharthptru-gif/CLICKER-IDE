import type { ProviderConfig } from '@clicker/shared';

/**
 * A grouped picker primitive: renders an HTML <select> with <optgroup> per
 * provider so every dropdown across the app shares the exact same source —
 * the discovered model registry (window.clicker.model.list()).
 *
 * Encoded value format: `${providerId}|||${modelId}`. An empty string clears.
 */

export interface GroupedModelOption {
  providerId: string;
  providerName: string;
  modelId: string;
}

export const MODEL_VALUE_SEP = '|||';

export function encodeModel(ref: { providerId: string; model: string } | null | undefined): string {
  return ref ? `${ref.providerId}${MODEL_VALUE_SEP}${ref.model}` : '';
}

export function decodeModel(v: string): { providerId: string; model: string } | null {
  if (!v) return null;
  const idx = v.indexOf(MODEL_VALUE_SEP);
  if (idx === -1) return null;
  return { providerId: v.slice(0, idx), model: v.slice(idx + MODEL_VALUE_SEP.length) };
}

/** Returns providers ready to power dropdowns (active + has key + has models). */
export function activeProviders(providers: ProviderConfig[]): ProviderConfig[] {
  return providers.filter((p) => p.enabled && p.hasKey && p.models.length > 0);
}

interface Props {
  providers: ProviderConfig[];
  value: string;
  onChange: (v: string) => void;
  /** label for the empty option; defaults to 'Select model' */
  placeholder?: string;
  /** allow the user to revert to the routing default explicitly */
  allowDefault?: boolean;
  defaultLabel?: string;
  className?: string;
  disabled?: boolean;
}

/**
 * <ModelPicker /> — every selector in the IDE renders models grouped by
 * provider name. The native <optgroup> gives us VS-Code-class hierarchy with
 * zero extra UI scaffolding and plays nicely with keyboard nav.
 */
export function ModelPicker({
  providers,
  value,
  onChange,
  placeholder = 'Select model',
  allowDefault = false,
  defaultLabel = 'Use default',
  className,
  disabled,
}: Props) {
  const groups = activeProviders(providers);
  const empty = groups.length === 0;

  return (
    <select
      className={className}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled || empty}
      title={empty ? 'No models available — connect a provider' : undefined}
    >
      <option value="">{empty ? 'No model' : allowDefault ? defaultLabel : placeholder}</option>
      {groups.map((p) => (
        <optgroup key={p.id} label={p.name}>
          {p.models.map((m) => (
            <option key={m.id} value={`${p.id}${MODEL_VALUE_SEP}${m.id}`}>
              {m.id}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
