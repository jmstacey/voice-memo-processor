import { statSync, existsSync } from 'fs';
import { execSync } from 'child_process';
import { join, basename } from 'path';
import { setTimeout as sleep } from 'timers/promises';

// Returns true if the file is a zero-byte iCloud placeholder (.icloud stub)
function isICloudPlaceholder(filePath) {
  // iCloud placeholders appear as .<filename>.icloud in the same dir
  const dir = filePath.replace(/\/[^/]+$/, '');
  const name = basename(filePath);
  const placeholderPath = join(dir, `.${name}.icloud`);
  return existsSync(placeholderPath);
}

// Trigger iCloud download for a placeholder file
function triggerDownload(filePath) {
  try {
    execSync(`brctl download "${filePath}"`, { stdio: 'ignore' });
  } catch {
    // brctl may fail; fallback: just wait
  }
}

// Wait until the file is fully downloaded (not a placeholder) and size-stable
// Returns true if ready within timeout, false if it timed out
export async function waitUntilReady(filePath, { stableSeconds = 15, timeoutSeconds = 120 } = {}) {
  const deadline = Date.now() + timeoutSeconds * 1000;

  while (Date.now() < deadline) {
    if (isICloudPlaceholder(filePath)) {
      triggerDownload(filePath);
      await sleep(5000);
      continue;
    }

    if (!existsSync(filePath)) {
      await sleep(2000);
      continue;
    }

    // Check size stability over stableSeconds
    const size1 = statSync(filePath).size;
    if (size1 === 0) {
      await sleep(2000);
      continue;
    }

    await sleep(stableSeconds * 1000);

    if (!existsSync(filePath)) continue;
    const size2 = statSync(filePath).size;
    if (size1 === size2) return true;
    // Size changed — still writing/syncing
  }

  return false;
}
