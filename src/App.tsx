import { useEffect, useState } from 'react';
import { serviceStatus, type ServiceStatus } from './api/theirstack';
import { Rail, type Area } from './components/Rail';
import { readDataMode, writeDataMode, type DataMode } from './lib/dataMode';
import { DEFAULT_PROVIDER_ID, PROVIDERS, getProvider, isProviderId } from './providers/registry';
import type { ProviderDefinition, ProviderId } from './providers/types';
import { BatchWorkspace } from './workspaces/BatchWorkspace';
import { CatalogWorkspace } from './workspaces/CatalogWorkspace';
import { TheirStackWorkspace } from './workspaces/TheirStackWorkspace';

const PROVIDER_KEY = 'integra-scraping-test:proveedor';
const AREA_KEY = 'integra-scraping-test:area';

function readArea(): Area {
  try {
    return localStorage.getItem(AREA_KEY) === 'lotes' ? 'lotes' : 'explorar';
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
  const [providerId, setProviderId] = useState<ProviderId>(readProvider);
  const [opened, setOpened] = useState<ProviderId[]>(() => [readProvider()]);
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [railSlot, setRailSlot] = useState<HTMLElement | null>(null);
  const [dataModes, setDataModes] = useState<Record<ProviderId, DataMode>>(readDataModes);

  useEffect(() => {
    serviceStatus().then(setStatus);
  }, []);

  const chooseArea = (next: Area) => {
    setArea(next);
    if (next === 'lotes') setBatchOpened(true);
    writeArea(next);
  };

  const choose = (id: ProviderId) => {
    setProviderId(id);
    setOpened((list) => (list.includes(id) ? list : [...list, id]));
    writeProvider(id);
  };

  /** Credentials present on the server for a provider; null until the status is known. */
  const configured = (p: ProviderDefinition): boolean | null => (status ? status.providers[p.id] === true : null);

  /** Real data needs the provider's key on the server; without it a saved "Reales" falls back to the documented examples. */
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
        providers={PROVIDERS}
        active={active}
        onProvider={choose}
        slotRef={setRailSlot}
        dataMode={modeOf(active)}
        realAvailable={configured(active) === true}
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
          />
        ),
      )}

      {batchOpened && <BatchWorkspace active={area === 'lotes'} railSlot={railSlot} status={status} />}
    </div>
  );
}
