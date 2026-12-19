(async () => {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kanji = /[\u3400-\u9fff々]/u;
  const key = 'shigotojp.learning.v1';
  const learning = window.ShigotoLearning;
  const Data = window.LearningData;
  let toastTimer;
  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
  }
  function warning(message) {
    const el = $('#storageWarning');
    if (el) { el.hidden = false; el.textContent = message; }
  }
  function loadBank() {
    if (learning) return learning.load();
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return { translations: [], learned: [] };
      const bank = JSON.parse(raw);
      if (!Array.isArray(bank.translations) || !Array.isArray(bank.learned) || bank.translations.some(t =>
        !t || !Array.isArray(t.phrases) || !Array.isArray(t.patterns) || typeof t.japanese !== 'string' || typeof t.meaning !== 'string' ||
        t.phrases.some(p => !p || ['jp', 'reading', 'romaji', 'en'].some(k => typeof p[k] !== 'string')) ||
        t.patterns.some(p => !p || ['title', 'note', 'example', 'meaning'].some(k => typeof p[k] !== 'string')))) throw new Error('Invalid history');
      return bank;
    } catch {
      warning('Saved learning history could not be read. Existing data has been kept. Allow browser storage or restore your saved data, then refresh.');
      return null;
    }
  }
  function saveBank(bank) {
    if (learning) return learning.save(bank);
    try { localStorage.setItem(key, JSON.stringify(bank)); return true; }
    catch { warning('This translation is ready, but learning progress could not be saved. Browser storage may be full or blocked. Keep this page open to retain the result.'); return false; }
  }
  function wordKey(p) { return `${p.jp.normalize('NFKC')}|${p.reading.normalize('NFKC')}`; }
  function collect(bank) {
    const words = new Map(), patterns = new Map();
    for (const t of bank.translations) {
      const seenWords = new Set(), seenPatterns = new Set();
      for (const p of t.phrases) {
        if (!/[\u3041-\u3096\u3400-\u9fff]/u.test(p.jp)) continue;
        const id = wordKey(p);
        if (seenWords.has(id)) continue;
        seenWords.add(id);
        words.set(id, { ...p, id, count: (words.get(id)?.count || 0) + 1 });
      }
      for (const p of t.patterns) {
        if (seenPatterns.has(p.title)) continue;
        seenPatterns.add(p.title);
        patterns.set(p.title, { ...p, count: (patterns.get(p.title)?.count || 0) + 1 });
      }
    }
    return { words: [...words.values()].sort((a, b) => b.count - a.count || a.jp.localeCompare(b.jp, 'ja')), patterns: [...patterns.values()].sort((a, b) => b.count - a.count) };
  }
  function ruby(text, reading) { return reading && kanji.test(text) ? `<ruby>${escape(text)}<rt>${escape(reading)}</rt></ruby>` : escape(text); }
  function wordTable(words, learning = false, learned = []) {
    if (!words.length) return '<p class="empty-state">No words found. Translate a message to start your collection.</p>';
    return `<div class="table-scroll"><table class="word-table"><thead><tr><th>Word</th>${learning ? '<th>Kanji</th>' : ''}<th>Hiragana</th><th>${learning ? 'Meaning' : 'Reading / meaning'}</th>${learning ? '<th>Seen</th><th>Recall</th>' : ''}</tr></thead><tbody>${words.map(p => `<tr><td lang="ja">${escape(p.jp)}</td>${learning ? `<td lang="ja">${escape((p.jp.match(/[\u3400-\u9fff々]/gu) || []).join('') || '—')}</td>` : ''}<td lang="ja">${escape(p.reading)}</td><td>${learning ? '' : `<span class="muted">${escape(p.romaji)}</span><br>`}${escape(p.en)}</td>${learning ? `<td>${p.count}</td><td><button class="recall-btn ${learned.includes(p.id) ? 'remembered' : ''}" data-word="${escape(p.id)}" aria-pressed="${learned.includes(p.id)}">${learned.includes(p.id) ? 'Remembered' : 'Learning'}</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  }
  function patternCards(patterns) {
    return patterns.length ? patterns.map(p => `<article class="pattern-card"><strong lang="ja">${escape(p.title)}</strong><span>${escape(p.note)}</span><p lang="ja">${escape(p.example)}</p><span>${escape(p.meaning)}</span>${p.count ? `<small>Seen in ${p.count} translation${p.count === 1 ? '' : 's'}</small>` : ''}</article>`).join('') : '<p class="empty-state">No grammar patterns yet. Patterns from your translations will appear here.</p>';
  }

  function updateTheme() {
    const dark = document.documentElement.dataset.theme === 'dark';
    document.body.classList.toggle('dark', dark);
    $$('[data-theme-toggle]').forEach(btn => { btn.textContent = dark ? '☀' : '☾'; btn.setAttribute('aria-pressed', String(dark)); btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); });
  }
  updateTheme();
  $$('[data-theme-toggle]').forEach(btn => btn.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('shigotojp.theme', theme); } catch { toast('Theme changed for this page. Browser storage is unavailable.'); }
    updateTheme();
  }));
  $$('[data-feedback]').forEach(el => el.addEventListener('click', () => toast(el.dataset.feedback)));

  function selectTab(tab) {
    $$('.tab').forEach(t => { const active = t === tab; t.classList.toggle('active', active); t.setAttribute('aria-selected', String(active)); t.tabIndex = active ? 0 : -1; });
    $$('.tab-content').forEach(panel => panel.classList.toggle('active', panel.id === tab.dataset.tab));
  }
  $$('.tab').forEach(tab => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const tabs = $$('.tab').filter(t => !t.hidden);
      let index = tabs.indexOf(tab);
      if (event.key === 'ArrowRight') index = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') index = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = tabs.length - 1;
      else return;
      event.preventDefault(); selectTab(tabs[index]); tabs[index].focus();
    });
  });

  if (learning) await learning.ready;
  const input = $('#reportInput');
  if (input) {
    let mode = new URLSearchParams(location.search).get('direction') === 'understand' ? 'understand' : 'translate';
    const drafts = { translate: '', understand: '' }, results = { translate: null, understand: null };
    let loading = false;
    function counts() { $('#charCount').textContent = input.value.length.toLocaleString(); }
    function setError(message = '') { $('#translationError').textContent = message; $('#translationError').hidden = !message; input.setAttribute('aria-invalid', String(Boolean(message))); }
    function render() {
      const data = results[mode], en = mode === 'understand', roman = $('#readingMode').value === 'romaji';
      $('#readingTab').textContent = roman ? 'Romaji' : 'Hiragana';
      $('#readingLabel').textContent = roman ? 'Romaji reading' : 'Hiragana reading';
      $('#japaneseTab').textContent = en ? 'English' : '日本語';
      $('#meaningTab').hidden = en;
      $('.tabs').prepend(en ? $('#japaneseTab') : $('#readingTab'));
      $('#patternsTab').textContent = en ? 'Tone check' : 'Patterns';
      $('#patternsLabel').textContent = en ? 'Tone check' : 'Grammar patterns';
      $('#japaneseLabel').textContent = en ? 'English translation' : 'Japanese text';
      $('#readingText').textContent = data ? data[roman ? 'romaji' : 'hiragana'] : 'Your reading guide will appear here.';
      const jp = $('#japaneseText');
      jp.classList.toggle('hide-furigana', !$('#furiganaToggle').checked);
      if (data) jp.innerHTML = en ? escape(data.meaning) : data.segments.map(s => ruby(s.text, roman ? s.romaji : s.reading)).join('');
      else jp.textContent = en ? 'Your English translation will appear here.' : 'Your Japanese translation will appear here.';
      $('#meaningText').textContent = data?.meaning || 'The English meaning will appear here.';
      $('#vocabularyList').innerHTML = data ? wordTable(data.phrases) : '<p class="muted">Useful words from your translation, with readings and meanings.</p>';
      $('#japaneseVocabulary').innerHTML = data ? wordTable(data.phrases) : '';
      $('#patternsIntro').textContent = en ? data?.tone.overall || 'The tone and expected response will appear here.' : 'Learn how the expressions in your message work.';
      $('#patternList').innerHTML = data && !en ? patternCards(data.patterns) : '';
      $('#toneList').innerHTML = en && data ? [['relationship', 'Relationship'], ['urgency', 'Urgency'], ['expected_action', 'Expected action']].map(([key, label]) => `<div class="tone-box"><small>${label}</small><strong>${escape(data.tone[key])}</strong></div>`).join('') : '';
      $$('[data-copy]').forEach(btn => { btn.disabled = !data; });
    }
    function applyMode() {
      const en = mode === 'understand';
      $$('.mode-btn').forEach(btn => { btn.classList.toggle('active', btn.dataset.mode === mode); btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode)); });
      $('#inputTitle').textContent = en ? 'Japanese message' : 'English message';
      input.placeholder = en ? 'Paste your Japanese Slack message or workplace text…' : 'Paste your English report or workplace message…';
      input.lang = en ? 'ja' : 'en';
      $('#translateBtn').textContent = en ? 'Translate to English' : 'Translate to Japanese';
      input.value = drafts[mode]; counts(); setError(); render();
      selectTab(en ? $('#japaneseTab') : $('#readingTab'));
      $('#translationStatus').textContent = results[mode] ? 'Showing your last result in this direction.' : 'Vocabulary and grammar are saved automatically in this browser.';
    }
    function busy(value) {
      loading = value;
      $$('.mode-btn, #translateBtn, #clearBtn, #sampleBtn').forEach(btn => { btn.disabled = value; });
      input.readOnly = value;
      $('.output-panel').setAttribute('aria-busy', String(value));
      $('#translateBtn').textContent = value ? 'Translating…' : mode === 'understand' ? 'Translate to English' : 'Translate to Japanese';
      $('#progressBar').style.width = value ? '72%' : '0';
    }
    input.addEventListener('input', () => { drafts[mode] = input.value; counts(); setError(); if (results[mode]) $('#translationStatus').textContent = 'Input changed. Translate again to update the result.'; });
    $$('.mode-btn').forEach(btn => btn.addEventListener('click', () => {
      if (loading || btn.dataset.mode === mode) return;
      drafts[mode] = input.value; mode = btn.dataset.mode;
      history.replaceState(null, '', mode === 'understand' ? '/tool?direction=understand' : '/tool'); applyMode();
    }));
    $('#clearBtn').addEventListener('click', () => { input.value = ''; drafts[mode] = ''; results[mode] = null; counts(); setError(); render(); $('#translationStatus').textContent = 'Input cleared. Your learning history is still saved.'; input.focus(); });
    $('#sampleBtn').addEventListener('click', () => { input.value = mode === 'understand' ? 'お疲れ様です。こちらの資料をご確認お願いいたします。' : 'The review is complete. I am checking the results. Please confirm when you have time.'; drafts[mode] = input.value; counts(); setError(); $('#translationStatus').textContent = 'Sample added. Translate to see the result.'; });
    $('#readingMode').addEventListener('change', render);
    $('#furiganaToggle').addEventListener('change', render);
    $('#translateBtn').addEventListener('click', async () => {
      if (loading) return;
      const text = input.value.trim();
      if (!text || text.length > 10000) { setError(text ? 'Keep your message under 10,000 characters.' : 'Enter some text to translate.'); input.focus(); return; }
      if (!navigator.onLine) { setError('You are offline. Reconnect and try again. Your input is still here.'); return; }
      setError(); busy(true); $('#translationStatus').textContent = 'Translating and preparing your learning notes…';
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 65000);
      try {
        const response = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, direction: mode }), signal: controller.signal });
        let data;
        try { data = await response.json(); } catch { throw new Error(response.status === 404 ? 'The running server is outdated. Restart it to load the new translation route, then refresh this page.' : 'The server returned an unreadable response. Please try again.'); }
        if (!response.ok) throw new Error(data.error || 'Translation failed. Please try again.');
        if (!data || ['japanese', 'hiragana', 'romaji', 'meaning'].some(k => typeof data[k] !== 'string') || !Array.isArray(data.phrases) || !Array.isArray(data.patterns) || !Array.isArray(data.segments) || !data.tone) throw new Error('The translation is incomplete. Please try again.');
        results[mode] = data; render();
        const bank = loadBank();
        const saved = bank && saveBank({ ...bank, translations: [...bank.translations, { ...data, input: text, direction: mode, savedAt: new Date().toISOString() }] });
        $('#translationStatus').textContent = saved ? 'Translation ready. Vocabulary and grammar saved to your Learning Report.' : 'Translation ready. Browser saving failed; keep this page open and check the storage message.';
      } catch (error) {
        setError(error.name === 'AbortError' ? 'Translation took too long. Try a shorter message. Your input has been kept.' : error instanceof TypeError ? 'Could not reach the server. Check your connection and try again.' : error.message);
        $('#translationStatus').textContent = results[mode] ? 'Your previous result is still shown. The latest request failed.' : 'Translation was not completed. Your input has been kept.';
      } finally { clearTimeout(timer); busy(false); }
    });
    $$('[data-copy]').forEach(btn => btn.addEventListener('click', async () => {
      const data = results[mode];
      if (!data) return;
      const text = btn.dataset.copy === 'japaneseText' ? mode === 'understand' ? data.meaning : data.japanese : btn.dataset.copy === 'readingText' ? data[$('#readingMode').value] : data.meaning;
      try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); }
      catch { toast('Clipboard access failed. Select the result text to copy it.'); }
    }));
    applyMode();
  }

  if ($('#learningReport')) {
    let bank = loadBank();
    if (!bank) return;
    let practiceIndex = 0;
    function renderReport() {
      const { words, patterns } = collect(bank);
      const kanjiWords = words.filter(p => kanji.test(p.jp));
      $('#learningStats').innerHTML = [[bank.translations.length, 'Translations saved'], [words.length, 'Words collected'], [new Set(kanjiWords.flatMap(p => p.jp.match(/[\u3400-\u9fff]/gu) || [])).size, 'Kanji encountered'], [words.filter(p => bank.learned.includes(p.id)).length, 'Words remembered']].map(([value, label]) => `<div class="stat-card"><strong>${value}</strong><span>${label}</span></div>`).join('');
      $('#topWords').innerHTML = words.length ? words.slice(0, 5).map(p => `<article class="top-word"><small>Seen ${p.count} time${p.count === 1 ? '' : 's'}</small><div lang="ja">${ruby(p.jp, p.reading)}</div><p>${escape(p.en)}</p></article>`).join('') : '<div class="empty-state">Your top words will grow with every translation. <a href="/tool">Translate your first message →</a></div>';
      function filterWords() {
        const query = $('#wordSearch').value.trim().toLocaleLowerCase();
        $('#wordBank').innerHTML = wordTable(words.filter(p => [p.jp, p.reading, p.romaji, p.en].some(s => s.toLocaleLowerCase().includes(query))), true, bank.learned);
      }
      $('#wordSearch').oninput = filterWords; filterWords();
      $('#savedPatterns').innerHTML = patternCards(patterns);
      $('#translationHistory').innerHTML = bank.translations.length ? [...bank.translations].reverse().map(t => `<details class="history-card"><summary>${t.direction === 'understand' ? 'JP → EN' : 'EN → JP'} · ${escape(new Date(t.savedAt).toLocaleString())}<span>${escape(t.meaning.slice(0, 110))}</span></summary><h4>Original message</h4><p>${escape(t.input)}</p><h4>Japanese</h4><p lang="ja">${escape(t.japanese)}</p><h4>Hiragana</h4><p lang="ja">${escape(t.hiragana)}</p><h4>Romaji</h4><p>${escape(t.romaji)}</p><h4>English meaning</h4><p>${escape(t.meaning)}</p></details>`).join('') : '<p class="empty-state">Your full translations will be saved here, so you can revisit words in context.</p>';
      const practiceWords = kanjiWords.filter(p => !bank.learned.includes(p.id));
      const pool = practiceWords.length ? practiceWords : kanjiWords;
      const word = pool[practiceIndex % pool.length];
      $('#practiceCard').innerHTML = word ? `<div class="practice-word" lang="ja">${escape(word.jp)}</div><div id="practiceAnswer" hidden><strong lang="ja">${escape(word.reading)}</strong><p>${escape(word.romaji)} · ${escape(word.en)}</p><button class="recall-btn" data-word="${escape(word.id)}" aria-pressed="${bank.learned.includes(word.id)}">${bank.learned.includes(word.id) ? 'Study again' : 'I remembered it'}</button></div><div class="practice-actions"><button class="secondary-btn" id="revealAnswer">Reveal answer</button><button class="primary-btn" id="nextWord">Next word →</button></div>` : '<p class="muted">Translate a message containing kanji to start practicing.</p>';
      $('#revealAnswer')?.addEventListener('click', () => { $('#practiceAnswer').hidden = false; $('#revealAnswer').disabled = true; });
      $('#nextWord')?.addEventListener('click', () => { practiceIndex++; renderReport(); });
    }
    $('#learningReport').addEventListener('click', event => {
      const btn = event.target.closest('[data-word]');
      if (!btn) return;
      const id = btn.dataset.word;
      const latest = loadBank();
      if (!latest) return;
      const next = Data ? Data.mark(latest, id, !latest.learned.includes(id)) : { ...latest, learned: latest.learned.includes(id) ? latest.learned.filter(k => k !== id) : [...latest.learned, id] };
      if (saveBank(next)) { bank = next; renderReport(); }
    });
    window.addEventListener('storage', event => { if (event.key === key) { const latest = loadBank(); if (latest) { bank = latest; renderReport(); } } });
    learning?.subscribe(() => { const latest = loadBank(); if (latest) { bank = latest; renderReport(); } });
    $('#exportProgress')?.addEventListener('click', () => {
      try {
        const latest = loadBank();
        if (!latest) throw new Error('Learning history could not be read. Existing browser data has been kept.');
        learning.download(Data.backup(latest), `shigotojp-backup-${new Date().toISOString().slice(0, 10)}.json`);
        $('#backupStatus').textContent = 'Backup downloaded. Keep it to transfer your progress to Render or another device.';
      } catch (error) { $('#backupStatus').textContent = error.message; }
    });
    $('#importProgress')?.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        if (file.size > 10 * 1024 * 1024) throw new Error('Choose a backup smaller than 10 MB.');
        const imported = Data.parseBackup(await file.text());
        const current = loadBank();
        if (!current) throw new Error('Existing history could not be read. Import was stopped to preserve it.');
        const next = Data.merge(current, imported);
        if (!saveBank(next)) throw new Error('The merged backup could not be saved in this browser. Keep the backup file and retry after freeing browser storage.');
        bank = next; renderReport();
        $('#backupStatus').textContent = `Backup merged. ${next.translations.length - current.translations.length} new translations added. Existing progress was kept.${learning.user ? ' Check the sync status for account saving.' : ''}`;
      } catch (error) { $('#backupStatus').textContent = `Import failed: ${error.message}`; }
      finally { event.target.value = ''; }
    });
    renderReport();
  }
  if ($('#accountPage') && learning) {
    let recovery = null;
    let submitting = false;
    function accountState() {
      const signedIn = Boolean(learning.user && learning.verified);
      $('#signedOut').hidden = signedIn;
      $('#signedIn').hidden = !signedIn;
      $('#accountSubmit').disabled = !learning.available || submitting;
      $('#accountForm').hidden = !learning.available;
      $('#accountUnavailable').hidden = learning.available;
      const unconfigured = learning.connectionState === 'unconfigured';
      $('#accountUnavailableTitle').textContent = unconfigured ? 'Accounts haven’t been enabled yet' : 'Cannot connect to account storage';
      $('#accountUnavailableMessage').textContent = unconfigured
        ? 'This site is currently saving learning progress in your browser. The site owner needs to connect account storage before sign-in and registration are available. You can still open your report and export a backup.'
        : 'We could not check account availability. Check your connection and try again. Your saved browser history is kept.';
      if (signedIn) {
        $('#accountHeading').textContent = `Signed in as ${learning.user.username}`;
        const count = learning.guestCount();
        $('#migrateProgress').hidden = !count;
        $('#migrationHint').textContent = count ? `${count} guest translation${count === 1 ? '' : 's'} are saved in this browser. Upload them to this account to include them on your other devices. The guest copy will be kept.` : 'To transfer localhost progress, export it there and import the backup in Learning Report while signed in here.';
      }
    }
    learning.subscribe(accountState); accountState();
    $('#checkAccountConnection').addEventListener('click', async () => {
      $('#checkAccountConnection').disabled = true;
      try { await learning.refreshSession(); accountState(); }
      finally { $('#checkAccountConnection').disabled = false; }
    });
    $('#authAction').addEventListener('change', () => {
      const action = $('#authAction').value;
      $('#recoveryField').hidden = action !== 'recover';
      $('#recoveryCode').required = action === 'recover';
      $('#password').autocomplete = action === 'login' ? 'current-password' : 'new-password';
      $('#password').minLength = action === 'login' ? 1 : 12;
      $('#passwordLabel').textContent = action === 'recover' ? 'New password (12–128 characters)' : action === 'register' ? 'Password (12–128 characters)' : 'Password';
      $('#accountSubmit').textContent = action === 'register' ? 'Create account' : action === 'recover' ? 'Reset password' : 'Sign in';
    });
    function showError(message = '') { $('#accountError').textContent = message; $('#accountError').hidden = !message; }
    $('#accountForm').addEventListener('submit', async event => {
      event.preventDefault();
      if (submitting) return;
      submitting = true; showError(); $('#accountSubmit').disabled = true;
      try {
        const result = await learning.authenticate($('#authAction').value, { username: $('#username').value, password: $('#password').value, recoveryCode: $('#recoveryCode').value });
        $('#password').value = ''; $('#recoveryCode').value = '';
        if (result.recoveryCode) {
          recovery = { username: result.user.username, recoveryCode: result.recoveryCode };
          $('#newRecoveryCode').textContent = result.recoveryCode; $('#recoveryNotice').hidden = false;
          $('#recoveryNotice').scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        accountState();
      } catch (error) { showError(error.message); }
      finally { submitting = false; accountState(); }
    });
    $('#signOut').addEventListener('click', async () => {
      showError(); $('#signOut').disabled = true;
      try { await learning.logout(); recovery = null; $('#newRecoveryCode').textContent = ''; $('#recoveryNotice').hidden = true; accountState(); }
      catch (error) { showError(error.message); }
      finally { $('#signOut').disabled = false; }
    });
    $('#syncProgress').addEventListener('click', () => learning.refreshSession());
    $('#migrateProgress').addEventListener('click', async () => {
      showError(); $('#migrateProgress').disabled = true;
      try { await learning.migrate(); accountState(); }
      catch (error) { showError(error.message); }
      finally { $('#migrateProgress').disabled = false; }
    });
    $('#downloadRecovery').addEventListener('click', () => {
      if (recovery) learning.download(`ShigotoJP account recovery\nUsername: ${recovery.username}\nRecovery code: ${recovery.recoveryCode}\nKeep this code private. It can reset your password.\n`, `shigotojp-recovery-${recovery.username}.txt`, 'text/plain');
    });
  }
})();
