# pi-voice-memo-processor

Unattended pipeline: Voice Memos → Day One journal + OmniFocus inbox tasks.

Voice Memos recordings sync automatically to the Mac via iCloud. This pipeline watches for new `.m4a` files, transcribes them via OpenRouter, creates a lightly cleaned Day One entry for journal-worthy recordings, and adds any spoken action items to the OmniFocus inbox.

---

## How it works

1. **Trigger** — a launchd `WatchPaths` agent fires whenever the Voice Memos recordings directory changes.
2. **Readiness check** — waits for the file to finish downloading from iCloud and stabilise in size.
3. **Transcription** — the raw audio is sent to OpenRouter (Gemini 2.5 Flash) and returned as a verbatim transcript.
4. **Content guard** — recordings with fewer than 5 words are skipped silently.
5. **Cleanup** — a second LLM pass removes filler words and transcription errors without restructuring the text.
6. **Extraction** — the LLM decides whether the recording is journal-worthy and extracts any action items (title, context, proposed project, stated dates).
7. **Day One** — if journal-worthy, a dated entry is created in the `Journal` journal via the `dayone` CLI with the cleaned transcript and a source footer.
8. **OmniFocus** — each action item becomes an inbox task with context and a Day One deep link (or the full transcript if the recording wasn't journaled).
9. **State** — every step is checkpointed. If the pipeline fails mid-run it resumes from where it left off on the next trigger or manual retry.

---

## Requirements

- macOS (Intel or Apple Silicon)
- Node.js ≥ 20
- Day One app + [`dayone` CLI](https://dayoneapp.com/guides/tips-and-tutorials/command-line-interface-cli/) — install the CLI once with:
  ```bash
  sudo bash /Applications/Day\ One.app/Contents/Resources/install_cli.sh
  ```
- OmniFocus
- An [OpenRouter](https://openrouter.ai) account with ZDR enabled and an API key

---

## Install

### 1. Clone and install dependencies

```bash
cd ~/Documents/Code
git clone <repo-url> pi-voice-memo-processor
cd pi-voice-memo-processor
npm install
```

### 2. Create config

```bash
cp config.example.json config.json
chmod 600 config.json
```

The defaults work out of the box. Edit `config.json` only if you need to change the recordings path, journal name, or models.

### 3. Set your OpenRouter API key

Add it to your shell profile so it's available in all contexts:

```bash
echo 'export OPENROUTER_API_KEY="sk-or-..."' >> ~/.zshrc
source ~/.zshrc
```

Alternatively, set it directly in the launchd plist (step 4 below) — useful if you don't want it in your shell environment.

### 4. Install the launchd watcher

Open `com.pi-voice-memo-processor.watcher.plist` and replace `REPLACE_WITH_YOUR_KEY` with your actual OpenRouter API key (or delete the `EnvironmentVariables` dict entirely if you set the key in your shell profile).

Then install:

```bash
cp com.pi-voice-memo-processor.watcher.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.pi-voice-memo-processor.watcher.plist
```

Verify it loaded:

```bash
launchctl list | grep pi-voice-memo-processor
```

### 5. Grant OmniFocus automation permission

The first time the pipeline tries to create an OmniFocus task, macOS will show a permission prompt — click **Allow**. If it doesn't appear automatically, trigger it manually:

```bash
osascript -e 'tell application "OmniFocus" to return name of default document'
```

Then grant access in **System Settings → Privacy & Security → Automation**.

---

## Usage

The watcher runs automatically. These commands are for manual use and debugging:

**Process a single file:**
```bash
node process.js "/Users/jon/Library/Group Containers/group.com.apple.VoiceMemos.shared/Recordings/20260113 224610.m4a"
```

**Retry all failed or stuck entries:**
```bash
node process.js --retry
```

**Run the watcher scan manually (same logic launchd triggers):**
```bash
node watch.js
```

**Tail the log:**
```bash
tail -f /tmp/pi-voice-memo-processor.log
```

---

## Updating the launchd agent

After any change to the plist:

```bash
launchctl unload ~/Library/LaunchAgents/com.pi-voice-memo-processor.watcher.plist
cp com.pi-voice-memo-processor.watcher.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.pi-voice-memo-processor.watcher.plist
```

---

## State file

All processing state lives in `~/.pi/agent/pi-voice-memo-processor-state.json`. Each recording gets one entry keyed by filename:

```json
{
  "20260113 224610.m4a": {
    "status": "complete",
    "recorded_at": "2026-01-13T22:46:10",
    "raw_transcript": "...",
    "cleaned_transcript": "...",
    "extraction": {
      "journal_worthy": true,
      "action_items": [
        {
          "title": "Call the accountant",
          "context": "I need to call the accountant about the Q1 numbers.",
          "proposed_project": "Finance",
          "suggested_dates": "by end of week"
        }
      ]
    },
    "journaled": true,
    "dayone_id": "ABCD1234..."
  }
}
```

**Status progression:**
```
processing → transcribed → cleaned → extracted → journaled → tasks_done → complete
                                                                         → skipped (trivial)
                                  → failed (any step)
```

A `status: failed` entry has `failed_step` and `last_error` fields. Fix the issue (bad API key, OmniFocus not running, etc.) and run `node process.js --retry`.

---

## Configuration (`config.json`)

| Key | Default | Description |
|-----|---------|-------------|
| `recordings_dir` | Voice Memos path | Directory to scan for `.m4a` files |
| `state_file` | `~/.pi/agent/pi-voice-memo-processor-state.json` | Processing state |
| `dayone_journal` | `Journal` | Day One journal name (must already exist) |
| `transcription_model` | `google/gemini-2.5-flash` | OpenRouter model for audio transcription |
| `llm_model` | `google/gemini-2.5-flash` | OpenRouter model for cleanup and extraction |
| `file_stable_seconds` | `15` | Seconds of stable file size before processing begins |
| `min_content_words` | `5` | Recordings with fewer words are skipped |

All LLM calls route through OpenRouter. Enable ZDR (Zero Data Retention) in your OpenRouter account settings to prevent audio and transcripts from being stored by the provider.

---

## Where things land

| Artifact | Location |
|----------|----------|
| Processing state + transcripts | `~/.pi/agent/pi-voice-memo-processor-state.json` |
| Source audio | Voice Memos recordings dir (never modified) |
| Day One entries | Day One, journal named `Journal` |
| Action items | OmniFocus Inbox (no project or due date set) |
| Logs | `/tmp/pi-voice-memo-processor.log` |

---

## Renaming the project directory

If cloning fresh, use `pi-voice-memo-processor` as the directory name. If you cloned it as `soc-processor`, rename it and reload the launchd agent:

```bash
cd ~/Documents/Code
mv soc-processor pi-voice-memo-processor
launchctl unload ~/Library/LaunchAgents/com.pi-voice-memo-processor.watcher.plist
cp pi-voice-memo-processor/com.pi-voice-memo-processor.watcher.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.pi-voice-memo-processor.watcher.plist
```
