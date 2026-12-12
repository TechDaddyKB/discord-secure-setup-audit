# Discord Secure Setup & Audit

This is a Tech Daddy Digital desktop companion for first-time Discord owners. Keep this file and CHANGELOG.md current when decisions or release checks change. Use the navy palette, white mark, circuit shield and readable language.

- Keep the renderer sandboxed and offline. Only the main process may use Discord, files or OS key storage. Never log credentials, save bot tokens, export approvals or commit live data. No telemetry or Sonar analysis.
- Use fictional servers. No real server testing without a designated practice server and its owner's consent. A review session must never silently become an execution session.
- Require exact sync outside one approved onboarding entrypoint and explicitly designated bot-managed categories. Preserve unresolved differences for review. Never auto-punish. Never enable real edits without owner verification, preview, drift checks, encrypted recovery, approval and postcondition checks.
- Run npm ci --ignore-scripts, npm run build, npm test, node node_modules/electron/install.js and node tests/smoke.mjs (use xvfb-run -a on headless Linux). Run git diff --check. Check workflow edits with zizmor offline.
- Use branches and owner-reviewed PRs. Do not release until all three platforms pass signing and verification. Keep public guide content in docs and private coordination material out of this repository.
