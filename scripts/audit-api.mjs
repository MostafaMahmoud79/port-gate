const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const r = await (await fetch(base + '/api/audit?limit=200', { headers: { cookie } })).json();
const oldest = r.entries[r.entries.length - 1];
console.log('chain', JSON.stringify(r.chain));
console.log('oldest', JSON.stringify({ seq: oldest.seq, prevHash: oldest.prevHash, actor: oldest.actor, action: oldest.action }));
console.log('newest', JSON.stringify({ seq: r.entries[0].seq, hash: r.entries[0].hash.slice(0, 12) }));
