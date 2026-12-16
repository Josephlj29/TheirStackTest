// In-memory Storage used by the tests of the key store (the test environment is node, without a DOM).

export function memoryStorage(opts: { throws?: boolean } = {}): Storage {
  const data = new Map<string, string>();
  const boom = () => {
    if (opts.throws) throw new Error('storage unavailable');
  };
  return {
    get length() {
      return data.size;
    },
    clear: () => {
      boom();
      data.clear();
    },
    getItem: (k: string) => {
      boom();
      return data.has(k) ? (data.get(k) as string) : null;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => {
      boom();
      data.delete(k);
    },
    setItem: (k: string, v: string) => {
      boom();
      data.set(k, String(v));
    },
  } as Storage;
}
