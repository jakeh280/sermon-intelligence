import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const state = await mkdtemp(join(tmpdir(), 'sermon-worker-test-'));
const runtime = spawn(process.env.WRANGLER_BIN || 'wrangler', [
  'dev', '--local', '--config', 'workers/abuse-limiter/wrangler.jsonc',
  '--ip', '127.0.0.1', '--port', '0', '--inspector-port', '0', '--persist-to', state,
  '--var', 'LIMITER_SECRET:local-test-secret',
], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
let origin;
let log = '';
let spawnError;
runtime.on('error', error => { spawnError = error; });
runtime.stdout.on('data', chunk => { log = (log + chunk).slice(-8000); });
runtime.stderr.on('data', chunk => { log = (log + chunk).slice(-8000); });
const headers = { Authorization: 'Bearer local-test-secret', 'Content-Type': 'application/json' };
const send = (path, init = {}) => fetch(`${origin}${path}`, {
  headers, signal: AbortSignal.timeout(5000), ...init,
});
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (spawnError) throw spawnError;
    if (runtime.exitCode !== null || runtime.signalCode !== null) throw Error(`Worker exited: ${log}`);
    origin = log.match(/Ready on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    if (origin) break;
    await setTimeout(200);
  }
  assert.ok(origin, `Wrangler did not report a loopback address: ${log}`);
  assert.equal((await send('/health/production', { headers: {} })).status, 401);
  for (let i = 0; i < 25; i++) {
    const health = await send('/health/production');
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { healthy: true });
  }

  const ip = 'c'.repeat(64);
  const validBody = JSON.stringify({ ip });
  const atLimit = validBody.padEnd(128);
  const invalid = await send('/consume/production', { method: 'POST', body: '{' });
  assert.equal(invalid.status, 400);

  // A streamed fetch sends no Content-Length. The valid JSON is one byte over the cap.
  const oversized = await send('/consume/production', {
    method: 'POST',
    duplex: 'half',
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(Buffer.from(atLimit));
        controller.enqueue(Buffer.from(' '));
        controller.close();
      },
    }),
  });
  assert.equal(oversized.status, 413);

  const consume = async (environment, body = validBody) => {
    const response = await send(`/consume/${environment}`, { method: 'POST', body });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.json();
  };
  assert.deepEqual(await consume('production', atLimit), { allowed: true });
  for (let i = 1; i < 20; i++) {
    assert.deepEqual(await consume('production'), { allowed: true }, `production admission ${i + 1}`);
  }
  const refused = await consume('production');
  assert.equal(refused.allowed, false);
  assert.equal(refused.scope, 'address');
  assert.equal((await consume('preview')).allowed, true);
  console.log('Cloudflare runtime passed: authentication, storage, health, body limits, hourly limits and preview isolation.');
} finally {
  if (runtime.exitCode === null && runtime.signalCode === null && !spawnError) {
    runtime.kill('SIGTERM');
    await new Promise(resolve => runtime.once('exit', resolve));
  }
  await rm(state, { recursive: true, force: true });
}
