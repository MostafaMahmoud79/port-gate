/* Vercel serves outputDirectory as static files before any rewrite, so a
   dist/index.html would answer "/" and the server render would never run.
   Copy the build to static/ without index.html: assets stay static, HTML goes
   through the function. */
import { cp, rm, readdir } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const from = path.join(root, 'dist');
const to = path.join(root, 'static');

await rm(to, { recursive: true, force: true });
await cp(from, to, { recursive: true });
await rm(path.join(to, 'index.html'), { force: true });

const files = await readdir(to);
console.log('static output:', files.join(' '));
