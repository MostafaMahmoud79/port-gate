// Where the demo's state lives.
//
// By default it is this process's memory, seeded on boot: fine for a single
// long-lived server, wrong behind serverless where every cold start is a
// different world. Set PG_KV_URL and PG_KV_TOKEN and the same state is read and
// written through Upstash Redis's REST API instead, so a carrier's booking is
// still there when the guard asks for it.
//
// The base URL is a database, not a resource: state is read from
// <base>/get/<key> and written to <base>/set/<key>. Requests against the bare
// base answer 400, so both paths are built from the one variable.

// Safe in a path: letters, digits, dash and colon, no encoding needed.
const KEY = 'port-gate:demo-state';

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
  const base = (process.env.PG_KV_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.PG_KV_TOKEN || '').trim();
  if (!base || !token) {
    console.log('store: memory backend (PG_KV_URL and PG_KV_TOKEN are not both set)');
    return memory<T>();
  }
  console.log('store: shared backend at ' + base);

  const auth = { authorization: 'Bearer ' + token };
  const report = async (what: string, res: Response) => {
    let body = '';
    try { body = (await res.text()).slice(0, 300); } catch { body = '<unreadable body>'; }
    console.error('store: ' + what + ' failed, HTTP ' + res.status + ' ' + body);
  };

  return {
    name: 'kv',
    async load() {
      const res = await fetch(base + '/get/' + KEY, { headers: auth, cache: 'no-store' });
      if (!res.ok) { await report('get', res); throw new Error('kv get ' + res.status); }
      const payload: { result?: string | null } = await res.json();
      if (payload.result == null) return null;
      return JSON.parse(payload.result) as T;
    },
    async save(value) {
      const res = await fetch(base + '/set/' + KEY, {
        method: 'POST',
        headers: { ...auth, 'content-type': 'text/plain' },
        body: JSON.stringify(value)
      });
      if (!res.ok) { await report('set', res); throw new Error('kv set ' + res.status); }
    }
  };
}
