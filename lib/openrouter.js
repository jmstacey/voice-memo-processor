import OpenAI from 'openai';
import { readFileSync } from 'fs';

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

let _client = null;

function client(apiKey) {
  if (!_client) {
    _client = new OpenAI({
      baseURL: OPENROUTER_BASE_URL,
      apiKey,
      defaultHeaders: {
        'HTTP-Referer': 'https://pi.dev',
        'X-Title': 'voice-memo-processor',
      },
    });
  }
  return _client;
}

async function readJsonError(res) {
  const text = await res.text();
  if (!text) return `${res.status} ${res.statusText}`;
  try {
    const body = JSON.parse(text);
    return body?.error?.message || body?.message || text;
  } catch {
    return text;
  }
}

export async function transcribeAudio(audioFilePath, { apiKey, model }) {
  const audio = readFileSync(audioFilePath);
  const base64Audio = audio.toString('base64');

  const res = await fetch(`${OPENROUTER_BASE_URL}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://pi.dev',
      'X-Title': 'voice-memo-processor',
    },
    body: JSON.stringify({
      model,
      input_audio: { data: base64Audio, format: 'm4a' },
    }),
  });

  if (!res.ok) {
    throw new Error(await readJsonError(res));
  }

  const json = await res.json();
  if (!json?.text) throw new Error('Transcription response missing text');
  return json.text.trim();
}

export async function chat(messages, { apiKey, model, maxTokens }) {
  const res = await client(apiKey).chat.completions.create({
    model,
    messages,
    max_tokens: maxTokens,
  });
  return res.choices[0].message.content.trim();
}
