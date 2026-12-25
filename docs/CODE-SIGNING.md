# Code signing policy

**Now:** the installer is not signed, so Windows warns before it starts when it was downloaded with a browser. Every release has the SHA-256 of its installer, and proof of the source it was built from: `gh attestation verify <installer> --repo Hoseinkhan1998/bot-office-app`.

The app installs an update only when it is signed with our own Ed25519 key. Its public half is in [update-keys.mjs](../src/main/updates/update-keys.mjs); the private half is kept outside of GitHub.

**Planned:** the installers, which GitHub Actions already builds from the source in this repository, are also signed with a certificate for open-source projects. We want to apply to SignPath Foundation for it. This page changes when that is in place, and not before.

## Who does what

| Role | Who |
|---|---|
| Author, reviewer | [Hoseinkhan1998](https://github.com/Hoseinkhan1998) |
| Approver of a release | [Hoseinkhan1998](https://github.com/Hoseinkhan1998) |

Changes from others are read by a reviewer before they come in. Every signed release needs the yes of the approver.

## Privacy

Bot Office has no account, no telemetry and no server of its own. Your chats, tasks and reports stay in `%APPDATA%\Bot Office`.

Data leaves your computer in these cases:

- **Updates of the app.** It asks GitHub a few times a day whether there is a newer version, and loads one when you say so. GitHub sees your IP address, as with every download; no id of you or your installation is sent. You can switch this off in the settings.
- **The agents you connect.** Codex, Claude Code and Antigravity send your messages and what they read of your project to their makers, under your own account and their terms.
- **The browser in the app** opens the pages you or your agents ask for. What an employee reads on a website goes to the maker of its tool like everything else it reads. Employees open only sites you allowed.
- **The extension for Chrome**, if you add it, talks only to the app on the same computer. It works in tabs of its own or in one you hand over, and does not read your other tabs, history, cookies or passwords. What an employee sees in its tab goes to the maker of its tool, as above, also when you are signed in there.
- **Looking for newer versions** of the connected tools asks the public package registry. Nothing about you is sent.

Removing the app leaves your office in that folder; delete the folder to remove it too.
