# Discord Secure Setup & Audit

This is a Tech Daddy Digital desktop companion for first-time Discord owners. Keep this file and CHANGELOG.md current when decisions or release checks change. Use the navy palette, white mark, circuit shield and readable language.

- Keep the renderer sandboxed and offline. Only the main process may use Discord, files or OS key storage. Never log credentials, save bot tokens, export approvals or commit live data. No telemetry or Sonar analysis.
- Use fictional servers. No real server testing without a designated practice server and its owner's consent. A review session must never silently become an execution session.
- Require exact sync outside one approved onboarding entrypoint and explicitly designated bot-managed categories. Preserve unresolved differences for review. Never auto-punish. Never enable real edits without owner verification, preview, drift checks, encrypted recovery, approval and postcondition checks.
- Run npm ci --ignore-scripts, npm run build, npm test, node node_modules/electron/install.js and node tests/smoke.mjs (use xvfb-run -a on headless Linux). For desktop changes run npm run package and the packaged tests in README.md. The offline move and restart must agree across all three platforms. Run git diff --check. Check workflow edits with zizmor offline.
- Use branches and PRs. During development the owner authorized merges after required checks pass without an additional review. Restore owner review at development completion. Do not release until all three platforms pass signing and verification. Keep public guide content in docs and private coordination material out of this repository.

- Phase 2 uses a dedicated bot and one server per visit. Block other memberships before contacting any guild. A matching owner reaction authorizes only its stated scope. Preserve manual cleanup instructions when removal is uncertain. Never put a bot token in a fixture, URL, command argument, log or project. The optional practice test in README.md must stay out of CI.

- Phase 3 uses the main process to verify signed, data-only rule updates. Keep private keys outside Git. Require owner installation, immutable prior reports and scoped fresh review. Never treat saved history as authorization. Keep names from deep visits out of project data and sanitized exports. Run the encrypted reopen and independent change test in tests/security.test.ts whenever changing permission logic.

- Phase 4 keeps identity mappings in the owner's encrypted project. Inspect both outbound files for accidental member information. A reply contributes selected draft edits only. Preserve fresh verification and category sync. Keep raw undo assignments outside renderer IPC and ordinary saves. Check cross-profile review and full recovery import with the packaged suite. Never reset expiry dates on import.

- Phase 5 keeps one local draft across Guided, Visual editor and Compare. Require explicit expansion for out-of-scope edits and separate confirmation for old history. Test both accepting and deferring the one-room News move in tests/layout.test.ts and the desktop walkthrough. Keep server differences isolated to the affected items and their dependencies.

- Phase 6 consolidates proposed rooms only. Compare purpose, audience, posting rules and dependencies. Require a decision before sharing announcements and preserve distinct access roles. Keep new entrances additive and check advanced onboarding in Discord. Run tests/design.test.ts and the packaged tests/planner.mjs walkthrough for both setup and redesign.

- Phase 7 requires a distinct migration visit, an owner-approved segment, a fresh deep inventory and an authenticated backup before writes. Never retry uncertain creations, delete rooms for rollback or treat a pre-run kit as proof. Keep personal, bot-managed and active onboarding exceptions out of bulk edits. Preserve exact server and dependency checks, membership record expiry and the separate approval for newly visible history. Run tests/migration.test.ts and the two-profile fictional kit walkthrough in the packaged suite. Live write testing remains a separate phase 11 gate.
