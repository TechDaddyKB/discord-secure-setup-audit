# Changes

## Unreleased

Introduced the desktop development build, fictional server walkthrough, encrypted planning files, role simulator, experimental read-only configuration scan and practice guide. No stable binaries are available.

Wait for secure storage detection before displaying password controls. List older local saves by date so starting another project does not hide earlier work.

## Phase 1 desktop architecture

- Package the desktop app for internal checks on Windows, macOS and Linux. Verify the same offline history preview after a full restart.
- Protect local saves with a verified system keychain and optional additional passphrase. Require a passphrase when secure storage is unavailable. Keep older files readable.
- Add optional per-project recovery keys, local save and print, and recovery into a separate copy. Keep portable exports independent of the account and recovery key.
- Open existing drafts without rewriting their contents. Calculate comparison results in the main process through an allowlisted bridge.

- Require a fresh native confirmation before contacting Discord. Exercise cancel, print preview and skip paths offline in the packaged test.
