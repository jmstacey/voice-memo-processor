#!/usr/bin/env node
/**
 * watch.js — scan the Voice Memos recordings directory for new .m4a files
 * and process any that aren't already in state. Invoked by launchd WatchPaths.
 */
import { readdirSync } from 'fs';
import { join } from 'path';
import { loadConfig } from './lib/config.js';
import { loadState, isAlreadyDone } from './lib/state.js';
import { waitUntilReady } from './lib/readiness.js';
import { processFile } from './lib/pipeline.js';

const cfg = loadConfig();

const files = readdirSync(cfg.recordings_dir)
  .filter(f => f.endsWith('.m4a'))
  .sort(); // oldest first

const state = loadState(cfg.state_file);
const toProcess = files.filter(f => !isAlreadyDone(state, f));

if (toProcess.length === 0) {
  console.log('[watch] No new files.');
  process.exit(0);
}

for (const filename of toProcess) {
  const filePath = join(cfg.recordings_dir, filename);
  console.log(`[watch] Checking readiness: ${filename}`);
  const ready = await waitUntilReady(filePath, {
    stableSeconds: cfg.file_stable_seconds,
    timeoutSeconds: 180,
  });
  if (!ready) {
    console.error(`[watch] Timed out waiting for ${filename} — skipping this run`);
    continue;
  }
  console.log(`[watch] Processing: ${filename}`);
  await processFile(filePath, cfg).catch(e =>
    console.error(`[watch] Error processing ${filename}:`, e.message)
  );
}
