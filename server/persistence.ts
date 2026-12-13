// Where the demo's state lives.
//
// By default it is this process's memory, seeded on boot: fine for a single
// long-lived server, useless behind a serverless deployment where every cold
// start is a different world. Set PG_KV_URL and PG_KV_TOKEN and the same
// state is read and written through a REST key-value store instead, so a
// carrier's booking is still there when the guard asks for it.
//
// Nothing changes until both variables exist: the memory backend is the
// fallback, and a KV that fails to answer is logged and ignored rather than
// taking the demo down.

export interface Backend<T> {
  name: 'memory' | 'kv';
  load(): Promise<T | null>;
  save(value: T): Promise<void>;
}

const memory = <T>(): Backend<T> => ({
  name: 'memory',
  async load() { return null; },
  async save() {}
});

export function backendFromEnv<T>(): Backend<T> {
  const url = (process.env.PG_KV_URL || '').trim();
  const token = (process.env.PG_KV_TOKEN || '').trim();
  if (!url || !token) return memory<T>();

  const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  return {
    name: 'kv',
    async load() {
      const res = await fetch(url, { headers, cache: 'no-store' });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('kv load ' + res.status);
      return await res.json() as T;
    },
    async save(value) {
      const res = await fetch(url, { method: 'PUT', headers, body: JSON.stringify(value) });
      if (!res.ok) throw new Error('kv save ' + res.status);
    }
  };
}
