import { closeSync, mkdirSync, openSync, statSync, unlinkSync, writeFileSync } from 'fs';
import { createHash } from 'crypto';
import { dirname, join, resolve } from 'path';
import { homedir } from 'os';

function expandHome(p) {
  return typeof p === 'string' && p.startsWith('~')
    ? resolve(homedir(), p.slice(2))
    : p;
}

function lockPathFor(stateFilePath, filename) {
  const stateDir = dirname(expandHome(stateFilePath));
  const hash = createHash('sha1').update(filename).digest('hex');
  return join(stateDir, `voice-memo-processor.${hash}.lock`);
}

export function acquireProcessingLock(stateFilePath, filename, staleSeconds = 6 * 60 * 60) {
  const lockPath = lockPathFor(stateFilePath, filename);
  mkdirSync(dirname(lockPath), { recursive: true });

  while (true) {
    try {
      const fd = openSync(lockPath, 'wx');
      writeFileSync(
        fd,
        JSON.stringify({
          pid: process.pid,
          filename,
          started_at: new Date().toISOString(),
        }) + '\n',
        'utf8'
      );
      closeSync(fd);

      return () => {
        try {
          unlinkSync(lockPath);
        } catch {
          // best-effort cleanup
        }
      };
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;

      try {
        const ageSeconds = (Date.now() - statSync(lockPath).mtimeMs) / 1000;
        if (ageSeconds > staleSeconds) {
          unlinkSync(lockPath);
          continue;
        }
      } catch {
        continue;
      }

      return null;
    }
  }
}
