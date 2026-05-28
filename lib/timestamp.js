import { statSync } from 'fs';
import { basename } from 'path';

// Parses "YYYYMMDD HHMMSS.m4a" → ISO-8601 string in local time
// e.g. "20260113 224610.m4a" → "2026-01-13T22:46:10"
export function parseRecordedAt(filePath) {
  const name = basename(filePath);
  const m = name.match(/^(\d{4})(\d{2})(\d{2}) (\d{2})(\d{2})(\d{2})\./);
  if (m) {
    const [, yyyy, MM, dd, hh, mm, ss] = m;
    return `${yyyy}-${MM}-${dd}T${hh}:${mm}:${ss}`;
  }

  // Fallback: file creation/birth time
  try {
    const { birthtimeMs } = statSync(filePath);
    const d = new Date(birthtimeMs);
    return d.toISOString().replace('Z', '').slice(0, 19);
  } catch {
    return new Date().toISOString().slice(0, 19);
  }
}
