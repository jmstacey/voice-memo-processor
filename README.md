# soc-processor

Unattended pipeline: Voice Memos → Day One journal + OmniFocus inbox tasks.

Voice Memos recordings sync automatically to the Mac. This pipeline watches for new `.m4a` files, transcribes them via OpenRouter, creates a lightly cleaned Day One entry, and adds any spoken action items to the OmniFocus inbox.

---

## Requirements

- macOS (Intel or Apple Silicon)
- Node.js ≥ 20
- [`dayone2` CLI](https://dayoneapp.com/guides/tips-and-tutorials/command-line-interface-cli/) installed (`brew install --cask day-one` installs it)
- OmniFocus installed
- OpenRouter API key (set via `OPENROUTER_API_KEY` env var)

---

## Install

```bash
cd ~/Documents/Code/soc-processor   # or wherever you cloned it
npm install
cp config.example.json config.json
chmod 600 config.json
```

Edit `config.json` if you need to change any defaults (recordings path, models, etc.). The defaults work out of the box.

Set your OpenRouter API key. The easiest way is to add it to your shell profile:

```bash
echo 'export OPENROUTER_API_KEY="sk-or-..."' >> ~/.zshrc
source ~/.zshrc
```

Or put it directly in the launchd plist (see below).

---

## Usage

**Process a single file:**
```bash
node process.js "/path/to/20260113 224610.m4a"
```

**Retry all failed or stuck entries:**
```bash
node process.js --retry
```

**Scan for new files manually (same as launchd triggers):**
```bash
node watch.js
```

---

## Automatic watching (launchd)

1. Edit `com.soc-processor.watcher.plist` and replace `REPLACE_WITH_YOUR_KEY` with your actual OpenRouter API key (or remove that key if you set `OPENROUTER_API_KEY` in your environment globally).

2. Install the plist:
   ```bash
   cp com.soc-processor.watcher.plist ~/Library/LaunchAgents/
   launchctl load ~/Library/LaunchAgents/com.soc-processor.watcher.plist
   ```

3. Verify it's loaded:
   ```bash
   launchctl list | grep soc-processor
   ```

4. **macOS Automation permission:** The first time `osascript` tries to control OmniFocus, macOS will show a permission dialog. Click Allow. If it never appears, trigger it manually:
   ```bash
   osascript -e 'tell application "OmniFocus" to return name of default document'
   ```
   Then grant permission in **System Settings → Privacy & Security → Automation**.

**Logs:** `/tmp/soc-processor.log`

---

## State file

All processing state lives in `~/.pi/agent/soc-processor-state.json`. Each recording gets one entry:

```json
{
  "20260113 224610.m4a": {
    "status": "complete",
    "recorded_at": "2026-01-13T22:46:10",
    "dayone_id": "ABCD1234...",
    "journaled": true,
    "raw_transcript": "...",
    "cleaned_transcript": "...",
    "extraction": { "journal_worthy": true, "action_items": [...] }
  }
}
```

Status progression: `processing → transcribed → cleaned → extracted → journaled → tasks_done → complete`

A recording with `status: skipped` was empty/trivial. A `status: failed` entry has `failed_step` and `last_error` fields — fix the issue and run `node process.js --retry`.

---

## Retrying failures

If a recording fails mid-pipeline, it stays in `status: failed`. The pipeline resumes from where it left off — it will not re-transcribe, re-create Day One entries, or duplicate tasks for steps already completed.

```bash
node process.js --retry
```

Or process a specific file:
```bash
node process.js "/Users/jon/Library/Group Containers/group.com.apple.VoiceMemos.shared/Recordings/20260113 224610.m4a"
```

---

## Where things land

| Artifact | Location |
|----------|----------|
| State + transcripts | `~/.pi/agent/soc-processor-state.json` |
| Source audio | Voice Memos Recordings dir (untouched) |
| Day One entries | Day One app, journal named `Journal` |
| Action items | OmniFocus Inbox (no project/dates set) |
| Logs | `/tmp/soc-processor.log` |

---

## Configuration (`config.json`)

| Key | Default | Description |
|-----|---------|-------------|
| `recordings_dir` | Voice Memos path | Where to watch for new recordings |
| `state_file` | `~/.pi/agent/soc-processor-state.json` | State file path |
| `dayone_journal` | `Journal` | Day One journal name |
| `transcription_model` | `google/gemini-2.5-flash` | OpenRouter model for audio transcription |
| `llm_model` | `google/gemini-2.5-flash` | OpenRouter model for cleanup + extraction |
| `file_stable_seconds` | `15` | Seconds of stable file size before processing |
| `min_content_words` | `5` | Word count below which a recording is skipped |

All models route through OpenRouter under your ZDR policy.
