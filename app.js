require('dotenv').config();
const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

const express = require('express');
const { engine } = require('express-handlebars');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.engine('hbs', engine({ extname: '.hbs', defaultLayout: 'main' }));
app.set('view engine', 'hbs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

app.get('/', (req, res) => res.render('landing', { title: 'Workplace Japanese' }));
app.get('/understand', (req, res) => res.render('understand', { title: 'Understand Message' }));
app.get('/daily_report', (req, res) => res.render('daily_report', { title: 'Translate Daily Report' }));
app.get('/tool', (req, res) => {
  res.render('tool', { title: 'ShigotoJP Tool' });
});

app.post('/api/daily_report', async (req, res) => {
  try {
    const input = (req.body.text || '').trim();

    if (!input) {
      return res.status(400).json({ error: 'Please paste your daily report first.' });
    }

    const prompt = `
You are a Japanese workplace language assistant.

Convert this English daily report into natural, concise Japanese for a Japanese IT project team.

Return ONLY valid JSON. No markdown.
For each phrase:
give meaning of each word.
- jp = original Japanese.
- hiragana = full hiragana reading, Keep Katakana as is, preserving the exact same line breaks and bullet formatting.
- en = English meaning of the Japanese translation. This must be English only.
- Do not put Japanese inside meaning.


Style rules:
- Use polite Japanese, but not overly formal.
- Prefer 「〜については」 over 「〜につきまして」 unless the input is very formal.
- Prefer 「依頼しました」 over 「依頼いたしました」.
- Prefer 「確認しています」 over 「確認しております」.
- Keep IT/workplace terms natural.
- Keep English meeting names like "Wrap up meeting" as English.
- Preserve bracketed task/API names exactly, but convert only their readable Japanese parts to hiragana when creating hiragana output.
- If the input says "[A and B エラーハンドリング]", translate as 「A」および「B」のエラーハンドリング, not as one long bracketed phrase.
- Do not translate "retest" as 再テスト. Use リテスト.

Important formatting rules:
- Preserve the same paragraph structure as the input.
- Preserve line breaks.
- Preserve bullet points.
- If the input has multiple sections, keep them separated.
- Hiragana must follow the same line-by-line structure as Japanese.
- Do not merge everything into one paragraph.

HIRAGANA RULES

- Convert only Japanese words to hiragana.
- Keep Katakana unchanged.
- Keep all numbers unchanged.
- Do NOT spell numbers into hiragana.

Examples:
バックログ333 → バックログ333
バックログ346 → バックログ346
API1022 → API1022
A07-API1022 → A07-API1022
MVP10 → MVP10

- Preserve technical identifiers exactly as written:
  - API names
  - Ticket IDs
  - Backlog numbers
  - Screen IDs
  - Error codes
  - Version numbers
  - Branch names

- Preserve the original formatting and line breaks exactly.
- The hiragana output should visually match the Japanese output line-by-line.

For phrases:
WORD BREAKDOWN RULES

Break important workplace expressions into meaningful learning units.

Instead of returning entire phrases, split them into the smallest meaningful vocabulary or grammar units that help someone learn Japanese.

Good examples:

言わせていただきます
↓
言う
させて
いただきます

報告せざるを得ない
↓
報告
せざるを得ない

進め方を確認しております
↓
進め方
確認
しております

ご教示いただけますでしょうか
↓
ご教示
いただけますでしょうか

レビュー中です
↓
レビュー
中
です

Return only the important learning units.

Do NOT include:
- particles (は、が、を、に、と、で、の、へ、も)
- punctuation
- quotation marks
- brackets
- commas
- numbers
- ticket IDs
- API names
- Backlog numbers
- Katakana-only technical terms
- Prioritize terms that help the user understand workplace meaning.

Do NOT return romaji.

Input:
"${input}"

JSON format:
{
  "japanese": "",
  "hiragana": "",
  "meaning": "",
  "tone": "",
  "phrases": [
    {
      "jp": "",
      "reading": "",
      "en": ""
    }
  ],
  "patterns": [
    {
      "title": "",
      "note": ""
    }
  ]
}
`;


    const result = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt
    });

    const text = result.text.replace(/```json|```/g, '').trim();
    const data = JSON.parse(text);

    res.json(data);
    console.log(JSON.stringify(data, null, 2));

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: 'AI translation failed. Please try again.'
    });
  }
});

app.post('/api/understand', async (req, res) => {
  try {
    const input = (req.body.text || '').trim();

    if (!input) {
      return res.status(400).json({ error: 'Please paste your Japanese message first.' });
    }

    const prompt = `
    You are a Japanese workplace communication assistant.

    Translate this Japanese workplace message into natural English for a foreign engineer.

    Important:
    - Do NOT summarize.
    - Do NOT explain the sender's intention.
    - Do NOT add interpretation.
    - Translate the message directly.
    - Preserve the same paragraph structure and line breaks.

    Return ONLY valid JSON. No markdown.

    HIRAGANA RULES:
    - Convert only Japanese words to hiragana.
    - Keep Katakana unchanged.
    - Keep all numbers unchanged.
    - Do NOT spell numbers into hiragana.
    - Preserve technical identifiers exactly as written:
      API names, ticket IDs, Backlog numbers, screen IDs, error codes, version numbers, branch names.
    - The hiragana output should visually match the Japanese input line-by-line.

    PHRASE RULES:
    - Extract only useful workplace Japanese expressions.
    - Focus on phrases a foreign engineer would want to learn and reuse.
    - Include business expressions, polite phrases, status expressions, important verbs, and keigo.
    - Do NOT include punctuation, brackets, quotation marks, particles, filler words, numbers, ticket IDs, API names, or Katakana-only technical words.

    Tone analysis rules:
    - Analyze the social/workplace tone of the message.
    - Explain whether the message sounds friendly, neutral, firm, urgent, corrective, warning-like, or casual.
    - Do not exaggerate.
    - Focus on what a foreign engineer needs to understand in a Japanese workplace.

    GOOD examples:
    ご確認お願いいたします
    ご教示いただけますでしょうか
    対応しています
    確認しております
    進め方を確認しています

    BAD examples:
    333
    API1022
    Backlog 346
    スタブデータ
    の
    に
    について
    、

    Input:
    "${input}"

    JSON format:
    {
      "english": "",
      "hiragana": "",
      "tone": {
        "overall": "",
        "relationship": "",
        "intent": "",
        "emotion": "",
        "urgency": "",
        "expected_action": ""
      }
      "phrases_english": [
        {
          "jp": "",
          "hiragana": "",
          "en": ""
        }
      ],
      "patterns_english": [
        {
          "title": "",
          "note": ""
        }
      ]
    }
    `;

  async function generateWithRetry(prompt, retries = 3) {
    for (let i = 0; i < retries; i++) {
      try {
        return await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt
        });
      } catch (error) {
        if (error.status === 503 && i < retries - 1) {
          await new Promise(resolve => setTimeout(resolve, 1500 * (i + 1)));
          continue;
        }
        throw error;
      }
    }
  }
    const result = await generateWithRetry(prompt);
    const text = result.text.replace(/```json|```/g, '').trim();
    const data = JSON.parse(text);

    res.json(data);
    console.log(JSON.stringify(data, null, 2));


  } catch (error) {
    console.error(error);

    if (error.status === 503) {
      return res.status(503).json({
        error: 'Gemini is busy right now. Please try again in a few seconds.'
      });
    }

    if (error.status === 429) {
      return res.status(429).json({
        error: 'Gemini quota reached. Please try again later.'
      });
    }

    res.status(500).json({
      error: 'AI message understanding failed. Please try again.'
    });
  }
});

app.listen(PORT, () => console.log(`Workplace Japanese running on http://localhost:${PORT}`));
