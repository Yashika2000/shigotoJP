// Optional manual smoke check: node test/live-smoke.cjs (uses the configured API key).
const { createApp, responseSchema } = require('../app');
const { GoogleGenAI } = require('@google/genai');
(async () => {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const server = createApp({ generate: async prompt => {
    const result = await ai.models.generateContent({ model: 'gemini-2.5-flash', contents: prompt, config: { responseMimeType: 'application/json', responseJsonSchema: responseSchema, httpOptions: { timeout: 55000 } } });
    if (process.env.DEBUG_TRANSLATION === '1') console.log(result.text);
    return result;
  } }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    for (const [direction, text] of [['translate', 'The review is complete. Please check the results.'], ['understand', '確認が完了しました。結果をご確認ください。']]) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/translate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, direction }) });
      const data = await response.json();
      console.log(JSON.stringify({ direction, status: response.status, error: data.error, words: data.phrases?.length, patterns: data.patterns?.length, aligned: data.segments?.map(s => s.text).join('') === data.japanese }));
      if (!response.ok) process.exitCode = 1;
    }
  } finally { server.close(); }
})();
