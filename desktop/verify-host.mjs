// Exercise the same CJS worker and CLI that are shipped inside desktop kits.
import './host.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const root = mkdtempSync(join(tmpdir(), 'lexora shipped host '));
const server = createServer((_request, response) => response.end('worker ready'));
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const run = async (...args) => (await promisify(execFile)(process.execPath,
    [resolve('desktop/build/host/lexora.cjs'), 'run', ...args], {cwd: root, timeout: 20000})).stdout.trim();
  writeFileSync(join(root, 'access.json'), JSON.stringify({origins: [origin]}));
  writeFileSync(join(root, 'main.lex'), 'reply is run http get with "' + origin + '"\nSay reply\'s body');
  assert.equal(await run('main.lex', '--permissions=access.json'), 'worker ready');
  const rows = await run(resolve('projects/database/main.lex'), '--permissions=' + resolve('projects/database/access.json'));
  assert.deepEqual(JSON.parse(rows), [{id: 1, title: 'Learn Lexora'}]);
  console.log('Bundled CLI verified with loopback HTTP worker and SQLite.');
} finally {
  server.closeAllConnections();
  server.close();
  rmSync(root, {recursive: true, force: true});
}
