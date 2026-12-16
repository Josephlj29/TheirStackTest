import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ServiceStatus } from '../api/theirstack';
import { CAPABILITIES, type CapabilityId } from '../components/individual/capabilities';
import type { ProviderCode } from '../lib/batch/types';
import { keyStateOf, keyStates } from '../lib/individual/keys';
import { useProviderKeys } from '../lib/keys/store';

interface Props {
  /** Only the active area shows its main part and fills the rail; the screens keep their state while the tester explores. */
  active: boolean;
  railSlot: HTMLElement | null;
  /** What the server holds: the tester's own keys come from the browser. */
  serverProviders: ServiceStatus['providers'];
  /** Whether the test database is enabled; null while unknown. */
  storageOk: boolean | null;
  onOpenSettings: () => void;
  /** The tester chose "<provider> · consulta individual" in Explorar: that provider arrives alone. */
  request: { provider: ProviderCode; nonce: number } | null;
}

/** "Individual": one record, several providers, compared. The rail lists what can be looked up; each capability is a screen of its own. */
export function IndividualWorkspace({ active, railSlot, serverProviders, storageOk, onOpenSettings, request }: Props) {
  const browserKeys = useProviderKeys();
  const states = useMemo(() => keyStates(browserKeys, serverProviders), [browserKeys, serverProviders]);
  const theirstackKey = useMemo(() => keyStateOf('theirstack', browserKeys, serverProviders), [browserKeys, serverProviders]);
  const [current, setCurrent] = useState<CapabilityId>('persona');
  const [visited, setVisited] = useState<CapabilityId[]>(['persona']);

  const choose = (id: CapabilityId) => {
    setCurrent(id);
    setVisited((v) => (v.includes(id) ? v : [...v, id]));
  };

  // Arriving from the provider selector always lands on the person screen.
  useEffect(() => {
    if (request) choose('persona');
  }, [request]);

  const preselect = request;

  return (
    <>
      {active &&
        railSlot &&
        createPortal(
          <>
            <h2 className="rail-heading" id="capabilities-heading">
              Qué consultar
            </h2>
            <ul className="presets" aria-labelledby="capabilities-heading">
              {CAPABILITIES.map((c) => (
                <li key={c.id}>
                  <button type="button" className="preset op capability" aria-current={c.id === current} onClick={() => choose(c.id)}>
                    <span className="op-name">{c.label}</span>
                    <span className="op-desc">{c.summary}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>,
          railSlot,
        )}

      <main className="work" hidden={!active}>
        {CAPABILITIES.filter((c) => visited.includes(c.id)).map((c) => (
          <div key={c.id} hidden={c.id !== current} className="ind-screen">
            {c.render({ keyStates: states, theirstackKey, storageOk, onOpenSettings, preselect })}
          </div>
        ))}
      </main>
    </>
  );
}
