import { readFileSync, writeFileSync, existsSync } from 'fs';
import { homedir } from 'os';
import { resolve } from 'path';

function expandHome(p) {
  return p.startsWith('~') ? resolve(homedir(), p.slice(2)) : p;
}

export function loadState(stateFilePath) {
  const path = expandHome(stateFilePath);
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return {};
  }
}

export function saveState(stateFilePath, state) {
  const path = expandHome(stateFilePath);
  writeFileSync(path, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

export function getEntry(state, filename) {
  return state[filename] ?? null;
}

export function upsertEntry(stateFilePath, filename, fields) {
  const state = loadState(stateFilePath);
  state[filename] = { ...(state[filename] ?? {}), ...fields };
  saveState(stateFilePath, state);
  return state[filename];
}

// Returns filenames that need processing (absent or status: processing/failed)
export function pendingFiles(state) {
  return Object.entries(state)
    .filter(([, e]) => e.status === 'processing' || e.status === 'failed')
    .map(([filename]) => filename);
}

export function isAlreadyDone(state, filename) {
  const e = state[filename];
  return e && (e.status === 'complete' || e.status === 'skipped');
}
