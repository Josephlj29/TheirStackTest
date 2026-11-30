import { useEffect, useMemo, useState } from 'react';
import type { ProviderDefinition } from '../../providers/types';
import { loadTheirStackSpec } from '../openapi';
import { loadSpec } from '../openapiCatalog';
import { listScenarios, type MockScenario, type ScenarioTarget } from './scenarios';

type Schema = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function loadProviderSpec(provider: ProviderDefinition): Promise<Schema> {
  return provider.workspace === 'theirstack' ? loadTheirStackSpec() : loadSpec(provider);
}

/** The provider's OpenAPI document once it has loaded; null while loading or if it cannot be loaded. Only fetched when `enabled`. */
export function useProviderSpec(provider: ProviderDefinition, enabled: boolean): Schema | null {
  const [spec, setSpec] = useState<Schema | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadProviderSpec(provider)
      .then((s) => live && setSpec(s))
      .catch(() => live && setSpec(null));
    return () => {
      live = false;
    };
  }, [provider, enabled]);

  return spec;
}

/**
 * Scenarios of one operation, read from the provider's OpenAPI document. While the document loads
 * (or if it cannot be loaded) only the scenarios that do not depend on it are listed.
 */
export function useScenarios(provider: ProviderDefinition, target: ScenarioTarget | null, enabled: boolean): MockScenario[] {
  const spec = useProviderSpec(provider, enabled);
  const key = target ? (target.kind === 'theirstack' ? `ts:${target.mode}` : `${target.method} ${target.path}`) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (enabled && target ? listScenarios(provider, spec, target) : []), [provider, spec, key, enabled]);
}
