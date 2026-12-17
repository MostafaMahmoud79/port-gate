// Object storage for the files a yard keeps: the bytes never enter the
// database, only the record of them does. The bucket is private, so a file is
// read back through this server, which checks the same session the screens use.
const base = (process.env.SUPABASE_URL || 'https://aaawvklkdjafukjbikvd.supabase.co').replace(/\/+$/, '');
const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY || '').trim();
const BUCKET = 'saha-files';

/** The free plan allows 6 MB a file; the app refuses above that with a reason. */
export const MAX_FILE_BYTES = 6 * 1024 * 1024;
export const enabled = Boolean(key);

// With no storage configured the bytes stay in this process, which is enough
// for a local run and never true on the deployment.
const memory = new Map<string, { mimeType: string; body: Buffer }>();

const auth = () => ({ authorization: 'Bearer ' + key, apikey: key });

let bucketReady = false;
async function ensureBucket(): Promise<void> {
  if (bucketReady || !enabled) return;
  const res = await fetch(base + '/storage/v1/bucket', {
    method: 'POST',
    headers: { ...auth(), 'content-type': 'application/json' },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: MAX_FILE_BYTES })
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (!/already exists|Duplicate/i.test(body)) console.error('storage: bucket create failed', res.status, body.slice(0, 200));
  }
  bucketReady = true;
}

export async function putObject(path: string, mimeType: string, body: Buffer): Promise<void> {
  if (!enabled) { memory.set(path, { mimeType, body }); return; }
  await ensureBucket();
  const res = await fetch(base + '/storage/v1/object/' + BUCKET + '/' + path, {
    method: 'POST',
    headers: { ...auth(), 'content-type': mimeType, 'x-upsert': 'true' },
    body: new Uint8Array(body)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error('storage put failed ' + res.status + ' ' + text.slice(0, 200));
  }
}

export async function getObject(path: string): Promise<{ mimeType: string; body: Buffer } | null> {
  if (!enabled) return memory.get(path) ?? null;
  const res = await fetch(base + '/storage/v1/object/' + BUCKET + '/' + path, { headers: auth() });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return { mimeType: res.headers.get('content-type') || 'application/octet-stream', body: buf };
}

export async function removeObject(path: string): Promise<void> {
  if (!enabled) { memory.delete(path); return; }
  await fetch(base + '/storage/v1/object/' + BUCKET + '/' + path, { method: 'DELETE', headers: auth() }).catch(() => undefined);
}

export async function storageHealth(): Promise<string> {
  if (!enabled) return 'memory (no storage configured)';
  try {
    const res = await fetch(base + '/storage/v1/bucket/' + BUCKET, { headers: auth() });
    return res.ok ? 'bucket ' + BUCKET : 'bucket missing (' + res.status + ')';
  } catch (e) {
    return 'unreachable: ' + (e instanceof Error ? e.message : 'unknown');
  }
}
