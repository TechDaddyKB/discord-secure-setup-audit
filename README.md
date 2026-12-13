# Discord Secure Setup & Audit

A Tech Daddy Digital desktop app for people who want to know who can see each room in their Discord server.

**Coming Soon · Internal development build.** There is no signed release. Start with fictional data. **Migration visits can change a real server.** Use a disposable practice server only. Message publishing requires a saved owner project, a migration visit and separate approval for each post. The temporary bot checks its memberships and role, verifies an owner reaction in a private Discord message, reads configuration and leaves. A designated practice server has exercised a deep scan, private test-room creation, an owner-approved custom mention rule update, verified rule restoration and bot departure through the main-process services. The packaged walkthrough uses fictional responses. Broader live testing remains open.

Check Only can start a separate offline draft from the saved baseline. Use Protections for findings and Compare for estimated category audiences. See the [visit guide](docs/visit.html).

## Controlled migration and recovery

See the [migration walkthrough](docs/migration.html). In a disposable server, write down who should see, post and read history before opening the plan. Move one harmless synced room first. Check its sibling and a private room by direct link as an ordinary member. Reopen the journal, compare the remaining changes and approve the next segment separately. For a history test, use only fictional markers. Compare the empty-room alternative with an explicitly approved history change, then restore selected moves and verify both accounts again.

The room planner flags an unchanged @everyone bit 47 for review while preserving its exact value. Discord’s [published permission table](https://docs.discord.com/developers/topics/permissions) omits that bit. Unknown role edits and room overwrites remain blocked. When a move temporarily added staff readers, undo can close the original text room only with matching server state, membership and synced category evidence. A new dependency or drift requires fresh review.

Run the full suite for the 40-room interrupted migration, encrypted restart, membership and recovery cases. The resident-service test models a separate provider updating roles. It cannot certify a real provider.

## Provider checks

Read the [15 dated recipes](docs/providers.html). Tested covers the named action only. Keep staff help available for partial checks. Run `npm test` to compare the recipes with the app and check fictional ticket access. Test two different ordinary accounts and one assigned helper by direct link before and after closing. Check older misplaced rooms independently. A previous single pass report needs a fresh checklist.

## First-time owner rehearsal

Use a fresh fictional profile. Follow the [layout practice guide](docs/layout.html) for staff rehearsal only. The packaged suite runs tests/first-owner.mjs with an isolated profile, no network, real Electron zoom shortcuts, focus checks, a private history decision, a deferred question and two restarts. It also exercises the gaming template in tests/planner.mjs. Inspect every outstanding contrast result. Human testing is optional. Automated results do not establish whether people understand history exposure, follow focus, hear announcements or recover unaided on their own device. Never use participant data or a real credential in a rehearsal.

## Internal acceptance

The packaged suite walks all nine sample views with the keyboard, checks visible focus and selected states, and runs axe on those views, Projects, the security preview and emergency recovery. Review every “Manual checks” line, especially contrast. Automated checks cannot confirm that the instructions make sense or that a screen reader announces the right change. Use only a fictional profile for accessibility logs. The permission suite compares detailed and batch calculations for 10,000 fictional members in one room. It does not measure a full server migration.

For an optional first-time walkthrough, ask someone unfamiliar with Discord permissions to try the sample without coaching. Ask them to show who could see a room after a move, defer it, reopen the project and find help for a newcomer with private messages off. Have them explain when a real change would happen. Record confusing wording and missed focus by operating system, without names or account details. Repeat with keyboard only and with a screen reader. Stop release for a misleading pass, lost recovery, missing approval, unexpected access or exposed secrets.

See the [provider guide](docs/providers.html) for the practice boundaries. Keep live tests outside CI. A successful ticket notice can accompany a skipped category. Confirm the actual location, try direct links from a different ordinary account, close the ticket and repeat. An owner can see private rooms and cannot substitute for a second ordinary member.

## Channel messages

[Write and update a post](docs/messages.html) in Messages. Start with the copy option. The encrypted owner project stores the destination, dependencies, previous wording and bot receipt. Review files can include template text by choice and omit receipts. Use the latest project across visits. A new project or an old backup cannot discover existing posts by searching chat.

Run `node_modules/.bin/tsx --test tests/publishing.test.ts` or the full test suite. The packaged walkthrough exercises the native preview, simulated Discord confirmation, approved creation and revision, plus manual copy. No real tokens belong in CI. In a disposable server, create one clearly marked welcome with a service placeholder. End the visit, change the service in the same project and reconnect the same bot. Verify the stale notice, unchanged custom words, identical post ID, no pings, no second post and untouched owner messages. Compare the owner and ordinary member views after removal.

## Try it locally

Use Node 24 or newer. Run these commands in the repository directory.

```sh
npm ci --ignore-scripts
node node_modules/electron/install.js
npm start
```

For a new server, follow the [template walkthrough](docs/templates.html). Combine Gaming Community and Streamer / Content Creator, compare separate and shared notices and check the two private audiences. Choose Complete Redesign in an existing draft for the same questionnaire and explicit role mapping. No bot is needed for a fictional plan.

Choose **Explore a sample audit** and follow the [one-room practice guide](docs/layout.html). Start in Guided, select Custom Scope and choose only #announcements. Defer the move first, then revisit it and approve News. Verify the other rooms in Compare. In Visual editor, try moving #old-reports into Community and preview the safer empty-room option. See the [practice guide](docs/index.html).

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

## Temporary visits

Use the [illustrated setup guide](https://techdaddykb.github.io/discord-secure-setup-audit/visit.html). Use one dedicated owner-created application with a single managed Administrator role, no interactions endpoint and no ongoing duties. The app checks ownership and membership, but cannot detect every other program using the same token. Its team owner, if applicable, must also own the server.

Every scan starts in Check Only by default. Keep the visit open only if you want to recheck the role or review a proposal. Return through Project to compare a fresh scan with the saved plan. A review confirms the proposal shown, never grants execution authority and is never exported. Check Only and Review leave settings, rooms and memberships unchanged. The temporary bot sends a direct message and leaves the selected server. Offline planning is available even when another membership blocks connection.

### Migration and recovery

Read the [owner walkthrough](docs/migration.html) before enabling a migration visit. This separate path requires a deep scan, top bot placement and a saved owner project. Select the scope, inspect impact, protect staff and approve the actual plan. Start with Live Migration. Limited Maintenance affects the selected categories and their dependencies. Full Maintenance requires a validated, separately accessible kit. Use a pilot when available. Interrupted runs stay in the local encrypted journal. Keep the original local project directory and the separate kit.

The tests simulate failed writes, lost responses, later staff edits, interrupted restrictions, partial undo and a second computer opening a kit without the first profile. The packaged suite uses fictional API responses and isolated temporary profiles. It never calls Discord. New objects stay for manual review. Bulk changes exclude personal overrides, bot-managed categories and active onboarding exceptions. A separate reviewed repair can block one existing role grant in one unsynced bot-managed text room. It preserves personal rules and checks the exact result. Check the bot’s settings for future tickets separately.

### Bot guides

[Choose bots and test entry](docs/bots.html) with the sample server. Use Bot guides to compare Discord settings, installed roles and third-party research. The app uses managed bot IDs, never a name match. Choose Installed for another trusted app and verify its capabilities yourself. Only owners control invitations and dashboards. No integration is certified. Live practice confirmed Discord spam detection settings, Dyno role recognition, saved public greeting settings, a synced entrance and the missing web challenge suggestion. Discord’s role preview verified the entrance and Member visibility. One regular newcomer received one Dyno greeting with DMs off after departure. No challenge provider or other delivery path is certified. Choose Research to compare the [15 provider walkthroughs](docs/providers.html) and see specific reasons to stop. An installed role alone cannot establish that a job works.

The setup book is an unencrypted HTML file with private details. The separate checklist is generated only from selected job names and fixed tests. Print either offline. A scan or completed migration clears previous confirmations. Draft backups do not supply live evidence. The packaged suite tests both exports and a fictional visit with an existing greeter, spam blocking and an unmet web challenge. For live acceptance, use a disposable server with those conditions, repeat the comparison after a Check Only visit and have an ordinary account test entry after removal. Never use real credentials in CI.

### Discord protections

Follow the [illustrated security walkthrough](docs/protections.html). In the sample audit, open Protections and try Club reminders. Confirm Moderator as a reader and compare #general with #staff-chat. Test a repeated name and six different names locally. The examples never send messages.

For a real practice visit, open Protections, select specific fixes, choose Fix it for me and preview security fixes separately in Migrate. Discord actions require the same approval, backup, conflict detection, readback and recovery as other migrations. Automatic timeouts also require a separate explicit decision. Existing alerts, custom explanations, word lists and exceptions are shown before approval. Recheck after changes. Unknown inventories never count as empty ones.

Scans read the [AutoMod inventory](https://docs.discord.com/developers/resources/auto-moderation), [server settings and invite metadata](https://docs.discord.com/developers/resources/guild) and [webhook destinations](https://docs.discord.com/developers/resources/webhook#get-guild-webhooks). The app discards invite codes and webhook credentials. Encrypted owner files can include private rule text. Shared plans and replies exclude native settings and personal choices. A bot cannot complete every owner task. Use the manual steps for moderator two-factor authentication, Rules Screening, service changes and unfamiliar settings.

### Optional practice check for maintainers

After explicit authorization, invite the dedicated bot to a disposable test server. Set BOT_APP_ID, BOT_TOKEN and TEST_GUILD_ID in a private environment file outside the repository. If configured, ESTABLISHED_TEST_GUILD_ID must differ. Do not use this check on a community server. The check reads a standard snapshot in memory and removes the bot. It never prints the token or server inventory.

```sh
node --env-file=/absolute/path/to/discord.env --import tsx tests/practice.ts --practice
```

Match the displayed visit number, react to the private bot message and wait for removal verification. On any interruption check the Discord member list and remove the bot manually if needed. The script never runs in CI. For the platform behavior see [Discord membership and removal](https://docs.discord.com/developers/resources/user#leave-guild), [role hierarchy](https://docs.discord.com/developers/topics/permissions#permission-hierarchy), [reaction verification](https://docs.discord.com/developers/resources/message#get-reactions) and [rate limits](https://docs.discord.com/developers/topics/rate-limits).

## Security audit

Try the [owner walkthrough](docs/permissions.html). A deep scan can show usernames during the open project. Usernames stay outside the project schema. Member samples are opt-in for encrypted saves and backups. Room exceptions use a server-scoped hashed reference. Sanitized plans exclude member data, assignment answers, thread inventory, decision history and individual overwrites. Shared policies and templates retain role rules. A recorded review has no execution authority.

The main process checks the [signed library](https://techdaddykb.github.io/discord-secure-setup-audit/security-library.json) once at launch without project data, cookies or Discord credentials. The bundled copy works offline. The owner chooses when to install a verified update. Keep the Ed25519 library signing key separate from app and installer keys. For a data update, increment the version, explain the change and edit only supported flag ratings or guidance in the payload. Use the field order in desktop/library.ts. Sign the UTF-8 bytes of compact JSON.stringify(payload) with Ed25519 and encode the signature in standard base64. Publish the envelope in docs/security-library.json through a checked PR. Never reuse a version. Correct an erroneous rating with a higher signed version. New flag semantics or engine versions require a desktop update.

Finish all migrations before accepting a library change. Choose Later to keep the offer pending this session. The next launch checks again. A completion receipt contains a digest of the encrypted journal. A missing or mismatched receipt holds installation until the app can check that project. Open older projects in Guided and retry. Never delete recovery material to clear a warning.

Phase 11.4 checks the production rules path and a separate offline package preflight. The latter uses a throwaway signing identity and fictional bytes in tests/packageReview.test.ts. It has no download or install path. Phase 12 must still verify the actual release identity, platform signatures, a backup, owner approval bound to the exact package, deferral during live work and restored projects and preferences after upgrade.

Run npm test for the encrypted reopen scenario and simulated owner challenges. The Electron smoke test covers purpose confirmation, access simulation, linking a template and recording a report. These tests use fictional data. Large Discord reviews that exceed the message limit stay blocked. The simulator checks sampled memberships and common assignment paths. It cannot establish which third-party menus can be combined, archived thread access or future assignments.

## Project files and offline reviews

Follow the [file and review walkthrough](docs/projects.html). All exports require a file passphrase. The owner’s local vault stores the original sanitized plan and reverse ID mapping before writing the shared file. Reviewers can propose changes and comments offline. Returned edits are compared against the stored original and the current draft. Only selected edits are staged. Approved policy baselines and Discord authorization stay under owner control.

Ordinary portable files include the owner's history and review mappings, with separate choices for member samples and configuration snapshots. Full backups additionally contain all configuration backups and unexpired prior assignments. Never send either personal file to a reviewer. The app accepts files up to 32 MB. Existing vaults remain readable. Older anonymous exports lack the invitation reference needed to merge a returned review.

Undo capture is opt-in during a deep scan. The main process stores previous human member assignments in separate authenticated .undo files with a per-project derived key. Local vault recovery alone does not transfer those files. Use a full backup for that purpose. Expiration defaults to 30 days. Cleanup runs at startup, while open and before use. Exported copies remain outside app control. Import filters expired entries and preserves the deadlines of valid entries.

The packaged tests use isolated owner, reviewer and recovery profiles. They check the attachment proposal, rejection of the private move, persistence after restart, mock deep-scan capture, independent audit removal, full import and deletion. Run both Linux storage modes and the Windows and macOS packaged suites. Those offline review and file checks do not change a server.
