import { execSync } from 'child_process';

export function notify(title, message) {
  const t = title.replace(/'/g, "'\\''");
  const m = message.replace(/'/g, "'\\''").slice(0, 200);
  try {
    execSync(`osascript -e 'display notification "${m}" with title "${t}"'`);
  } catch {
    // Non-fatal — notifications may be disabled
    console.error(`[notify] ${title}: ${message}`);
  }
}
