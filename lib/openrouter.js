import OpenAI from 'openai';
import { readFileSync } from 'fs';

let _client = null;

function client(apiKey) {
  if (!_client) {
    _client = new OpenAI({
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey,
      defaultHeaders: {
        'HTTP-Referer': 'https://pi.dev',
        'X-Title': 'pi-voice-memo-processor',
      },
    });
  }
  return _client;
}

export async function transcribeAudio(audioFilePath, { apiKey, model }) {
  const audio = readFileSync(audioFilePath);
  const base64Audio = audio.toString('base64');

  const res = await client(apiKey).chat.completions.create({
    model,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'input_audio',
            input_audio: { data: base64Audio, format: 'm4a' },
          },
          {
            type: 'text',
            text: 'Transcribe this audio verbatim. Output only the transcript text, nothing else. Do not add any headers, labels, or commentary.',
          },
        ],
      },
    ],
  });

  return res.choices[0].message.content.trim();
}

export async function chat(messages, { apiKey, model, maxTokens }) {
  const res = await client(apiKey).chat.completions.create({
    model,
    messages,
    max_tokens: maxTokens,
  });
  return res.choices[0].message.content.trim();
}
