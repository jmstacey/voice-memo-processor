#!/usr/bin/env node
/**
 * process.js — process a single audio file through the pipeline.
 * Usage:
 *   node process.js <audio-file-path>
 *   node process.js --retry          # retry all failed/stuck entries
 */
import { loadConfig } from './lib/config.js';
import { processFile } from './lib/pipeline.js';
import { loadState, pendingFiles } from './lib/state.js';
import { join } from 'path';

const cfg = loadConfig();

const args = process.argv.slice(2);

if (args[0] === '--retry') {
  const state = loadState(cfg.state_file);
  const files = pendingFiles(state);
  if (files.length === 0) {
    console.log('Nothing to retry.');
    process.exit(0);
  }
  for (const filename of files) {
    const filePath = join(cfg.recordings_dir, filename);
    console.log(`[retry] ${filename}`);
    await processFile(filePath, cfg).catch(e => console.error(`[error] ${filename}:`, e.message));
  }
} else if (args[0]) {
  await processFile(args[0], cfg).catch(e => {
    console.error('[fatal]', e.message);
    process.exit(1);
  });
} else {
  console.error('Usage: node process.js <audio-file-path>\n       node process.js --retry');
  process.exit(1);
}
