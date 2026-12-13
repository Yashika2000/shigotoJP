const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const D = require('../public/js/learning-data');
const alice = { id: '11111111-1111-4111-a111-111111111111', username: 'alice' };
const bob = { id: '22222222-2222-4222-a222-222222222222', username: 'bob' };
const guestKey = 'shigotojp.learning.v1';
const activeKey = 'shigotojp.active-account.v1';
const accountKey = user => `shigotojp.learning.account.${user.id}`;
const entry = input => ({ input, direction: 'translate', savedAt: '2026-01-01T00:00:00.000Z', japanese: '確認', hiragana: 'かくにん', romaji: 'kakunin', meaning: 'check', phrases: [], patterns: [], segments: [], tone: {} });
async function harness({ user = null, initial = [], remote = D.empty(), cachedUser, offline = false } = {}) {
  const values = new Map(initial);
  if (cachedUser) values.set(activeKey, JSON.stringify(cachedUser));
  const elements = new Map(['#cloudStatus', '#storageWarning', '#retrySync'].map(key => [key, { hidden: true, textContent: '', addEventListener() {} }]));
  const state = { user, remote, offline, calls: [], mismatch: false };
  const sandbox = {
    LearningData: D, console, AbortController, setTimeout: () => 1, clearTimeout() {}, location: { reload() {} },
    document: { querySelector: key => elements.get(key), querySelectorAll: () => [] },
    localStorage: { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) },
    addEventListener() {},
    async fetch(url, options) {
      state.calls.push({ url, options });
      if (state.offline) throw new Error('Connection unavailable');
      if (url === '/api/auth/session') return { ok: true, json: async () => ({ available: true, user: state.user }) };
      if (url === '/api/progress') {
        if (!state.user) return { ok: false, status: 401, json: async () => ({ error: 'Sign in again.' }) };
        if (options.headers['X-Shigoto-Account'] !== state.user.id) return { ok: false, status: 409, json: async () => ({ error: 'The account changed.' }) };
        state.remote = D.merge(state.remote, JSON.parse(options.body));
        return { ok: true, json: async () => ({ progress: state.remote }) };
      }
      if (url === '/api/auth/login') return { ok: true, json: async () => ({ user: state.user }) };
      if (url === '/api/auth/logout') { state.user = null; return { ok: true, json: async () => ({ ok: true }) }; }
      throw new Error('Unexpected request');
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync('public/js/learning-store.js', 'utf8'), sandbox);
  const store = sandbox.ShigotoLearning;
  await store.ready;
  return { store, state, values, elements };
}
test('signed-in cloud loading keeps guest history separate until explicitly migrated', async () => {
  const guest = { translations: [entry('guest entry')], learned: [] };
  const h = await harness({ user: alice, initial: [[guestKey, JSON.stringify(guest)]], remote: { translations: [entry('cloud entry')], learned: [] } });
  assert.equal(h.store.load().translations.length, 1); assert.equal(h.state.remote.translations.length, 1);
  await h.store.migrate();
  assert.equal(h.store.load().translations.length, 2); assert.equal(h.state.remote.translations.length, 2);
  assert.equal(JSON.parse(h.values.get(guestKey)).translations.length, 1);
  await h.store.migrate(); assert.equal(h.state.remote.translations.length, 2);
});
test('offline account changes stay in the account cache and upload on reconnect', async () => {
  const h = await harness({ user: alice });
  h.state.offline = true;
  assert.equal(h.store.save({ translations: [entry('offline addition')], learned: [] }), true);
  assert.equal(await h.store.sync(), false);
  assert.equal(JSON.parse(h.values.get(accountKey(alice))).translations.length, 1);
  h.state.offline = false; await h.store.refreshSession();
  assert.equal(h.state.remote.translations.length, 1); assert.match(h.store.message, /Up to date/);
});
test('switching accounts never uploads the previous account cache', async () => {
  const cached = { translations: [entry('alice private entry')], learned: [] };
  const h = await harness({ user: bob, cachedUser: alice, initial: [[accountKey(alice), JSON.stringify(cached)]] });
  assert.equal(h.store.user.id, bob.id); assert.equal(h.store.load().translations.length, 0);
  assert.equal(h.state.remote.translations.length, 0); assert.equal(JSON.parse(h.values.get(accountKey(alice))).translations.length, 1);
});
test('an account-cookie race is rejected and cannot copy data to another account', async () => {
  const h = await harness({ user: alice });
  h.state.user = bob;
  h.store.save({ translations: [entry('alice local entry')], learned: [] });
  assert.equal(await h.store.sync(), false); assert.equal(h.state.remote.translations.length, 0);
  assert.match(h.store.message, /account changed/);
});
test('corrupt stored progress is preserved instead of replaced by empty cloud history', async () => {
  const h = await harness({ user: alice, initial: [[accountKey(alice), '{broken']] });
  assert.equal(h.values.get(accountKey(alice)), '{broken'); assert.equal(h.store.load(), null);
  assert.equal(h.state.calls.filter(call => call.url === '/api/progress').length, 0);
});
test('remembered and learning changes retain timestamps through backup and sync', async () => {
  const h = await harness({ user: alice });
  h.store.save(D.mark(h.store.load(), '確認|かくにん', true)); await h.store.sync();
  assert.deepEqual(h.state.remote.learned, ['確認|かくにん']);
  const future = { word: '確認|かくにん', remembered: false, updatedAt: new Date(Date.now() + 1).toISOString() };
  h.store.save({ ...h.store.load(), recall: [future] }); await h.store.sync();
  assert.deepEqual(h.state.remote.learned, []);
  assert.equal(D.parseBackup(D.backup(h.store.load())).recall[0].remembered, false);
});
