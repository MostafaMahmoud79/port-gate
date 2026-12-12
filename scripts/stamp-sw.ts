/* Stamp the service worker with this build's id so each deploy gets its own
   cache and the previous one is cleaned up on activate. */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

const file = path.resolve(import.meta.dirname, '..', 'dist', 'sw.js');
const stamp = Date.now().toString(36);
const src = await readFile(path.resolve(import.meta.dirname, '..', 'web', 'sw.ts'), 'utf8');
const output = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
// Registration is a classic service worker. The only export marks the source as a TS module.
await writeFile(file, output.replace(/\nexport \{\};\s*$/, '\n').replace('__BUILD__', stamp));
console.log('sw.js stamped', stamp);
