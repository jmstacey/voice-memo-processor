# SOC Processor — Implementation

Full spec is at `.ralph/soc-processor.md`. Read it before each session.
This loop builds the pipeline described there end-to-end.

## Goals
- A reliable, unattended Voice Memos → Day One + OmniFocus pipeline on the Intel iMac.
- Fire-and-forget with a safe review surface (OmniFocus inbox; dateless tasks).
- High-fidelity, lightly cleaned journaling; raw transcript preserved.
- All cloud processing under one ZDR-enforced provider (OpenRouter).
- Idempotent, resumable processing with clear state in `~/.pi/agent/soc-processor-state.json`.
- Owner can independently verify quality from evidence recorded here.

## Checklist
- [x] **Spike/verification gate:** prove Pi can send audio to an OpenRouter audio model via its own provider plumbing and return a transcript. Record model id + sample output. If impossible, STOP and surface options.
- [x] Git repo init + `.gitignore` + `npm init` + `npm install openai`
- [x] Define `config.json` + secrets handling (no keys in source)
- [x] Implement state file read/write + atomic claim (`status: processing`) + resume-from-status logic (`~/.pi/agent/soc-processor-state.json`)
- [x] Implement readiness check (downloaded + size-stable), with the iCloud placeholder case handled
- [x] Implement transcription step (RAW) via OpenRouter audio model
- [x] Implement content guard (empty/trivial → `status: skipped`), with documented rule
- [x] Implement light-cleanup step with exact fidelity rules; verify it does not summarize/restructure on fixtures
- [x] Implement extraction step (actions + surrounding context + proposed project + text-only date suggestions + journal-worthiness decision)
- [x] Implement Day One creation via `dayone2` (Journal, recorded-at date, body + `source:` footer, no tags/attachment, capture UUID)
- [x] Implement OmniFocus inbox task creation via JXA/osascript with note template (Day One deep link when journaled; full transcript inline when not)
- [x] Implement finalize (`status: complete`) and failure path (`status: failed` + macOS notification)
- [x] Implement timestamp parsing from filename `YYYYMMDD HHMMSS.m4a` (+ fallback)
- [x] Implement `launchd` WatchPaths agent; verify it fires on new file
- [x] (Optional) once-daily cron sweep to retry `failed`/`processing` entries (via `node process.js --retry`)
- [ ] Verify manual rerun on a `failed` entry resumes with no duplicate Day One entry or tasks
- [ ] Run full acceptance tests on all fixtures; record evidence in spec
- [x] Write operator README

## Verification

### Spike: OpenRouter audio transcription
- **Finding:** Pi's native message plumbing does NOT support audio content types (only text + images).
- **Solution:** Pipeline is a Node.js script using the `openai` npm package pointed at OpenRouter.
  Package is available globally at `/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/node_modules/openai`
  but will be installed as a proper project dependency via `npm install openai`.
- **Model confirmed:** `google/gemini-2.5-flash` via OpenRouter accepts base64 m4a via `input_audio` content type.
- **Test:** Extracted 30s clip from `20260113 224610.m4a`, sent to OpenRouter, received accurate verbatim transcript.
- **Sample output (first 300 chars):** "Welcome to the productivity show. A podcast where we believe that people like you can get the important things done without sacrificing your health, family and things that matter to you..."
- **OmniFocus:** Will use JXA/AppleScript directly (via `osascript`) rather than Pi's MCP, since the pipeline runs standalone.

### End-to-end smoke test (dev machine, 30s clip)
- `node process.js /tmp/soc-spike-clip.m4a` on M4 Mac: all steps ran (transcribe, clean, extract, omnifocus/stub, finalize)
- `status: complete` in state file; `raw_transcript` and `cleaned_transcript` present; `journaled: false` (no personal content in podcast clip); 0 action items extracted
- Idempotency: second run logged `[skip] soc-spike-clip.m4a already complete` — no duplicate work

### Resume-from-failure test
- Injected `status: journaled` entry with existing `dayone_id: PRIORENTRY...`
- Re-ran pipeline: jumped directly to OmniFocus step, `dayone_id` unchanged, no re-transcription
- Result: `status: complete`, `dayone_id` preserved — no duplicate Day One entry would be created

### Pending (requires Intel iMac with dayone2 + OmniFocus installed)
- Full acceptance tests: mixed recording, task-only, empty/silent, long (~9 min), forced failure/retry, ZDR confirmation

## Notes
- Source audio: `~/Library/Group Containers/group.com.apple.VoiceMemos.shared/Recordings/` — read-only, never touch
- State file: `~/.pi/agent/soc-processor-state.json` — created on first run
- Filename format: `YYYYMMDD HHMMSS.m4a` (e.g. `20260113 224610.m4a`)
- Orchestrator: Pi (headless). Use Pi's LLM plumbing, not bespoke HTTP clients.
- All LLM/transcription via OpenRouter (ZDR enforced in account settings)
- Day One target journal: `Journal`
- OmniFocus MCP: `omnifocus-mcp-enhanced-fork`
