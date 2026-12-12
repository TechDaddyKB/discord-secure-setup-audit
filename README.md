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

The desktop app stores encrypted drafts under the Electron user data directory. Only the most recent local slot is listed. Export before starting another project. Use a separate password for portable files. Recovery keys are pending. Never put secrets in messages or notes.

## Development

See [working agreements](AGENTS.md) and [delivery status](STATUS.md). Report security problems through GitHub private vulnerability reporting. Never include a server inventory or credentials.
