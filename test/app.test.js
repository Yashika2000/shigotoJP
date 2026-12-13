const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp, validateTranslation } = require('../app');
const fixture = {
  japanese: '確認します。', hiragana: 'かくにんします。', romaji: 'Kakunin shimasu.', meaning: 'I will check.',
  segments: [{ text: '確認', reading: 'かくにん', romaji: 'kakunin' }, { text: 'します。', reading: '', romaji: '' }],
  phrases: [{ jp: '確認', reading: 'かくにん', romaji: 'kakunin', en: 'confirmation' }],
  patterns: [{ title: '〜ます', note: 'Polite form.', example: '確認します。', meaning: 'I will check.' }],
  tone: { overall: 'Polite', relationship: 'Colleagues', urgency: 'No urgency', expected_action: 'No response required' }
};
async function withServer(generate, fn) {
  const server = createApp({ generate }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body, route = '/api/translate') => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try { await fn(base, post); } finally { await new Promise(resolve => server.close(resolve)); }
}
test('renders shared pages and redirects old translation links', async () => {
  await withServer(async () => ({ text: JSON.stringify(fixture) }), async base => {
    for (const route of ['/', '/tool', '/learning_report', '/account']) {
      const response = await fetch(base + route); assert.equal(response.status, 200);
      const html = await response.text(); assert.match(html, /data-theme-toggle/);
    }
    const response = await fetch(base + '/understand', { redirect: 'manual' });
    assert.equal(response.status, 302); assert.equal(response.headers.get('location'), '/tool?direction=understand');
    assert.equal((await fetch(base + '/missing')).status, 404);
  });
});
test('validates requests before invoking the provider', async () => {
  let calls = 0;
  await withServer(async () => { calls++; }, async (base, post) => {
    for (const body of [{}, { text: 123, direction: 'translate' }, { text: ' ', direction: 'translate' }, { text: 'x', direction: 'invalid' }, { text: 'x'.repeat(10001), direction: 'translate' }]) assert.equal((await post(body)).status, 400);
    const response = await fetch(base + '/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    assert.equal(response.status, 400); assert.equal(calls, 0);
    const oversized = await post({ text: 'x'.repeat(70000), direction: 'translate' }); assert.equal(oversized.status, 413);
  });
});
test('both translation directions return complete aligned readings', async () => {
  await withServer(async () => ({ text: JSON.stringify(fixture) }), async (base, post) => {
    for (const direction of ['translate', 'understand']) {
      const response = await post({ text: direction === 'translate' ? 'I will check.' : fixture.japanese, direction });
      assert.equal(response.status, 200); assert.deepEqual(await response.json(), fixture);
    }
    for (const route of ['/api/daily_report', '/api/understand']) assert.equal((await post({ text: fixture.japanese }, route)).status, 200);
  });
});
test('rejects broken AI responses and misaligned furigana', async () => {
  for (const data of [{}, { ...fixture, segments: [{ text: 'wrong', reading: '', romaji: '' }] }, { ...fixture, phrases: [null] }, { ...fixture, tone: {} }]) {
    await withServer(async () => ({ text: JSON.stringify(data) }), async (base, post) => {
      const response = await post({ text: 'Check', direction: 'translate' });
      assert.equal(response.status, 502); assert.match((await response.json()).error, /incomplete/);
    });
  }
});
test('maps rate limits, timeouts and provider outages to useful errors', async () => {
  for (const [error, status] of [[{ status: 429 }, 429], [{ status: 503 }, 503], [{ name: 'TimeoutError' }, 504]]) {
    await withServer(async () => { throw error; }, async (base, post) => {
      const response = await post({ text: 'Check', direction: 'translate' });
      assert.equal(response.status, status); assert.equal(typeof (await response.json()).error, 'string');
    });
  }
});
test('repairs spacing and unannotated kana while preserving exact Japanese', () => {
  const data = structuredClone(fixture);
  data.japanese = 'ご確認します。\n確認します。';
  data.segments = [...data.segments, { text: ' ', reading: '', romaji: '' }, ...structuredClone(data.segments)];
  const result = validateTranslation(data, 'translate', '');
  assert.equal(result.segments.map(s => s.text).join(''), data.japanese);
  assert.equal(result.hiragana, 'ごかくにんします。\nかくにんします。');
  const missingKanji = structuredClone(fixture);
  missingKanji.japanese = '結果を確認します。';
  assert.throws(() => validateTranslation(missingKanji, 'translate', ''), /alignment/);
});
