// Where the demo's state lives.
//
// By default it is this process's memory, seeded on boot: fine for a single
// long-lived server, wrong behind serverless where every cold start is a
// different world. Set PG_KV_URL and PG_KV_TOKEN and the same state is read and
// written through Upstash Redis's REST API instead, so a carrier's booking is
// still there when the guard asks for it.
//
// One key per record, never one key for everything. A frozen instance that
// wakes up holding an old copy can then only rewrite the records it actually
// touched, instead of flattening every record written since it was frozen.
//
// The base URL is a database, not a resource: state is read from
// <base>/get/<key>, written to <base>/set/<key>, listed with <base>/keys/<pat>
// and dropped with <base>/del/<key>. Requests against the bare base answer 400.

export interface Kv {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  keys(pattern: string): Promise<string[]>;
  del(key: string): Promise<void>;
  incr(key: string): Promise<number>;
}

export function kvFromEnv(): Kv | null {
  const base = (process.env.PG_KV_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.PG_KV_TOKEN || '').trim();
  if (!base || !token) {
    console.log('store: memory backend (PG_KV_URL and PG_KV_TOKEN are not both set)');
    return null;
  }
  console.log('store: shared backend at ' + base);

  const auth = { authorization: 'Bearer ' + token };
  const report = async (what: string, path: string, res: Response) => {
    let body = '';
    try { body = (await res.text()).slice(0, 300); } catch { body = '<unreadable body>'; }
    console.error('store: ' + what + ' ' + path + ' failed, HTTP ' + res.status + ' ' + body);
  };
  const call = async (what: string, path: string, init?: RequestInit): Promise<unknown> => {
    const res = await fetch(base + path, { ...init, headers: { ...auth, ...(init?.headers || {}) }, cache: 'no-store' });
    if (!res.ok) { await report(what, path, res); throw new Error('kv ' + what + ' ' + res.status); }
    const payload: { result?: unknown } = await res.json();
    return payload.result ?? null;
  };

  return {
    async get(key) {
      const result = await call('get', '/get/' + key);
      return typeof result === 'string' ? result : null;
    },
    async set(key, value) {
      await call('set', '/set/' + key, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: value });
    },
    async keys(pattern) {
      const result = await call('keys', '/keys/' + pattern);
      return Array.isArray(result) ? result.filter((k): k is string => typeof k === 'string') : [];
    },
    async del(key) {
      await call('del', '/del/' + key, { method: 'POST' });
    },
    async incr(key) {
      const result = await call('incr', '/incr/' + key, { method: 'POST' });
      return typeof result === 'number' ? result : Number(result) || 0;
    }
  };
}
