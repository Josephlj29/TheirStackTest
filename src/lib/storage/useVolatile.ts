import { useEffect, useState } from 'react';
import { getStore } from './store';

/** True when results will be lost on page reload because the active store is in memory. */
export function useVolatile(): boolean {
  const [volatile, setVolatile] = useState(false);
  useEffect(() => {
    const store = getStore();
    let live = true;
    const read = () => void store.isVolatile().then((v) => live && setVolatile(v));
    read();
    const off = store.subscribe(read);
    return () => {
      live = false;
      off();
    };
  }, []);
  return volatile;
}

export const VOLATILE_NOTE = 'Las consultas y los lotes quedan solo en memoria y se pierden al recargar o cerrar la pestaña.';
