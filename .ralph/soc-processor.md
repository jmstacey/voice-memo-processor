# SOC Processor — Intel iMac Acceptance Testing

Full spec context in `.ralph/soc-processor.md` (this file).
Pipeline code in `lib/pipeline.js`. State at `~/.pi/agent/soc-processor-state.json`.

## Goals
- Fix `dayone2` → `dayone` binary mismatch (iMac has `/usr/local/bin/dayone`, not `dayone2`)
- Verify no duplicate Day One entries on failed-entry rerun
- Run full acceptance tests on available recordings; record evidence

## Environment
- iMac Intel, macOS
- Day One CLI: `/usr/local/bin/dayone` (version 2026.10.1753); flag syntax: `-j`, `--date`
- dayone2: NOT installed
- OmniFocus: present
- Recordings dir: `~/Library/Group Containers/group.com.apple.VoiceMemos.shared/Recordings/`
- NOTE: After a Day One app update, run the app once to migrate its database before using the CLI

### Available recordings
- `20230109 164356-9ED47ECE.m4a` — 24 KB (old/short)
- `20260503 131612-41F3460A.m4a` — 2.8 MB
- `20260511 095238-21FC436B.m4a` — 2.0 MB
- `20260527 145714-68D17475.m4a` — 88 KB

## Checklist
- [x] Fix `hasDayOne2()` in `lib/pipeline.js`: renamed to `hasDayOne()`, checks/execs `dayone` not `dayone2`
- [x] Fix date format in `createDayOneEntry()`: `recordedAt.replace('T', ' ')` before `--date` arg
- [x] Smoke test: Day One entry created via pipeline; UUID `C7749AC62557451BBC204927673687A7` captured correctly
- [x] Failed-entry resume test: injected `status: failed` + existing `dayone_id`, reran — dayone_id preserved, no duplicate entry, pipeline resumed from OmniFocus step only
- [x] All 4 recordings processed; per-file outcomes recorded below
- [x] Commit fixes + evidence

## Verification

### Binary fix
- `hasDayOne2()` → `hasDayOne()` in `lib/pipeline.js` lines 78-99
- CLI at `/usr/local/bin/dayone` confirmed working (v2026.10.1753)
- Date format: `--date '2026-05-27 14:57:14'` (T replaced with space)
- Day One CLI output format: `Created new entry with uuid: 5FA7E07B6E804F4D827B19379166B88B`
- UUID regex `/[0-9A-F]{32}/i` confirmed matches output

### Acceptance test results (all 4 recordings)
| File | Status | journal_worthy | actions | dayone_id |
|------|--------|----------------|---------|-----------|
| `20230109 164356-9ED47ECE.m4a` | skipped | — (trivial) | 0 | none |
| `20260503 131612-41F3460A.m4a` | complete | false | 1 | none |
| `20260511 095238-21FC436B.m4a` | complete | false | 0 | none |
| `20260527 145714-68D17475.m4a` | complete | true (injected) | 1 | C7749AC62557451BBC204927673687A7 |

### Day One path smoke test
- Injected `journal_worthy: true` + `status: extracted` for `20260527 145714-68D17475.m4a`
- Pipeline created Day One entry → UUID `C7749AC62557451BBC204927673687A7`
- OmniFocus task created with `dayone://view?entryId=C7749AC62557451BBC204927673687A7` note

### Failed-entry resume test
- Injected `status: failed`, `failed_step: omnifocus`, kept `dayone_id: C7749AC62557451BBC204927673687A7`
- Reran: output was `[omnifocus] ... [done]` — NO `[dayone]` line
- Final state: `status: complete`, `dayone_id: C7749AC62557451BBC204927673687A7` (unchanged)
- **Result: PASS — no duplicate Day One entry created on failed-entry resume**

## Notes
- Source audio: `~/Library/Group Containers/group.com.apple.VoiceMemos.shared/Recordings/` — read-only, never touch
- State file: `~/.pi/agent/soc-processor-state.json`
- After a Day One app update, open it once to migrate the database — CLI works standalone after that
- Filename format: `YYYYMMDD HHMMSS.m4a`
