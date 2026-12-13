# Discord Secure Setup & Audit

A Tech Daddy Digital desktop app for people who want to know who can see each room in their Discord server.

**Coming Soon · Internal development build.** There is no signed release. Start with fictional data. Server configuration changes and message publishing are disabled. The experimental connector sends a private code to the server owner, reads configuration and leaves the server. It has only been tested with simulated Discord responses.

## Try it locally

Use Node 24 or newer. Run these commands in the repository directory.

```sh
npm ci --ignore-scripts
node node_modules/electron/install.js
npm start
```

Choose **Explore a sample audit**. In the visual editor find old-reports, move it to Community and open Compare. Notice who would gain access to older messages. Restore the starting layout. See the [practice guide](docs/index.html).

The desktop app stores encrypted drafts under the Electron user data directory. Open All local projects to select a save by date. Names remain encrypted. Use a separate password for portable files. We strongly recommend saving or printing the optional recovery key when starting a project. Keep it separate from the local .vault file. The key unlocks a surviving local file without the original account or passphrase. Portable files always require their own password. Never put secrets in messages or notes.

## Development

See [working agreements](AGENTS.md) and [delivery status](STATUS.md). Report security problems through GitHub private vulnerability reporting. Never include a server inventory or credentials.

## Check an internal package

Run `npm run package` after installing dependencies. This stages only the bundled application in an unsigned Electron package for the current OS. It does not create a public installer. Run `node tests/packaged.mjs` on Windows or macOS. On Linux with Xvfb, D-Bus and gnome-keyring installed, run both commands below.

```sh
xvfb-run -a bash tests/linux-desktop.sh
xvfb-run -a bash tests/linux-desktop.sh --fallback
```

The walkthrough checks process isolation, moves a fictional room offline, relaunches the package, compares the exact history warning, restores a copy with a recovery key and reopens a portable export. The OS keychain is real. The test substitutes temporary file destinations for native pickers, checks the private print sheet without sending it to a printer, cancels the native connection prompt and fails if any Discord request is attempted. The Linux helper uses a disposable keyring and the fallback test verifies that insecure storage cannot save without a password.
