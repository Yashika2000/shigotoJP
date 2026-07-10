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


const modeConfig = {
  translate: {
    title: 'Translate to Japanese',
    inputTitle: '⚡ Translate to Japanese',
    placeholder: 'Paste your English daily report here...',
    button: '⚡ Translate Now',

    mainTab: '📝 ひらがな',
    secondaryTab: 'JP 日本語',
    meaningTab: '💡 Meaning',
    patternsTab: '🔤 Patterns',

    mainCardLabel: 'HIRAGANA / PHONETIC',
    mainPlaceholder: 'Hiragana will appear here.',

    secondaryCardLabel: 'JAPANESE TEXT',
    secondaryPlaceholder: 'Japanese text will appear here.',

    meaningCardLabel: 'ENGLISH MEANING',
    meaningPlaceholder: 'English meaning will appear here.',

    patternsCardLabel: 'GRAMMAR PATTERNS',
    patternsPlaceholder: 'Grammar patterns will appear here.',

    breakdownTitle: 'Vocabulary Breakdown',
    readingBreakdownTitle: 'Reading Breakdown'
  },

  understand: {
    title: 'Translate to English',
    inputTitle: '⚡ Translate to English',
    placeholder: 'Paste your Japanese Slack message here...',
    button: '⚡ Translate & Explain',

    mainTab: 'English',
    secondaryTab: 'JP Hiragana',
    meaningTab: '📖 Vocabulary',
    patternsTab: '🧠 Tone',

    mainCardLabel: 'ENGLISH TRANSLATION',
    mainPlaceholder: 'English translation will appear here.',

    secondaryCardLabel: 'HIRAGANA / PHONETIC',
    secondaryPlaceholder: 'Hiragana will appear here.',

    meaningCardLabel: 'VOCABULARY BREAKDOWN',
    meaningPlaceholder: 'Vocabulary explanation will appear here.',

    patternsCardLabel: 'TONE ANALYSIS',
    patternsPlaceholder: 'Tone analysis will appear here.',

    breakdownTitle: 'Vocabulary Breakdown',
    readingBreakdownTitle: 'Reading Breakdown'
  }
};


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
  const tone = data.tone || {};

  $('#englishText').textContent = data.english;
  $('#hiraganaText').textContent = data.hiragana;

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

  $('#toneText').textContent = tone.overall || 'Tone analysis will appear here.';

  $('#toneList').innerHTML = `
    <div class="tone-box">
      <small>Relationship</small>
      <strong>${tone.relationship || '-'}</strong>
    </div>

    <div class="tone-box">
      <small>Intent</small>
      <strong>${tone.intent || '-'}</strong>
    </div>

    <div class="tone-box">
      <small>Emotion</small>
      <strong>${tone.emotion || '-'}</strong>
    </div>

    <div class="tone-box">
      <small>Urgency</small>
      <strong>${tone.urgency || '-'}</strong>
    </div>

    <div class="tone-box">
      <small>Expected Action</small>
      <strong>${tone.expected_action || '-'}</strong>
    </div>
  `;
  $('#patternList').innerHTML = '';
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

let currentMode = "translate";

const modeButtons = document.querySelectorAll(".mode-btn");

modeButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    if (btn.dataset.mode === currentMode) return;

    currentMode = btn.dataset.mode;

    modeButtons.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");

    const config = modeConfig[currentMode];

    document.getElementById("toolTitle").textContent = config.title;
    document.getElementById("inputTitle").textContent = config.inputTitle;
    document.getElementById("reportInput").placeholder = config.placeholder;
    document.getElementById("translateBtn").textContent = config.button;

    document.getElementById("mainTab").textContent = config.tabs.main;
    document.getElementById("secondaryTab").textContent = config.tabs.second;
    document.querySelector('[data-tab="meaningOutput"]').textContent = config.tabs.meaning;
    document.querySelector('[data-tab="patternsOutput"]').textContent = config.tabs.patterns;

    document.getElementById("mainCardLabel").textContent = config.mainCardLabel;
    document.getElementById("secondaryCardLabel").textContent = config.secondaryCardLabel;
    document.getElementById("meaningCardLabel").textContent = config.meaningCardLabel;
    document.getElementById("patternsCardLabel").textContent = config.patternsCardLabel;

    document.getElementById("hiraganaText").textContent = config.mainPlaceholder;
    document.getElementById("jpText").textContent = config.secondaryPlaceholder;
    document.getElementById("meaningText").textContent = config.meaningPlaceholder;
    document.getElementById("toneText").textContent = config.patternsPlaceholder;

    document.getElementById("breakdownTitle").textContent = config.breakdownTitle;
    document.getElementById("readingBreakdownTitle").textContent = config.readingBreakdownTitle;

    clearResults();
  });
});

translateBtn.addEventListener("click", async () => {

    const endpoint = modeConfig[currentMode].api;

    const response = await fetch(endpoint,{
        method:"POST",
        headers:{
            "Content-Type":"application/json"
        },
        body:JSON.stringify({
            text:reportInput.value
        })
    });

    const data = await response.json();

    if(currentMode === "translate"){
        renderResult(data);
    }else{
        renderUnderstandResult(data);
    }

});

function applyMode(mode) {
  const config = modeConfig[mode];

  $('#toolTitle').textContent = config.title;
  $('#inputTitle').textContent = config.inputTitle;
  $('#reportInput').placeholder = config.placeholder;
  $('#translateBtn').textContent = config.button;

  $('#mainTab').textContent = config.mainTab;
  $('#secondaryTab').textContent = config.secondaryTab;
  document.querySelector('[data-tab="meaningOutput"]').textContent = config.meaningTab;
  document.querySelector('[data-tab="patternsOutput"]').textContent = config.patternsTab;

  $('#mainCardLabel').textContent = config.mainCardLabel;
  $('#hiraganaText').textContent = config.mainPlaceholder;

  $('#secondaryCardLabel').textContent = config.secondaryCardLabel;
  $('#jpText').textContent = config.secondaryPlaceholder;

  $('#meaningCardLabel').textContent = config.meaningCardLabel;
  $('#meaningText').textContent = config.meaningPlaceholder;

  $('#patternsCardLabel').textContent = config.patternsCardLabel;
  $('#toneText').textContent = config.patternsPlaceholder;

  $('#breakdownTitle').textContent = config.breakdownTitle;
  $('#readingBreakdownTitle').textContent = config.readingBreakdownTitle;
}