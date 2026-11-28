import { useEffect, useState } from 'react';
import { serviceStatus, type ServiceStatus } from './api/theirstack';
import { Rail } from './components/Rail';
import { DEFAULT_PROVIDER_ID, PROVIDERS, getProvider, isProviderId } from './providers/registry';
import type { ProviderDefinition, ProviderId } from './providers/types';
import { CatalogWorkspace } from './workspaces/CatalogWorkspace';
import { TheirStackWorkspace } from './workspaces/TheirStackWorkspace';

const PROVIDER_KEY = 'integra-scraping-test:proveedor';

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

/** Shell: provider switcher and rail. Each provider's workspace keeps its own state once it has been opened. */
export default function App() {
  const [providerId, setProviderId] = useState<ProviderId>(readProvider);
  const [opened, setOpened] = useState<ProviderId[]>(() => [readProvider()]);
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [railSlot, setRailSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    serviceStatus().then(setStatus);
  }, []);

  const choose = (id: ProviderId) => {
    setProviderId(id);
    setOpened((list) => (list.includes(id) ? list : [...list, id]));
    writeProvider(id);
  };

  /** Credentials present on the server for a provider; null until the status is known. */
  const configured = (p: ProviderDefinition): boolean | null => (status ? status.providers[p.id] === true : null);

  return (
    <div className="app">
      <Rail providers={PROVIDERS} active={getProvider(providerId)} onProvider={choose} slotRef={setRailSlot} />

      {PROVIDERS.filter((p) => opened.includes(p.id)).map((p) =>
        p.workspace === 'theirstack' ? (
          <TheirStackWorkspace
            key={p.id}
            provider={p}
            active={p.id === providerId}
            railSlot={railSlot}
            configured={configured(p)}
            storageOk={status?.storageConfigured === true}
          />
        ) : (
          <CatalogWorkspace key={p.id} provider={p} active={p.id === providerId} railSlot={railSlot} configured={configured(p)} />
        ),
      )}
    </div>
  );
}
