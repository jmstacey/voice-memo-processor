# Ideas

## Pi-native voice memo pipeline

Move the pipeline fully into Pi as an extension/skill, inspired by pi-listen.

**Architecture:**
- launchd fires `pi -p --no-session --skill voice-memo "process: /path/to/file.m4a"`
- Skill transcribes audio via Deepgram REST (m4a natively) or sherpa-onnx local models (needs `afconvert` m4a→wav first, built into macOS)
- Transcript injected into Pi context; Pi LLM handles cleanup, extraction, journaling decision
- Pi bash tool creates Day One entries (`dayone` CLI) and OmniFocus tasks (`osascript`)
- State file read/written via Pi write tool (same path as current)

**What gets eliminated:** entire Node.js project, direct OpenRouter key management, manual JSON prompt engineering, `openai` npm package.

**Blockers:**
- FDA still required — moves from node binary to pi binary, same System Settings fix
- State across sessions: `pi -p --no-session` means each run is fresh; state file handles persistence
- Structured output: use `--mode json` or response schema instead of manual JSON parsing
- Pi startup overhead: ~2–3s per recording (acceptable)

**Build cost:** ~1 day. ~80 lines adapting pi-listen's local.ts for file input + ~50 line skill.
