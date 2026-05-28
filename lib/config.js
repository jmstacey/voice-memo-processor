import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { homedir } from 'os';

const __dirname = dirname(fileURLToPath(import.meta.url));

function expandHome(p) {
  return typeof p === 'string' && p.startsWith('~')
    ? resolve(homedir(), p.slice(2))
    : p;
}

let _config = null;

export function loadConfig(configPath) {
  if (_config) return _config;
  const path = configPath ?? resolve(__dirname, '..', 'config.json');
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  _config = {
    recordings_dir: expandHome(raw.recordings_dir),
    state_file: expandHome(raw.state_file ?? '~/.pi/agent/pi-voice-memo-processor-state.json'),
    dayone_journal: raw.dayone_journal ?? 'Journal',
    transcription_model: raw.transcription_model ?? 'google/gemini-2.5-flash',
    llm_model: raw.llm_model ?? 'google/gemini-2.5-flash',
    file_stable_seconds: raw.file_stable_seconds ?? 15,
    min_content_words: raw.min_content_words ?? 5,
    openrouter_api_key: process.env.OPENROUTER_API_KEY,
  };
  if (!_config.openrouter_api_key) {
    throw new Error('OPENROUTER_API_KEY environment variable is not set');
  }
  return _config;
}
