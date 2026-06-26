const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

function toast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

$$("[data-feedback]").forEach((el) => el.addEventListener('click', () => toast(el.dataset.feedback)));

const themeBtn = $('[data-theme-toggle]');
if (themeBtn) {
  themeBtn.addEventListener('click', () => {
    document.body.classList.toggle('dark');
    themeBtn.textContent = document.body.classList.contains('dark') ? '☀' : '☾';
    toast(document.body.classList.contains('dark') ? 'Dark mode on' : 'Light mode on');
  });
}

const input = $('#reportInput');
const charCount = $('#charCount');
const wordCount = $('#wordCount');
const translateBtn = $('#translateBtn');
const progressBar = $('#progressBar');

function updateCounts() {
  if (!input) return;
  const text = input.value.trim();
  charCount.textContent = text.length;
  wordCount.textContent = text ? text.split(/\s+/).length : 0;
}

function setLoading(isLoading) {
  if (!translateBtn) return;
  translateBtn.disabled = isLoading;
  translateBtn.textContent = isLoading ? 'Translating...' : '⚡ Translate Now';
  progressBar.style.width = isLoading ? '72%' : '100%';
  if (!isLoading) setTimeout(() => (progressBar.style.width = '0'), 550);
}

function renderDailyReportResult(data) {
  $('#jpText').textContent = data.japanese;
  $('#hiraganaText').textContent = data.hiragana;
  $('#meaningText').textContent = data.meaning;
  $('#toneText').textContent = data.tone;

  $('#phraseTable').innerHTML = `
  <table class="word-table">
    <thead>
      <tr>
        <th>Japanese</th>
        <th>Reading</th>
        <th>Meaning</th>
      </tr>
    </thead>
    <tbody>
      ${data.phrases.map(p => `
        <tr>
          <td>${p.jp}</td>
          <td>${p.reading}</td>
          <td>${p.en}</td>
        </tr>
      `).join('')}
    </tbody>
  </table>
`;

  $('#readingList').innerHTML = data.phrases.map(p => `
    <div class="phrase-card"><strong>${p.jp}</strong><span>${p.reading}</span></div>
  `).join('');


  $('#patternList').innerHTML = data.patterns.map(p => `
    <div class="pattern-card"><strong>${p.title}</strong><span>${p.note}</span></div>
  `).join('');
}
function renderUnderstandResult(data) {
  const phrases = data.phrases_english || [];

  $('#englishText').textContent = data.english;
  $('#hiraganaText').textContent = data.hiragana;
  $('#toneText').textContent = data.tone;

  $('#meaningList').innerHTML = `
  <table class="word-table">
    <thead>
      <tr>
        <th>Japanese</th>
        <th>Reading</th>
        <th>Meaning</th>
      </tr>
    </thead>
    <tbody>
      ${phrases.map(p => `
        <tr>
          <td>${p.jp}</td>
          <td>${p.hiragana}</td>
          <td>${p.en}</td>
        </tr>
      `).join('')}
    </tbody>
  </table>
`;

  $('#readingList').innerHTML = phrases.map(p => `
    <div class="phrase-card">
      <strong>${p.jp}</strong>
      <span>${p.hiragana}</span>
    </div>
  `).join('');

  $('#toneList').innerHTML = `
    <div class="pattern-card">
      <strong>Message Tone</strong>
      <span>${data.tone}</span>
    </div>
  `;
}

const pageSamples = {
  daily_report: 'Feedback handling is completed. UT is complete. Waiting for approval.',
  understand: 'お疲れ様です。こちらご確認お願いいたします。',
  translate: 'Feedback handling is completed. UT is complete. Waiting for approval.'
};

function getCurrentPageSample() {
  const path = window.location.pathname;

  if (path.includes('daily_report')) return pageSamples.daily_report;
  if (path.includes('understand')) return pageSamples.understand;
  if (path.includes('translate')) return pageSamples.translate;

  return pageSamples.daily_report;
}

if (input) {
  input.addEventListener('input', updateCounts);

  $('#sampleBtn').addEventListener('click', () => {
    input.value = getCurrentPageSample();
    updateCounts();
    toast('Sample added');
  });

  $('#clearBtn').addEventListener('click', () => {
    input.value = '';
    updateCounts();
    toast('Input cleared');
    input.focus();
  });

  translateBtn.addEventListener('click', async () => {
    if (!input.value.trim()) {
      toast('Please paste your report first');
      input.focus();
      return;
    }

    try {
      setLoading(true);
      const isUnderstandPage = window.location.pathname.includes('understand');

    const apiUrl = isUnderstandPage 
      ? '/api/understand' 
      : '/api/daily_report';

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: input.value })
    });

    const data = await response.json();

    if (!response.ok) throw new Error(data.error || 'Translation failed');

    if (isUnderstandPage) {
      renderUnderstandResult(data);
    } else {
      renderDailyReportResult(data);
    }
      toast('Translation ready ✨');
    } catch (err) {
      toast(err.message);
    } finally {
      setLoading(false);
    }
  });
}


$$('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    $$('.tab').forEach(t => t.classList.remove('active'));
    $$('.tab-content').forEach(c => c.classList.remove('active'));
    tab.classList.add('active');
    $('#' + tab.dataset.tab).classList.add('active');
    toast(`${tab.textContent.trim()} opened`);
  });
});

$$('.copy-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    const text = $('#' + btn.dataset.copy).textContent;
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard');
  });
});

