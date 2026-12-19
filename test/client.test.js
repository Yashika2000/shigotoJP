const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

// Small DOM harness for the client state transitions; no network or browser dependencies.
function client({ report = false, account = false, learning, storage, failStorage = false } = {}) {
  const elements = new Map();
  class Element {
    constructor(id) { this.id = id; this.textContent = ''; this.innerHTML = ''; this.value = ''; this.dataset = {}; this.listeners = {}; this.hidden = false; this.style = {}; this.checked = true; this.attrs = {}; this.classes = new Set(); this.classList = { toggle: (c, v) => { if (v ?? !this.classes.has(c)) this.classes.add(c); else this.classes.delete(c); }, add: c => this.classes.add(c), remove: c => this.classes.delete(c) }; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    setAttribute(name, value) { this.attrs[name] = value; }
    focus() {}
    prepend() {}
    click() { return this.listeners.click?.({ target: this }); }
  }
  const markup = fs.readFileSync(`views/${account ? 'account' : report ? 'learning_report' : 'tool'}.hbs`, 'utf8');
  for (const [, id] of markup.matchAll(/id="([^"]+)"/g)) elements.set('#' + id, new Element(id));
  for (const cls of ['tabs', 'output-panel']) elements.set('.' + cls, new Element(cls));
  elements.set('#toast', new Element('toast'));
  const modes = ['translate', 'understand'].map(mode => { const el = new Element(mode); el.dataset.mode = mode; return el; });
  const tabs = ['reading', 'japanese', 'meaning', 'patterns'].map(name => elements.get('#' + name + 'Tab')).filter(Boolean);
  tabs.forEach(t => { t.dataset.tab = t.id.replace('Tab', 'Output'); });
  const panels = tabs.map(t => elements.get('#' + t.dataset.tab));
  const theme = new Element('theme');
  const values = new Map(storage ? [['shigotojp.learning.v1', JSON.stringify(storage)]] : []);
  const requests = [];
  const document = {
    body: new Element('body'), documentElement: new Element('html'),
    querySelector: s => elements.get(s) || null,
    querySelectorAll: s => ({ '[data-theme-toggle]': [theme], '[data-feedback]': [], '.tab': tabs, '.tab-content': panels, '.mode-btn': modes, '[data-copy]': [], '.mode-btn, #translateBtn, #clearBtn, #sampleBtn': [...modes, ...['translateBtn', 'clearBtn', 'sampleBtn'].map(id => elements.get('#' + id))].filter(Boolean) }[s] || [])
  };
  if (!report && !account) elements.get('#readingMode').value = 'hiragana';
  const sandbox = { document, console, URLSearchParams, AbortController, location: { search: '' }, history: { replaceState() {} }, navigator: { onLine: true }, localStorage: { getItem: k => values.get(k) || null, setItem: (k, v) => { if (failStorage) throw Error('quota'); values.set(k, v); } }, setTimeout: () => 1, clearTimeout() {}, fetch: async (...args) => { requests.push(args); return sandbox.response; }, addEventListener() {} };
  sandbox.window = sandbox;
  if (learning) sandbox.ShigotoLearning = learning;
  const ready = vm.runInNewContext(fs.readFileSync('public/js/app.js', 'utf8'), sandbox);
  return { elements, modes, theme, values, requests, sandbox, ready, get: id => elements.get('#' + id) };
}
const result = { japanese: '確認します。', hiragana: 'かくにんします。', romaji: 'Kakunin shimasu.', meaning: 'I will check.', segments: [{ text: '確認', reading: 'かくにん', romaji: 'kakunin' }, { text: 'します。', reading: '', romaji: '' }], phrases: [{ jp: '確認', reading: 'かくにん', romaji: 'kakunin', en: 'check' }, { jp: 'レビュー', reading: 'レビュー', romaji: 'rebyuu', en: 'review' }], patterns: [], tone: { overall: 'Polite', relationship: 'Colleague', urgency: 'Low', expected_action: 'Check' } };
test('one click makes one request, renders ruby and persists the full result', async () => {
  const c = client(); c.get('reportInput').value = 'Please check.';
  c.sandbox.response = { ok: true, json: async () => structuredClone(result) };
  await c.get('translateBtn').click();
  assert.equal(c.requests.length, 1);
  assert.match(c.get('japaneseText').innerHTML, /<ruby>確認<rt>かくにん<\/rt><\/ruby>/);
  const bank = JSON.parse(c.values.get('shigotojp.learning.v1'));
  assert.equal(bank.translations.length, 1); assert.equal(bank.translations[0].input, 'Please check.');
  c.get('readingMode').value = 'romaji'; c.get('readingMode').listeners.change();
  assert.equal(c.get('readingText').textContent, result.romaji);
  c.modes[1].click(); assert.equal(c.get('meaningTab').hidden, true); assert.equal(c.get('reportInput').value, '');
  c.modes[0].click(); assert.equal(c.get('reportInput').value, 'Please check.'); assert.equal(c.get('meaningTab').hidden, false);
});
test('failed requests preserve input and do not save history', async () => {
  const c = client(); c.get('reportInput').value = 'Keep this input';
  c.sandbox.response = { ok: false, json: async () => ({ error: 'Rate limit reached' }) };
  await c.get('translateBtn').click();
  assert.equal(c.get('reportInput').value, 'Keep this input'); assert.equal(c.get('translationError').textContent, 'Rate limit reached');
  assert.equal(c.values.has('shigotojp.learning.v1'), false); assert.equal(c.get('translateBtn').disabled, false);
});
test('storage errors leave translated output visible with an explicit warning', async () => {
  const c = client({ failStorage: true }); c.get('reportInput').value = 'Check';
  c.sandbox.response = { ok: true, json: async () => structuredClone(result) };
  await c.get('translateBtn').click();
  assert.equal(c.get('storageWarning').hidden, false); assert.equal(c.get('meaningText').textContent, result.meaning);
});
test('report counts words across translations, omits katakana-only entries and escapes AI content', () => {
  const translation = { ...result, savedAt: new Date().toISOString(), direction: 'translate', input: '<script>bad</script>', phrases: [...result.phrases, { jp: '結果', reading: 'けっか', romaji: 'kekka', en: '<img src=x onerror=alert(1)>' }] };
  const c = client({ report: true, storage: { translations: [translation, translation], learned: [] } });
  assert.match(c.get('wordBank').innerHTML, /確認/); assert.doesNotMatch(c.get('wordBank').innerHTML, /レビュー/);
  assert.match(c.get('wordBank').innerHTML, /&lt;img/); assert.doesNotMatch(c.get('wordBank').innerHTML, /<img/);
  assert.match(c.get('topWords').innerHTML, /Seen 2 times/);
  assert.match(c.get('translationHistory').innerHTML, /&lt;script&gt;/);
});
test('theme toggles and persists across page navigation', () => {
  const c = client(); c.theme.click(); assert.equal(c.sandbox.document.documentElement.dataset.theme, 'dark');
  assert.equal(c.values.get('shigotojp.theme'), 'dark'); c.theme.click(); assert.equal(c.values.get('shigotojp.theme'), 'light');
});
test('account setup failure is explicit and retry restores the sign-in form', async () => {
  let listener;
  const learning = { ready: Promise.resolve(), user: null, available: false, verified: true, connectionState: 'unconfigured', subscribe(fn) { listener = fn; }, async refreshSession() { this.available = true; this.connectionState = 'ready'; listener(); } };
  const c = client({ account: true, learning }); await c.ready;
  assert.equal(c.get('accountSubmit').disabled, true);
  assert.equal(c.get('accountForm').hidden, true);
  assert.equal(c.get('accountUnavailable').hidden, false);
  assert.match(c.get('accountUnavailableTitle').textContent, /enabled yet/);
  await c.get('checkAccountConnection').click();
  assert.equal(c.get('accountSubmit').disabled, false);
  assert.equal(c.get('accountForm').hidden, false);
  assert.equal(c.get('accountUnavailable').hidden, true);
});
test('sign-in stays disabled while submitting even when sync status changes', async () => {
  let listener, finish, calls = 0;
  const learning = { ready: Promise.resolve(), user: null, available: true, verified: true, subscribe(fn) { listener = fn; }, guestCount: () => 0,
    authenticate() { calls++; listener(); return new Promise(resolve => { finish = () => { this.user = { id: 'test', username: 'alice' }; resolve({ user: this.user }); }; }); } };
  const c = client({ account: true, learning }); await c.ready;
  const event = { preventDefault() {} };
  const request = c.get('accountForm').listeners.submit(event);
  assert.equal(c.get('accountSubmit').disabled, true);
  await c.get('accountForm').listeners.submit(event);
  assert.equal(calls, 1);
  finish(); await request;
  assert.equal(c.get('signedIn').hidden, false);
});
