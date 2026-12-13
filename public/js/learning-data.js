(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LearningData = factory();
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  const empty = () => ({ translations: [], learned: [], recall: [] });
  const identity = t => JSON.stringify([t.savedAt, t.direction, t.input, t.japanese, t.meaning]);
  const wordKey = p => `${p.jp.normalize('NFKC')}|${p.reading.normalize('NFKC')}`;
  function string(value, max = 100000) {
    if (typeof value !== 'string' || value.length > max) throw new Error('The backup contains an invalid or oversized text field.');
    return value;
  }
  function rows(value, fields, limit = 2000) {
    if (!Array.isArray(value) || value.length > limit) throw new Error('The backup contains an invalid list.');
    return value.map(row => {
      if (!row || typeof row !== 'object') throw new Error('The backup contains an invalid entry.');
      return Object.fromEntries(fields.map(field => [field, string(row[field], 10000)]));
    });
  }
  function normalize(value) {
    if (!value || !Array.isArray(value.translations) || !Array.isArray(value.learned) || value.translations.length > 10000 || value.learned.length > 50000) throw new Error('Choose a valid ShigotoJP learning backup.');
    const translations = value.translations.map(t => {
      if (!t || !['translate', 'understand'].includes(t.direction) || typeof t.savedAt !== 'string' || !Number.isFinite(Date.parse(t.savedAt))) throw new Error('A translation has an invalid direction or save date.');
      const result = { direction: t.direction, savedAt: new Date(t.savedAt).toISOString() };
      for (const field of ['input', 'japanese', 'meaning', 'hiragana', 'romaji']) result[field] = string(t[field]);
      result.phrases = rows(t.phrases, ['jp', 'reading', 'romaji', 'en']);
      result.patterns = rows(t.patterns, ['title', 'note', 'example', 'meaning']);
      result.segments = rows(t.segments || [], ['text', 'reading', 'romaji'], 20000);
      if (t.tone && typeof t.tone === 'object' && !Array.isArray(t.tone)) {
        result.tone = Object.fromEntries(Object.entries(t.tone).filter(([key]) => ['overall', 'relationship', 'urgency', 'expected_action'].includes(key)).map(([k, v]) => [k, string(v, 10000)]));
      } else result.tone = {};
      return result;
    });
    const recall = new Map();
    for (const id of value.learned) recall.set(string(id, 20000), { word: id, remembered: true, updatedAt: '1970-01-01T00:00:00.000Z' });
    if (value.recall !== undefined && (!Array.isArray(value.recall) || value.recall.length > 50000)) throw new Error('The backup contains invalid recall progress.');
    for (const entry of value.recall || []) {
      if (!entry || typeof entry.remembered !== 'boolean' || typeof entry.updatedAt !== 'string' || !Number.isFinite(Date.parse(entry.updatedAt)) || Date.parse(entry.updatedAt) > Date.now() + 300000) throw new Error('The backup contains invalid recall progress.');
      const row = { word: string(entry.word, 20000), remembered: entry.remembered, updatedAt: new Date(entry.updatedAt).toISOString() };
      const previous = recall.get(row.word);
      if (!previous || row.updatedAt > previous.updatedAt || row.updatedAt === previous.updatedAt && !row.remembered) recall.set(row.word, row);
    }
    const entries = [...recall.values()];
    return { translations: [...new Map(translations.map(t => [identity(t), t])).values()], learned: entries.filter(r => r.remembered).map(r => r.word), recall: entries };
  }
  function merge(left, right) {
    const a = normalize(left), b = normalize(right);
    return normalize({ translations: [...new Map([...a.translations, ...b.translations].map(t => [identity(t), t])).values()], learned: [], recall: [...a.recall, ...b.recall] });
  }
  function mark(bank, word, remembered) {
    const data = normalize(bank);
    const previous = data.recall.find(r => r.word === word);
    const updatedAt = new Date(Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0)).toISOString();
    data.recall = data.recall.filter(r => r.word !== word);
    data.recall.push({ word, remembered, updatedAt });
    return normalize(data);
  }
  function parseBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON. Choose a ShigotoJP backup.'); }
    if (data.format !== 'shigotojp-learning' || data.version !== 1) throw new Error('This backup format or version is not supported.');
    return normalize(data.progress);
  }
  const backup = progress => JSON.stringify({ format: 'shigotojp-learning', version: 1, exportedAt: new Date().toISOString(), progress: normalize(progress) }, null, 2);
  return { empty, identity, wordKey, normalize, merge, mark, parseBackup, backup };
});
