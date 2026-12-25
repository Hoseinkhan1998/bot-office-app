# Code signing policy

**Now:** the installer is not signed, so Windows warns before it starts. Every release names the SHA-256 of its installer.

**Planned:** releases are built by GitHub Actions from the source in this repository and signed with a certificate for open-source projects. We want to apply to SignPath Foundation for it. This page changes when that is in place, and not before.

## Who does what

| Role | Who |
|---|---|
| Author, reviewer | [Hoseinkhan1998](https://github.com/Hoseinkhan1998) |
| Approver of a release | [Hoseinkhan1998](https://github.com/Hoseinkhan1998) |

Changes from others are read by a reviewer before they come in. Every signed release needs the yes of the approver.

## Privacy

Bot Office has no account, no telemetry and no server of its own. Your chats, tasks and reports stay in `%APPDATA%\Bot Office`.

Data leaves your computer in these cases:

- **The agents you connect.** Codex, Claude Code and Antigravity send your messages and what they read of your project to their makers, under your own account and their terms.
- **The browser in the app** opens the pages you or your agents ask for.
- **Looking for newer versions** of the connected tools asks the public package registry. Nothing about you is sent.

Removing the app leaves your office in that folder; delete the folder to remove it too.
