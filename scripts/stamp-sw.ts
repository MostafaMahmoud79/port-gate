/* Stamp the service worker with this build's id so each deploy gets its own
   cache and the previous one is cleaned up on activate. */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const file = path.resolve(import.meta.dirname, '..', 'dist', 'sw.js');
const stamp = Date.now().toString(36);
const src = await readFile(file, 'utf8');
await writeFile(file, src.replace('__BUILD__', stamp));
console.log('sw.js stamped', stamp);
