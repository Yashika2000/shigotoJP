const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createLocalStore, canUseLocalStore, embeddedPool } = require('../lib/local-store');
const { hashPassword, verifyPassword } = require('../lib/accounts');

test('embedded fallback is restricted to local development without a database URL', () => {
  assert.equal(canUseLocalStore({}), true);
  for (const env of [{ NODE_ENV: 'production' }, { RENDER: 'true' }, { RENDER_EXTERNAL_URL: 'https://example.onrender.com' }, { DATABASE_URL: 'postgres://localhost/example' }]) assert.equal(canUseLocalStore(env), false);
});
test('local account passwords and progress survive closing and reopening the on-disk database', async () => {
  const base = path.resolve(__dirname, '..', '.data');
  await fs.mkdir(base, { recursive: true });
  const directory = await fs.mkdtemp(path.join(base, 'test-local-store-'));
  let store;
  try {
    store = await createLocalStore(directory);
    const user = await store.createUser('alice', await hashPassword('a long test password'), 'test-recovery-hash');
    await store.mergeProgress(user.id, { translations: [{ direction: 'translate', input: 'Check', japanese: '確認', hiragana: 'かくにん', romaji: 'kakunin', meaning: 'Check', savedAt: '2026-01-01T00:00:00.000Z', phrases: [], patterns: [], segments: [], tone: {} }], learned: [] });
    await store.close(); store = await createLocalStore(directory);
    const saved = await store.findUser('alice');
    assert.equal(saved.id, user.id);
    assert.equal(await verifyPassword('a long test password', saved.password_hash), true);
    assert.equal((await store.readProgress(user.id)).translations.length, 1);
  } finally {
    if (store) await store.close();
    // Only remove the uniquely named test database inside this project's ignored data directory.
    assert.equal(path.dirname(path.resolve(directory)), base);
    assert.ok(path.basename(directory).startsWith('test-local-store-'));
    await fs.rm(directory, { recursive: true, force: true });
  }
});
test('embedded database transactions exclude queries from concurrent requests', async () => {
  const order = [];
  const pool = embeddedPool({ async exec(sql) { order.push(sql); return [{ rows: [], affectedRows: 0 }]; }, async query(sql) { order.push(sql); return { rows: [], affectedRows: 0 }; }, async close() {} });
  const transaction = await pool.connect();
  await transaction.query('BEGIN');
  const outside = pool.query('OUTSIDE');
  await transaction.query('INSIDE'); await transaction.query('COMMIT'); transaction.release();
  await outside;
  assert.deepEqual(order, ['BEGIN', 'INSIDE', 'COMMIT', 'OUTSIDE']);
});
