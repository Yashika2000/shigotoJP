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


app.post('/api/daily_report', async (req, res) => {
  try {
    const input = (req.body.text || '').trim();

    if (!input) {
      return res.status(400).json({ error: 'Please paste your daily report first.' });
    }

    const prompt = `
You are a Japanese workplace language assistant.

Convert this English daily report into professional Japanese for a Japanese company.

Return ONLY valid JSON. No markdown.
For each phrase:
give meaning of each word.
- jp = original Japanese.
- hiragana = full hiragana reading, Keep Katakana as is.
- en = natural English meaning.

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

Explain this Japanese workplace message for a foreign engineer.

Return ONLY valid JSON. No markdown.
For each phrase:
- jp = original Japanese.
- hiragana = full hiragana reading, Keep Katakana as is.
- en = natural English meaning.

Do NOT return romaji.

Input:
"${input}"

JSON format:
{
  "english": "",
  "hiragana": "",
  "tone": "",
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

    const result = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt
    });

    const text = result.text.replace(/```json|```/g, '').trim();
    const data = JSON.parse(text);

    res.json(data);

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: 'AI message understanding failed. Please try again.'
    });
  }
});

app.listen(PORT, () => console.log(`Workplace Japanese running on http://localhost:${PORT}`));
