# Rename: soc-processor → pi-voice-memo-processor

Rename all references in the project and rewrite README with full install instructions.

## Checklist
- [ ] `package.json` — name field
- [ ] `config.json` + `config.example.json` — state_file path
- [ ] `lib/config.js` — default state_file fallback
- [ ] `lib/openrouter.js` — X-Title header
- [ ] `lib/pipeline.js` — notify prefix string
- [ ] `run.sh` — error message string
- [ ] Rename plist file + update Label + ProgramArguments path inside it
- [ ] Rewrite `README.md` with full install instructions
- [ ] Commit

## Notes
- New name: `pi-voice-memo-processor`
- New state file path: `~/.pi/agent/pi-voice-memo-processor-state.json`
- New plist label: `com.pi-voice-memo-processor.watcher`
- New plist filename: `com.pi-voice-memo-processor.watcher.plist`
- Plist ProgramArguments path: update soc-processor → pi-voice-memo-processor in the path
- Directory rename (`soc-processor` → `pi-voice-memo-processor`) is noted in README; user does it after commit
- Do NOT touch node_modules or package-lock.json name fields
