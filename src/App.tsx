import { useEffect, useMemo, useState } from 'react';
import { serviceStatus, type ServiceStatus } from './api/theirstack';
import { Rail, type Area } from './components/Rail';
import { effectiveProviders } from './lib/keys/effective';
import { countOwnKeys, useProviderKeys } from './lib/keys/store';
import { readDataMode, writeDataMode, type DataMode } from './lib/dataMode';
import { DEFAULT_PROVIDER_ID, PROVIDERS, getProvider, isProviderId } from './providers/registry';
import type { ProviderDefinition, ProviderId } from './providers/types';
import type { ProviderCode } from './lib/batch/types';
import { BatchWorkspace } from './workspaces/BatchWorkspace';
import { CatalogWorkspace } from './workspaces/CatalogWorkspace';
import { ConfigWorkspace } from './workspaces/ConfigWorkspace';
import { IndividualWorkspace } from './workspaces/IndividualWorkspace';
import { TheirStackWorkspace } from './workspaces/TheirStackWorkspace';

const PROVIDER_KEY = 'integra-scraping-test:proveedor';
const AREA_KEY = 'integra-scraping-test:area';

function readArea(): Area {
  try {
    const v = localStorage.getItem(AREA_KEY);
    return v === 'lotes' || v === 'individual' || v === 'configuracion' ? v : 'explorar';
  } catch {
    return 'explorar';
  }
}

function writeArea(area: Area) {
  try {
    localStorage.setItem(AREA_KEY, area);
  } catch {
    /* storage unavailable: the choice still works for this visit */
  }
}

function readProvider(): ProviderId {
  try {
    const v = localStorage.getItem(PROVIDER_KEY);
    if (isProviderId(v)) return v;
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_PROVIDER_ID;
}

function writeProvider(id: ProviderId) {
  try {
    localStorage.setItem(PROVIDER_KEY, id);
  } catch {
    /* storage unavailable: the choice still works for this visit */
  }
}

function readDataModes(): Record<ProviderId, DataMode> {
  return Object.fromEntries(PROVIDERS.map((p) => [p.id, readDataMode(p.id)])) as Record<ProviderId, DataMode>;
}

/** Shell: provider switcher and rail. Each provider's workspace keeps its own state once it has been opened. */
export default function App() {
  const [area, setArea] = useState<Area>(readArea);
  /** The batch workspace is built the first time "Lotes" opens and then keeps its state. */
  const [batchOpened, setBatchOpened] = useState(() => readArea() === 'lotes');
  /** The individual workspace is built the first time "Individual" opens and then keeps its state. */
  const [individualOpened, setIndividualOpened] = useState(() => readArea() === 'individual');
  /** A provider chosen in the selector of Explorar arrives alone in "Individual"; the nonce makes a repeated choice count. */
  const [individualRequest, setIndividualRequest] = useState<{ provider: ProviderCode; nonce: number } | null>(null);
  const [providerId, setProviderId] = useState<ProviderId>(readProvider);
  const [opened, setOpened] = useState<ProviderId[]>(() => [readProvider()]);
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [railSlot, setRailSlot] = useState<HTMLElement | null>(null);
  const [dataModes, setDataModes] = useState<Record<ProviderId, DataMode>>(readDataModes);
  const browserKeys = useProviderKeys();
  /** The server's keys plus the ones the tester entered in this browser. */
  const effectiveStatus = useMemo(() => (status ? { ...status, providers: effectiveProviders(status.providers, browserKeys) } : null), [status, browserKeys]);

  useEffect(() => {
    serviceStatus().then(setStatus);
  }, []);

  const chooseArea = (next: Area) => {
    setArea(next);
    if (next === 'lotes') setBatchOpened(true);
    if (next === 'individual') setIndividualOpened(true);
    writeArea(next);
  };

  const openIndividual = (provider: ProviderCode) => {
    setIndividualRequest((r) => ({ provider, nonce: (r?.nonce ?? 0) + 1 }));
    chooseArea('individual');
  };

  const choose = (id: ProviderId) => {
    setProviderId(id);
    setOpened((list) => (list.includes(id) ? list : [...list, id]));
    writeProvider(id);
  };

  /** A key is available for the provider (the server's or the tester's); null until the server status is known. */
  const configured = (p: ProviderDefinition): boolean | null => (browserKeys[p.id] ? true : effectiveStatus ? effectiveStatus.providers[p.id] === true : null);

  /** Real data needs a key for the provider; without it a saved "Reales" falls back to the documented examples. */
  const modeOf = (p: ProviderDefinition): DataMode => (dataModes[p.id] === 'real' && configured(p) !== true ? 'examples' : dataModes[p.id]);

  const chooseDataMode = (id: ProviderId, mode: DataMode) => {
    setDataModes((all) => ({ ...all, [id]: mode }));
    writeDataMode(id, mode);
  };

  const active = getProvider(providerId);

  return (
    <div className="app">
      <Rail
        area={area}
        onArea={chooseArea}
        onIndividual={openIndividual}
        providers={PROVIDERS}
        active={active}
        onProvider={choose}
        slotRef={setRailSlot}
        dataMode={modeOf(active)}
        realAvailable={configured(active) === true}
        ownKeyCount={countOwnKeys(browserKeys)}
        onDataMode={(mode) => chooseDataMode(active.id, mode)}
      />

      {PROVIDERS.filter((p) => opened.includes(p.id)).map((p) =>
        p.workspace === 'theirstack' ? (
          <TheirStackWorkspace
            key={p.id}
            provider={p}
            active={area === 'explorar' && p.id === providerId}
            railSlot={railSlot}
            configured={configured(p)}
            dataMode={modeOf(p)}
            storageOk={status ? status.storageConfigured : null}
            onOpenSettings={() => chooseArea('configuracion')}
          />
        ) : (
          <CatalogWorkspace
            key={p.id}
            provider={p}
            active={area === 'explorar' && p.id === providerId}
            railSlot={railSlot}
            configured={configured(p)}
            dataMode={modeOf(p)}
            storageOk={status ? status.storageConfigured : null}
            onOpenSettings={() => chooseArea('configuracion')}
          />
        ),
      )}

      {area === 'configuracion' && <ConfigWorkspace serverProviders={status ? status.providers : null} storageOk={status ? status.storageConfigured : null} />}

      {individualOpened && !status && area === 'individual' && (
        <main className="work" role="status">Comprobando los proveedores configurados…</main>
      )}
      {individualOpened && status && (
        <IndividualWorkspace active={area === 'individual'} railSlot={railSlot} serverProviders={status.providers} storageOk={status.storageConfigured} onOpenSettings={() => chooseArea('configuracion')} request={individualRequest} />
      )}

      {batchOpened && !status && area === 'lotes' && (
        <main className="work" role="status">Comprobando los proveedores configurados…</main>
      )}
      {batchOpened && effectiveStatus && <BatchWorkspace active={area === 'lotes'} railSlot={railSlot} status={effectiveStatus} onOpenSettings={() => chooseArea('configuracion')} />}
    </div>
  );
}
