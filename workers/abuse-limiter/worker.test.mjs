import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.mjs';
import { RequestBudget, ADDRESS_LIMIT, DAY_LIMIT, MONTH_LIMIT } from './requestBudget.mjs';
function fixture() {
  const db = new DatabaseSync(':memory:');
  const alarm = { at: null };
  const ctx = { storage: {
    getAlarm: async () => alarm.at,
    setAlarm: async at => { alarm.at = at; },
    sql: { exec(query, ...args) {
      const statement = db.prepare(query);
      if (/^SELECT/.test(query)) { const rows = statement.all(...args); return { toArray: () => rows }; }
      statement.run(...args); return { toArray: () => [] };
    } },
    transactionSync(callback) {
      db.exec('BEGIN');
      try { const result = callback(); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  } };
  const budget = new RequestBudget(ctx);
  const consume = async (ip = 'a'.repeat(64), instance = budget) => (await instance.fetch(new Request('https://internal', { method: 'POST', body: JSON.stringify({ ip }) }))).json();
  return { db, ctx, budget, consume, alarm };
}
test('per-address admission persists across instances and concurrent requests', async () => {
  const f = fixture();
  try {
    const decisions = await Promise.all(Array.from({ length: 25 }, () => f.consume()));
    assert.equal(decisions.filter(x => x.allowed).length, ADDRESS_LIMIT);
    assert.ok(decisions.filter(x => !x.allowed).every(x => x.scope === 'address'));
    assert.equal((await f.consume('a'.repeat(64), new RequestBudget(f.ctx))).allowed, false);
    assert.equal((await f.consume('b'.repeat(64))).allowed, true);
    f.db.prepare('UPDATE hits SET at = ?').run(Date.now() - 3600001);
    assert.equal((await f.consume()).allowed, true);
  } finally { f.db.close(); }
});
test('sitewide day and month ceilings cannot be bypassed with more addresses', async () => {
  const f = fixture();
  try {
    for (let i = 0; i < DAY_LIMIT; i++) assert.equal((await f.consume(i.toString(16).padStart(64, '0'))).allowed, true);
    assert.deepEqual(await f.consume('f'.repeat(64)).then(x => [x.allowed, x.scope]), [false, 'site']);
    const day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7);
    f.db.prepare('UPDATE totals SET count = 0 WHERE bucket = ?').run(day);
    f.db.prepare('UPDATE totals SET count = ? WHERE bucket = ?').run(MONTH_LIMIT, month);
    assert.equal((await f.consume('e'.repeat(64))).allowed, false);
    f.db.prepare('DELETE FROM totals').run();
    assert.equal((await f.consume('e'.repeat(64))).allowed, true);
  } finally { f.db.close(); }
});

test('the Worker admits 20 hits per address in an exact trailing hour', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-30T12:00:00Z') });
  const f = fixture();
  try {
    for (let i = 0; i < 20; i++) assert.deepEqual(await f.consume(), { allowed: true });
    t.mock.timers.tick(3_599_999);
    assert.deepEqual(await f.consume(), { allowed: false, scope: 'address', retryAfter: 1 });
    t.mock.timers.tick(1);
    assert.deepEqual(await f.consume(), { allowed: true });
  } finally { f.db.close(); }
});
test('an alarm deletes address digests an hour after they are written', async () => {
  const f = fixture();
  try {
    const before = Date.now();
    await f.consume('a'.repeat(64));
    assert.ok(f.alarm.at >= before + 3600000 && f.alarm.at <= Date.now() + 3600000);
    const firstAlarm = f.alarm.at;
    await f.consume('b'.repeat(64));
    assert.equal(f.alarm.at, firstAlarm, 'a pending alarm is not pushed back');
    const now = Date.now();
    f.db.prepare('UPDATE hits SET at = ? WHERE ip = ?').run(now - 3600001, 'a'.repeat(64));
    f.db.prepare('UPDATE hits SET at = ? WHERE ip = ?').run(now - 600000, 'b'.repeat(64));
    await f.budget.alarm();
    assert.deepEqual(f.db.prepare('SELECT ip FROM hits').all().map(x => x.ip), ['b'.repeat(64)]);
    assert.equal(f.alarm.at, now - 600000 + 3600000, 'rearmed for the next digest to expire');
    f.alarm.at = null;
    f.db.prepare('UPDATE hits SET at = ?').run(now - 3600001);
    await f.budget.alarm();
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM hits').get().n, 0);
    assert.equal(f.alarm.at, null, 'no alarm once nothing is left to expire');
  } finally { f.db.close(); }
});
test('worker refuses unauthenticated, oversized, invalid and unexpected requests', async () => {
  let calls = 0;
  const env = { LIMITER_SECRET: 'private-test-key', BUDGET: { idFromName: x => x, get: () => ({ fetch: () => { calls++; return Response.json({ allowed: true }); } }) } };
  const send = (path, headers = {}, body = JSON.stringify({ ip: 'a'.repeat(64) })) => worker.fetch(new Request(`https://limits.example${path}`, { method: 'POST', headers, body }), env);
  assert.equal((await send('/consume/production')).status, 401);
  assert.equal((await send('/consume/production', { Authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await send('/other')).status, 404);
  const headers = { Authorization: 'Bearer private-test-key' };
  assert.equal((await send('/consume/production', headers, 'a'.repeat(129))).status, 413);
  assert.equal((await send('/consume/production', headers, '{}')).status, 400);
  assert.equal(calls, 0);
  assert.equal((await send('/consume/production', headers)).status, 200);
  assert.equal(calls, 1);
});

test('Worker dispatch requires an exact path and method before checking credentials', async () => {
  const env = { LIMITER_SECRET: 'test-secret' };
  for (const [method, path] of [
    ['POST', '/health/production'],
    ['GET', '/consume/preview'],
    ['GET', '/health/development'],
    ['POST', '/consume/preview/'],
  ]) {
    const request = new Request(`https://limits.example${path}`, { method });
    assert.equal((await worker.fetch(request, env)).status, 404, `${method} ${path}`);
  }
});

test('Worker requires a configured secret before accessing a budget', async () => {
  const headers = { Authorization: 'Bearer test-secret' };
  const health = new Request('https://limits.example/health/production', { headers });
  const consume = new Request('https://limits.example/consume/preview', { method: 'POST', headers });
  for (const env of [{}, { LIMITER_SECRET: '' }]) {
    assert.equal((await worker.fetch(health, env)).status, 401);
    assert.equal((await worker.fetch(consume, env)).status, 401);
  }
});

test('authenticated health probes exercise storage without using any allowance', async () => {
  const f = fixture();
  const names = [];
  const env = { LIMITER_SECRET: 'test-secret', BUDGET: {
    idFromName: name => { names.push(name); return name; },
    get: () => f.budget,
  } };
  try {
    assert.equal((await worker.fetch(new Request('https://limits.example/health/production'), env)).status, 401);
    for (const environment of ['production', 'preview']) {
      const request = new Request(`https://limits.example/health/${environment}`, { headers: { Authorization: 'Bearer test-secret' } });
      assert.deepEqual(await (await worker.fetch(request, env)).json(), { healthy: true });
    }
    assert.deepEqual(names, ['production', 'preview']);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM hits').get().n, 0);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM totals').get().n, 0);
    assert.equal(f.alarm.at, null);
    for (let i = 0; i < ADDRESS_LIMIT; i++) assert.equal((await f.consume()).allowed, true);
    assert.equal((await f.consume()).allowed, false);
  } finally { f.db.close(); }
});

test('sitewide refusals use the next UTC reset and check the month first', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T23:59:15.500Z') });
  const f = fixture();
  try {
    const seed = f.db.prepare('INSERT INTO totals (bucket, count) VALUES (?, ?)');
    seed.run('2026-11-29', DAY_LIMIT);
    seed.run('2026-11', MONTH_LIMIT);
    assert.deepEqual(await f.consume(), { allowed: false, scope: 'site', retryAfter: 86445 });
    f.db.prepare('DELETE FROM totals WHERE bucket = ?').run('2026-11');
    assert.deepEqual(await f.consume(), { allowed: false, scope: 'site', retryAfter: 45 });
  } finally { f.db.close(); }
});

test('month rollover discards old totals while preserving the trailing address window', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-30T23:59:59.999Z') });
  const f = fixture();
  const ip = 'b'.repeat(64);
  try {
    for (let i = 0; i < ADDRESS_LIMIT; i++) await f.consume(ip);
    const seed = f.db.prepare('UPDATE totals SET count = ? WHERE bucket = ?');
    seed.run(DAY_LIMIT, '2026-11-30');
    seed.run(MONTH_LIMIT, '2026-11');
    t.mock.timers.tick(1);
    assert.deepEqual(await f.consume(ip), { allowed: false, scope: 'address', retryAfter: 3600 });
    assert.deepEqual(await f.consume(), { allowed: true });
    assert.deepEqual(f.db.prepare('SELECT bucket, count FROM totals ORDER BY bucket').all()
      .map(({ bucket, count }) => [bucket, count]), [['2026-12', 1], ['2026-12-01', 1]]);
  } finally { f.db.close(); }
});

test('worker enforces the byte limit on a lengthless UTF-8 request', async () => {
  const env = { LIMITER_SECRET: 'test', BUDGET: { idFromName: name => name } };
  const body = JSON.stringify({ ip: 'a'.repeat(64), note: 'é'.repeat(30) });
  assert.ok(body.length <= 128 && Buffer.byteLength(body) > 128);
  const request = new Request('https://limits.example/consume/preview', {
    method: 'POST', headers: { Authorization: 'Bearer test' }, body,
  });
  assert.equal((await worker.fetch(request, env)).status, 413);
});
