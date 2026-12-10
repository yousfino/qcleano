import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const processes = [];
const apiOrigin = 'http://127.0.0.1:4400';
const adminOrigin = 'http://127.0.0.1:3300';

function start(args, env = {}) {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  processes.push(child);
}

async function waitFor(url, expected) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await fetch(url, { signal: AbortSignal.timeout(3500) }).catch(() => null);
    if (response?.ok && (await response.text()).includes(expected)) return;
    await delay(1000);
  }
  assert.fail(`Expected ${url} to display "${expected}"`);
}

try {
  start(['apps/api/dist/main.js'], { PORT: '4400', API_HOST: '127.0.0.1' });
  await waitFor(apiOrigin + '/health', '"status":"ok"');
  start(['apps/admin/node_modules/next/dist/bin/next', 'start', 'apps/admin', '-H', '127.0.0.1', '-p', '3300'], {
    API_ORIGIN: apiOrigin,
  });
  await waitFor(adminOrigin, 'API connected');
  processes[0].kill();
  await waitFor(adminOrigin, 'API unavailable');
  console.log('API and dashboard smoke tests passed');
} finally {
  for (const child of processes) child.kill();
}
