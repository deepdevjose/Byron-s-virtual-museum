import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const entry = readFileSync('index.html', 'utf8');
assert.match(entry, /lang="es"/);
assert.match(entry, /id="museum"/);
const script = entry.match(/<script type="module" src="([^"]+)"/)?.[1];
assert.ok(script && existsSync(script), 'Falta el módulo de entrada del museo');
console.log('Entrada editorial y módulo verificados.');
