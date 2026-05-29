import { basename } from 'path';
import { execSync, execFileSync } from 'child_process';
import { upsertEntry, loadState, isAlreadyDone } from './state.js';
import { acquireProcessingLock } from './lock.js';
import { parseRecordedAt } from './timestamp.js';
import { transcribeAudio, chat } from './openrouter.js';
import { notify } from './notify.js';

// Step 3: skip if transcript has fewer than min_content_words words (conservative)
function isTrivial(transcript, minWords) {
  const words = transcript.trim().split(/\s+/).filter(Boolean);
  return words.length < minWords;
}

// Step 4: light cleanup
async function cleanTranscript(rawTranscript, cfg) {
  const prompt = `You are a transcript editor. Lightly clean the following transcript for use as a journal entry.

Rules (strict):
- Remove filler words ("um", "uh", "like" used as filler, "you know") and stutters/false starts.
- Fix obvious transcription errors you are confident about from context (e.g., misheard proper nouns, technical terms).
- Do NOT summarize, restructure, reorder, add headings, or add a title.
- Do NOT substitute words beyond clear error correction.
- Preserve all content, meaning, and the speaker's natural voice.
- Output only the cleaned transcript text, nothing else.

Transcript:
${rawTranscript}`;

  return chat([{ role: 'user', content: prompt }], {
    apiKey: cfg.openrouter_api_key,
    model: cfg.llm_model,
    maxTokens: 8000,
  });
}

// Step 5: extract actions + journal-worthiness decision
async function extractActions(rawTranscript, cfg) {
  const prompt = `Analyze this voice recording transcript and extract structured information.

Return a JSON object with this exact schema:
{
  "journal_worthy": boolean,
  "action_items": [
    {
      "title": "concise action title",
      "context": "immediate surrounding context from transcript (2-4 sentences)",
      "proposed_project": "suggested project name or null",
      "suggested_dates": "dates the speaker stated as plain text, or null"
    }
  ]
}

Rules:
- Only extract actions the speaker explicitly stated they need to do.
- "context" must come directly from the transcript.
- "suggested_dates" only if speaker stated a date/timeframe; never invent urgency.
- Return valid JSON only, no markdown fences, no commentary.

Transcript:
${rawTranscript}`;

  const raw = await chat([{ role: 'user', content: prompt }], {
    apiKey: cfg.openrouter_api_key,
    model: cfg.llm_model,
    maxTokens: 4000,
  });

  try {
    return JSON.parse(raw);
  } catch {
    const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (m) return JSON.parse(m[1].trim());
    throw new Error(`Failed to parse extraction JSON: ${raw.slice(0, 200)}`);
  }
}

// Step 6: Day One
const DAYONE_BIN = ['/usr/local/bin/dayone', '/opt/homebrew/bin/dayone']
  .find(p => { try { execFileSync(p, ['--version'], { stdio: 'pipe' }); return true; } catch { return false; } })
  ?? null;

function createDayOneEntry(cleanedTranscript, audioFilename, recordedAt, journal, tags = []) {
  const body = `${cleanedTranscript}\n\nsource: ${audioFilename}`;
  const dateArg = recordedAt.replace('T', ' ');
  const tagArgs = tags.flatMap(t => ['-t', t]);
  if (!DAYONE_BIN) {
    console.log('[stub] dayone not installed - would run:');
    console.log(`  dayone -j "${journal}"${tags.length ? ' -t ' + tags.join(' ') : ''} --date "${dateArg}" new  (body via stdin)`);
    console.log('  body excerpt:', body.slice(0, 120));
    return 'STUB00000000000000000000000000000000';
  }
  const result = execFileSync(DAYONE_BIN, ['-j', journal, ...tagArgs, '--date', dateArg, 'new'], {
    input: body,
    encoding: 'utf8',
  });
  const m = result.match(/[0-9A-F]{32}/i) || result.match(/[0-9a-f-]{36}/);
  if (!m) throw new Error(`Could not parse Day One UUID from output: ${result}`);
  return m[0].replace(/-/g, '').toUpperCase();
}

// Step 7: OmniFocus
function createOmniFocusTask(title, note) {
  try { execFileSync('which', ['osascript'], { stdio: 'pipe' }); }
  catch {
    console.log('[stub] osascript not available - would create OmniFocus task:');
    console.log('  title:', title);
    console.log('  note excerpt:', note.slice(0, 100));
    return;
  }
  const escTitle = title.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const escNote = note.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const script = [
    'tell application "OmniFocus"',
    '  tell default document',
    `    make new inbox task with properties {name:"${escTitle}", note:"${escNote}"}`,
    '  end tell',
    'end tell',
  ].join('\n');
  execSync(`osascript << 'APPLESCRIPT'\n${script}\nAPPLESCRIPT`);
}

// Split transcript into ~paragraph chunks and return the window around the context anchor.
function surroundingContext(rawTranscript, contextAnchor) {
  if (!contextAnchor || !rawTranscript) return null;
  let chunks = rawTranscript.split(/\n\n+/).map(s => s.trim()).filter(Boolean);
  if (chunks.length <= 1) {
    const sentences = rawTranscript.match(/[^.!?]+[.!?]+/g) ?? [rawTranscript];
    chunks = [];
    for (let i = 0; i < sentences.length; i += 3)
      chunks.push(sentences.slice(i, i + 3).join(' ').trim());
  }
  // Normalize to plain lowercase words so smart-quotes and minor LLM rephrasing don't break the match
  const norm = s => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const anchorWords = norm(contextAnchor).split(' ').slice(0, 8).join(' ');
  const idx = chunks.findIndex(c => norm(c).includes(anchorWords));
  if (idx === -1) return null;
  return chunks.slice(Math.max(0, idx - 1), idx + 2).join('\n\n');
}

function uniqueActionItems(items) {
  const seen = new Set();
  return (items ?? []).filter(item => {
    const key = [item?.title, item?.context, item?.proposed_project, item?.suggested_dates]
      .map(v => (v ?? '').trim().toLowerCase())
      .join('||');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildTaskNote({ item, dayoneId, rawTranscript }) {
  const lines = [];
  if (item.context) lines.push(item.context);
  if (item.proposed_project) lines.push(`\nProposed project: ${item.proposed_project}`);
  if (item.suggested_dates) lines.push(`Suggested dates: ${item.suggested_dates}`);
  if (dayoneId && !dayoneId.startsWith('STUB')) {
    lines.push(`\nSource: dayone://view?entryId=${dayoneId}`);
  } else {
    const ctx = surroundingContext(rawTranscript, item.context);
    lines.push(`\nTranscript excerpt:\n${ctx ?? rawTranscript}`);
  }
  return lines.join('\n');
}

// Main pipeline
export async function processFile(audioFilePath, cfg) {
  const filename = basename(audioFilePath);
  const stateFile = cfg.state_file;
  const releaseLock = acquireProcessingLock(stateFile, filename);
  if (!releaseLock) {
    console.log(`[skip] ${filename} already being processed`);
    return;
  }

  // Always read fresh state to keep resume logic correct across steps
  const fresh = () => loadState(stateFile)[filename] ?? {};

  function update(fields) {
    return upsertEntry(stateFile, filename, fields);
  }

  function fail(step, err) {
    const msg = err?.message ?? String(err);
    update({ status: 'failed', failed_step: step, last_error: msg });
    notify(`voice-memo-processor: ${filename}`, `Failed at ${step}: ${msg}`);
    throw err;
  }

  try {
    const state = loadState(stateFile);
    if (isAlreadyDone(state, filename)) {
      console.log(`[skip] ${filename} already ${state[filename].status}`);
      return;
    }

    const recordedAt = parseRecordedAt(audioFilePath);

    // Step 1-2: Transcribe
    let rawTranscript = fresh().raw_transcript;
    if (!rawTranscript) {
      update({ status: 'processing', recorded_at: recordedAt });
      console.log(`[transcribe] ${filename}`);
      try {
        rawTranscript = await transcribeAudio(audioFilePath, {
          apiKey: cfg.openrouter_api_key,
          model: cfg.transcription_model,
        });
      } catch (e) { fail('transcribe', e); }
      update({ status: 'transcribed', raw_transcript: rawTranscript, recorded_at: recordedAt });
    }

    // Step 3: Content guard
    if (isTrivial(rawTranscript, cfg.min_content_words)) {
      update({ status: 'skipped' });
      console.log(`[skipped] ${filename} - trivial content`);
      return;
    }

    // Step 4: Cleanup
    let cleanedTranscript = fresh().cleaned_transcript;
    if (!cleanedTranscript) {
      console.log(`[clean] ${filename}`);
      try {
        cleanedTranscript = await cleanTranscript(rawTranscript, cfg);
      } catch (e) { fail('clean', e); }
      update({ status: 'cleaned', cleaned_transcript: cleanedTranscript });
    }

    // Step 5: Extract
    let extraction = fresh().extraction;
    if (!extraction) {
      console.log(`[extract] ${filename}`);
      try {
        extraction = await extractActions(rawTranscript, cfg);
      } catch (e) { fail('extract', e); }
      update({ status: 'extracted', extraction });
    }

    // Step 6: Day One
    let dayoneId = fresh().dayone_id;
    const journaled = extraction.journal_worthy;

    if (journaled && !dayoneId) {
      console.log(`[dayone] ${filename}`);
      try {
        dayoneId = createDayOneEntry(cleanedTranscript, filename, recordedAt, cfg.dayone_journal, ['voice-memo-processor']);
      } catch (e) { fail('dayone', e); }
      update({ status: 'journaled', dayone_id: dayoneId, journaled: true });
    } else if (!journaled && fresh().journaled === undefined) {
      update({ journaled: false });
    }
    dayoneId = fresh().dayone_id;

    // Step 7: OmniFocus tasks
    const st = fresh().status;
    if (st !== 'tasks_done' && st !== 'complete') {
      console.log(`[omnifocus] ${filename} - ${uniqueActionItems(extraction.action_items ?? []).length} tasks`);
      for (const item of uniqueActionItems(extraction.action_items ?? [])) {
        const note = buildTaskNote({ item, dayoneId, rawTranscript });
        try {
          createOmniFocusTask(item.title, note);
        } catch (e) { fail('omnifocus', e); }
      }
      update({ status: 'tasks_done' });
    }

    // Step 8: Finalize
    update({ status: 'complete' });
    console.log(`[done] ${filename}`);

  } finally {
    releaseLock();
  }
}
