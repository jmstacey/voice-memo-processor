import { basename } from 'path';
import { execSync, execFileSync } from 'child_process';
import { upsertEntry, loadState, isAlreadyDone } from './state.js';
import { parseRecordedAt } from './timestamp.js';
import { transcribeAudio, chat } from './openrouter.js';
import { notify } from './notify.js';

// ── Step 3: content guard ─────────────────────────────────────────────────────
// Rule: skip if transcript has fewer than min_content_words non-whitespace words.
// Conservative — only obviously empty recordings are skipped.
function isTrivial(transcript, minWords) {
  const words = transcript.trim().split(/\s+/).filter(Boolean);
  return words.length < minWords;
}

// ── Step 4: light cleanup ─────────────────────────────────────────────────────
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

// ── Step 5: extract actions + journal decision ────────────────────────────────
async function extractActions(rawTranscript, cfg) {
  const prompt = `Analyze this voice recording transcript and extract structured information.

Return a JSON object with this exact schema:
{
  "journal_worthy": boolean,  // true if recording has reflective/personal content worth journaling; false if it's purely a task dump
  "action_items": [
    {
      "title": "concise action title",
      "context": "immediate surrounding context from transcript — the why/details (2-4 sentences)",
      "proposed_project": "suggested project name (free text, can be null)",
      "suggested_dates": "any dates the speaker stated, as plain text (e.g. 'by Friday', 'next week'), or null"
    }
  ]
}

Rules:
- Only extract actions the speaker explicitly stated they need to do.
- "context" must come directly from the transcript — do not invent details.
- "suggested_dates" only if the speaker stated a date/timeframe; never invent urgency.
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
    // Try to extract JSON from the response if wrapped in markdown
    const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (m) return JSON.parse(m[1].trim());
    throw new Error(`Failed to parse extraction JSON: ${raw.slice(0, 200)}`);
  }
}

// ── Step 6: Day One entry ─────────────────────────────────────────────────────
function createDayOneEntry(cleanedTranscript, audioFilename, recordedAt, journal) {
  const body = `${cleanedTranscript}\n\nsource: ${audioFilename}`;
  // dayone2 reads body from stdin to avoid shell escaping issues with long text
  const result = execFileSync('dayone2', ['-j', journal, '--date', recordedAt, 'new'], {
    input: body,
    encoding: 'utf8',
  });
  // dayone2 outputs something like: "Entry 'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX' created"
  const m = result.match(/[0-9A-F]{32}/i) || result.match(/[0-9a-f-]{36}/);
  if (!m) throw new Error(`Could not parse Day One UUID from output: ${result}`);
  return m[0].replace(/-/g, '').toUpperCase();
}

// ── Step 7: OmniFocus tasks ───────────────────────────────────────────────────
function createOmniFocusTask(title, note) {
  // Escape for AppleScript string literal
  const escTitle = title.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const escNote = note.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const script = `tell application "OmniFocus"
  tell default document
    make new inbox task with properties {name:"${escTitle}", note:"${escNote}"}
  end tell
end tell`;
  execSync(`osascript -e '${script.replace(/'/g, "'\\''")}'`);
}

function buildTaskNote({ item, dayoneId, rawTranscript }) {
  const lines = [];
  if (item.context) lines.push(item.context);
  if (item.proposed_project) lines.push(`\nProposed project: ${item.proposed_project}`);
  if (item.suggested_dates) lines.push(`Suggested dates: ${item.suggested_dates}`);
  if (dayoneId) {
    lines.push(`\nSource: dayone://view?entryId=${dayoneId}`);
  } else {
    lines.push(`\nFull transcript:\n${rawTranscript}`);
  }
  return lines.join('\n');
}

// ── Main pipeline ─────────────────────────────────────────────────────────────
export async function processFile(audioFilePath, cfg) {
  const filename = basename(audioFilePath);
  const stateFile = cfg.state_file;

  function update(fields) {
    return upsertEntry(stateFile, filename, fields);
  }

  function fail(step, err) {
    const msg = err?.message ?? String(err);
    update({ status: 'failed', failed_step: step, last_error: msg });
    notify(`soc-processor: ${filename}`, `Failed at ${step}: ${msg}`);
    throw err;
  }

  try {
    const state = loadState(stateFile);
    if (isAlreadyDone(state, filename)) {
      console.log(`[skip] ${filename} already ${state[filename].status}`);
      return;
    }

    const entry = state[filename] ?? {};
    const recordedAt = parseRecordedAt(audioFilePath);

    // ── Step 1–2: Transcribe ──────────────────────────────────────────────────
    let rawTranscript = entry.raw_transcript;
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

    // ── Step 3: Content guard ─────────────────────────────────────────────────
    if (isTrivial(rawTranscript, cfg.min_content_words)) {
      update({ status: 'skipped' });
      console.log(`[skipped] ${filename} — trivial content`);
      return;
    }

    // ── Step 4: Cleanup ───────────────────────────────────────────────────────
    let cleanedTranscript = entry.cleaned_transcript;
    if (!cleanedTranscript && (entry.status === 'transcribed' || !entry.status)) {
      console.log(`[clean] ${filename}`);
      try {
        cleanedTranscript = await cleanTranscript(rawTranscript, cfg);
      } catch (e) { fail('clean', e); }
      update({ status: 'cleaned', cleaned_transcript: cleanedTranscript });
    }
    cleanedTranscript ??= entry.cleaned_transcript;

    // ── Step 5: Extract ───────────────────────────────────────────────────────
    let extraction = entry.extraction;
    if (!extraction && (entry.status === 'cleaned' || entry.status === 'transcribed')) {
      console.log(`[extract] ${filename}`);
      try {
        extraction = await extractActions(rawTranscript, cfg);
      } catch (e) { fail('extract', e); }
      update({ status: 'extracted', extraction });
    }
    extraction ??= entry.extraction;

    // ── Step 6: Day One ───────────────────────────────────────────────────────
    let dayoneId = entry.dayone_id;
    const journaled = extraction.journal_worthy;

    if (journaled && !dayoneId && entry.status !== 'journaled') {
      console.log(`[dayone] ${filename}`);
      try {
        dayoneId = createDayOneEntry(cleanedTranscript, filename, recordedAt, cfg.dayone_journal);
      } catch (e) { fail('dayone', e); }
      update({ status: 'journaled', dayone_id: dayoneId, journaled: true });
    } else if (!journaled) {
      update({ journaled: false });
    }
    dayoneId ??= entry.dayone_id;

    // ── Step 7: OmniFocus tasks ───────────────────────────────────────────────
    if (entry.status !== 'tasks_done' && entry.status !== 'complete') {
      console.log(`[omnifocus] ${filename} — ${extraction.action_items?.length ?? 0} tasks`);
      for (const item of (extraction.action_items ?? [])) {
        const note = buildTaskNote({ item, dayoneId, rawTranscript });
        try {
          createOmniFocusTask(item.title, note);
        } catch (e) { fail('omnifocus', e); }
      }
      update({ status: 'tasks_done' });
    }

    // ── Step 8: Finalize ──────────────────────────────────────────────────────
    update({ status: 'complete' });
    console.log(`[done] ${filename}`);

  } catch (err) {
    // fail() already updated state and notified; just re-throw so the caller knows
    throw err;
  }
}
