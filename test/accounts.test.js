const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { PostgresStore } = require('../lib/progress-store');
const { createApp } = require('../app');
const Data = require('../public/js/learning-data');

const translation = (input = 'Please check.', savedAt = '2026-01-01T00:00:00.000Z') => ({ input, savedAt, direction: 'translate', japanese: '確認します。', hiragana: 'かくにんします。', romaji: 'Kakunin shimasu.', meaning: 'I will check.', phrases: [{ jp: '確認', reading: 'かくにん', romaji: 'kakunin', en: 'check' }], patterns: [], segments: [], tone: {} });
const bank = t => ({ translations: [t], learned: [] });
function databaseStore(db) {
  const pool = {
    on() {},
    async query(sql, params) {
      if (sql.includes('CREATE TABLE')) { await db.exec(sql); return { rows: [], rowCount: 0 }; }
      const result = await db.query(sql, params);
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
    },
    async connect() { return { query: pool.query, release() {} }; },
    async end() { await db.close(); }
  };
  return new PostgresStore(null, { pool });
}
async function serve(store, options = {}) {
  const server = createApp({ store, production: false, appOrigin: 'https://shigoto.test', ...options }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(route, { body, cookie, account, origin = 'https://shigoto.test' } = {}) {
    const response = await fetch(base + route, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json', Origin: origin }), ...(cookie ? { Cookie: cookie } : {}), ...(account ? { 'X-Shigoto-Account': account } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0], headers: response.headers };
  }
  return { request, close: () => new Promise(resolve => server.close(resolve)) };
}

test('backup round trips merge without duplicating history or reviving old recall state', () => {
  const original = bank(translation());
  const remembered = Data.mark(original, '確認|かくにん', true);
  const later = { ...original, recall: [{ word: '確認|かくにん', remembered: false, updatedAt: '2026-06-01T00:00:00.000Z' }] };
  const merged = Data.merge(remembered, Data.parseBackup(Data.backup(remembered)));
  assert.equal(merged.translations.length, 1);
  assert.deepEqual(merged.learned, ['確認|かくにん']);
  const epochRemembered = { ...original, learned: ['確認|かくにん'] };
  assert.deepEqual(Data.merge(later, epochRemembered).learned, []);
  assert.throws(() => Data.parseBackup('{bad'), /valid JSON/);
  assert.throws(() => Data.parseBackup('{"format":"other","version":1}'), /not supported/);
  assert.throws(() => Data.normalize({ translations: [{ ...translation(), phrases: [null] }], learned: [] }), /invalid entry/);
});

test('PostgreSQL accounts, sessions, isolation, merging and recovery work end to end', async t => {
  let db = new PGlite(), store = databaseStore(db);
  await store.initialize(); await store.initialize();
  let service = await serve(store), alice, bob, aliceCookie, bobCookie, recoveryCode;
  try {
    await t.test('register and sign in with hashed credentials and protected cookies', async () => {
      const result = await service.request('/api/auth/register', { body: { username: 'Alice', password: 'a long test password' } });
      assert.equal(result.status, 201); alice = result.body.user; aliceCookie = result.cookie; recoveryCode = result.body.recoveryCode;
      assert.equal(alice.username, 'alice'); assert.equal(recoveryCode.length, 43);
      assert.match(result.headers.get('set-cookie'), /HttpOnly/); assert.match(result.headers.get('set-cookie'), /SameSite=Lax/);
      const stored = await store.findUser('alice'); assert.notEqual(stored.password_hash, 'a long test password'); assert.notEqual(stored.recovery_hash, recoveryCode);
      const session = await service.request('/api/auth/session', { cookie: aliceCookie }); assert.deepEqual(session.body.user, alice);
      const wrong = await service.request('/api/auth/login', { body: { username: 'alice', password: 'incorrect password' } }); assert.equal(wrong.status, 401);
      const duplicate = await service.request('/api/auth/register', { body: { username: 'ALICE', password: 'a long test password' } }); assert.equal(duplicate.status, 409);
      const short = await service.request('/api/auth/register', { body: { username: 'charlie', password: 'short' } }); assert.equal(short.status, 400);
      const second = await service.request('/api/auth/register', { body: { username: 'bob', password: 'another long password' } }); bob = second.body.user; bobCookie = second.cookie;
    });
    await t.test('only authenticated, same-origin requests may modify their own account', async () => {
      assert.equal((await service.request('/api/progress')).status, 401);
      assert.equal((await service.request('/api/progress', { body: bank(translation()), cookie: aliceCookie, account: bob.id })).status, 409);
      assert.equal((await service.request('/api/progress', { body: bank(translation()), cookie: aliceCookie, account: alice.id, origin: 'https://evil.test' })).status, 403);
      const saved = await service.request('/api/progress', { body: { ...bank(translation()), userId: bob.id }, cookie: aliceCookie, account: alice.id });
      assert.equal(saved.status, 200); assert.equal(saved.body.progress.translations.length, 1);
      assert.equal((await service.request('/api/progress', { cookie: bobCookie })).body.progress.translations.length, 0);
    });
    await t.test('repeated imports and stale devices preserve translations and latest recall state', async () => {
      const first = Data.normalize(bank(translation()));
      first.recall = [{ word: '確認|かくにん', remembered: true, updatedAt: '2026-01-01T00:00:00.000Z' }];
      for (let i = 0; i < 2; i++) assert.equal((await service.request('/api/progress', { body: first, cookie: aliceCookie, account: alice.id })).status, 200);
      const second = Data.normalize(bank(translation('The work is complete.', '2026-02-01T00:00:00.000Z')));
      second.recall = [{ word: '確認|かくにん', remembered: false, updatedAt: '2026-02-01T00:00:00.000Z' }];
      const newer = await service.request('/api/progress', { body: second, cookie: aliceCookie, account: alice.id }); assert.equal(newer.body.progress.translations.length, 2);
      const stale = await service.request('/api/progress', { body: first, cookie: aliceCookie, account: alice.id }); assert.equal(stale.body.progress.translations.length, 2); assert.deepEqual(stale.body.progress.learned, []);
      const invalid = await service.request('/api/progress', { body: { translations: [null], learned: [] }, cookie: aliceCookie, account: alice.id }); assert.equal(invalid.status, 400);
      assert.equal((await store.readProgress(alice.id)).translations.length, 2);
    });
    await t.test('a recovery code rotates the password and invalidates old sessions', async () => {
      const reset = await service.request('/api/auth/recover', { body: { username: 'alice', password: 'a new strong password', recoveryCode } });
      assert.equal(reset.status, 200); assert.notEqual(reset.body.recoveryCode, recoveryCode);
      assert.equal((await service.request('/api/progress', { cookie: aliceCookie })).status, 401);
      const reused = await service.request('/api/auth/recover', { body: { username: 'alice', password: 'a new strong password', recoveryCode } }); assert.equal(reused.status, 401);
      const login = await service.request('/api/auth/login', { body: { username: 'ALICE', password: 'a new strong password' } }); assert.equal(login.status, 200); aliceCookie = login.cookie;
      assert.equal((await service.request('/api/progress', { cookie: aliceCookie })).body.progress.translations.length, 2);
    });
    await t.test('database contents and sessions survive a database/app reload', async () => {
      const dump = await db.dumpDataDir();
      await service.close(); await store.close();
      db = new PGlite({ loadDataDir: dump }); store = databaseStore(db); await store.initialize(); service = await serve(store);
      const saved = await service.request('/api/progress', { cookie: aliceCookie }); assert.equal(saved.status, 200); assert.equal(saved.body.progress.translations.length, 2);
      const logout = await service.request('/api/auth/logout', { body: {}, cookie: aliceCookie }); assert.equal(logout.status, 200);
      assert.equal((await service.request('/api/progress', { cookie: aliceCookie })).status, 401);
    });
    await t.test('auth attempt limits persist in the database and expire', async () => {
      for (let i = 0; i < 20; i++) assert.equal(await store.allowAuth('dedicated-test-key'), true);
      assert.equal(await store.allowAuth('dedicated-test-key'), false);
      await store.pool.query("UPDATE shigoto_auth_limits SET expires_at=now()-interval '1 minute' WHERE key=$1", ['dedicated-test-key']);
      assert.equal(await store.allowAuth('dedicated-test-key'), true);
    });
    await t.test('production cookies require HTTPS and expired sessions cannot read progress', async () => {
      const secureService = await serve(store, { production: true });
      try {
        const login = await secureService.request('/api/auth/login', { body: { username: 'alice', password: 'a new strong password' } });
        assert.equal(login.status, 200); assert.match(login.headers.get('set-cookie'), /; Secure/);
        await store.pool.query("UPDATE shigoto_sessions SET expires_at=now()-interval '1 minute' WHERE user_id=$1", [alice.id]);
        assert.equal((await secureService.request('/api/progress', { cookie: login.cookie })).status, 401);
      } finally { await secureService.close(); }
    });
  } finally { await service.close(); await store.close(); }
});
test('browser saving remains available without a configured database', async () => {
  const service = await serve();
  try {
    assert.deepEqual((await service.request('/api/auth/session')).body, { available: false, user: null });
    assert.equal((await service.request('/api/auth/register', { body: { username: 'alice', password: 'a long test password' } })).status, 503);
  } finally { await service.close(); }
});
