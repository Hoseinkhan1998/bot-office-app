# Development

```powershell
npm install
npm run dev
```

`npm run build` and then `npm start` opens the built app. `npm run typecheck` and `npm test` are the quick checks.

## Switches

Environment variables, only in the unpackaged app:

- `BOT_OFFICE_DEMO=1`: scripted robots without agents, for looking at the scene.
- `BOT_OFFICE_DEBUG=1` with `BOT_OFFICE_SIMULATED=1`: every window with a scripted team, without using any quota. The data stays apart from the real office (`BOT_OFFICE_DATA` or `out/debug-data`).

Everything simulated is labelled as such.

## Checks

`npm run typecheck` and `npm test` need no window, no account and no graphics card (about one minute). GitHub runs both and the build for every push and pull request. Two tests measure speed; `BOT_OFFICE_SLOW_COMPUTER=1` leaves them out, as on the shared computers of GitHub.

The others are for Windows. Their pictures go to `out/`. The times are from a laptop with an RTX 4060.

### In a real window, without an account

They open windows, so leave the mouse alone meanwhile. Run `npm run build` first, then one after the other:

| | | about |
|---|---|---|
| `npm run e2e` | hiring, editing, chat, approval, stop, report, opening again, in both languages | 1 min |
| `npm run size-check` | small windows and enlarged screens | 1 min |
| `node scripts/input-check.mjs` | camera and mouse | 1.5 min |
| `node scripts/browser-check.mjs` | the browser and its refusals | 1 min |
| `node scripts/eyes-check.mjs`, `node scripts/plain-eyes.mjs` | pages of employees, the second one without the switches of Playwright | 1.5 min |
| `node scripts/web-check.mjs`, `node scripts/web-plain.mjs` | employees on websites, with a hostile site of our own; the second one without the switches of Playwright | 2 min |
| `node scripts/chrome-check.mjs` | the extension in a separate Chromium, whose program `BOT_OFFICE_CHROMIUM` names; never your own Chrome | 5 min |
| `node scripts/pointer-check.mjs office`, `... chrome` | the mouse of an employee: its tip is where the click lands, in frames, scrolled, zoomed and on hostile pages | 3 min each |
| `node scripts/desktop-check.mjs` | windows of the computer, with a small window of its own behind the others; it never touches yours | 2 min |
| `node scripts/familiar-check.mjs` | the message box and what it carries | 1 min |
| `node scripts/theme-check.mjs` | light and dark, and the contrast of the words | 3 min |
| `node scripts/sample-check.mjs` | the sample day | 1.5 min |
| `node scripts/crash.mjs` | the app is really killed while agents work | 0.5 min |
| `node scripts/pace-check.mjs` | drawing in front, behind and minimised | 0.5 min |
| `node scripts/motion-check.mjs` | bodies: nobody passes through anything. No window, but most of the processor | 12 min |

`npm run perf` measures speed and says something only on a computer with a graphics card. `npm run ui-shots` and `npm run flow-shots` take pictures of all windows, `node scripts/media.mjs` makes the pictures of the README (it needs `ffmpeg`).

### The finished app

| | | about |
|---|---|---|
| `npm run dist` | builds the app and its installer into `release/` | 3 min |
| `node scripts/sample-packaged.mjs` | the sample day in it | 2 min |
| `npm run dist -- --check`, then `node scripts/installed-check.mjs` | installs, updates and removes it | 5 min |
| the same build, then `node scripts/install-line-check.mjs` | `install.ps1`, the script behind the line in the README | 1 min |
| `node scripts/self-update-check.mjs <builds> <older> <newer>` | the app updates itself, and everything that can go wrong | 6 min |

The second build is called "Bot Office Check". It has its own name, id and shortcuts, so a Bot Office you really use is never touched. Every check that opens an app compares your shortcuts before and after, and fails when one has changed.

For the last one, make a key only for checks and two builds. Start all of it in a Windows PowerShell window of its own:

```powershell
$env:BOT_OFFICE_RELEASE_FOLDER = '..\<project>-playground\release key'
node scripts/update-key.mjs
$env:BOT_OFFICE_CHECK_KEY = '<the public key it printed>'
$env:BOT_OFFICE_CHECK_VERSION = '1.2.0-beta.1'
npm run dist -- --check
```

Copy the installer, its `.blockmap` and `latest.yml` from `release-check/` to `<builds>/1.2.0-beta.1/`, and do the same with `1.2.0-beta.2`. Only a check build reads `check-wishes.json` in its data folder, where the check names a server on this computer. `npm run dist` fails when a normal build has any of that in it.

### With an account

`scripts/real-*.mjs`, `scripts/engine-ipc.mjs` and `scripts/unpacked-day.mjs` give real work to Codex, Antigravity or Claude Code. They need the tools signed in and **use their quota**, a few minutes each. Read the first lines of a script before you start it.

Checks that install something or let agents work do so only in one folder beside the project, `<project>-playground`, or in the one that `BOT_OFFICE_PLAYGROUND` names. They refuse every other place.

## The engine without a window

Needs a signed-in tool and uses its quota. Example teams are in `docs/examples/teams/`.

```powershell
npm run team -- --probe
npm run team -- --project D:\some\project --team docs/examples/teams/codex-pm.json "your request"
```

## Releases

1. Put the version into `package.json`, the notes for GitHub into `docs/releases/1.2.0.md`, and what the app itself shows into `docs/releases/1.2.0.news.json`: a few plain lines in English (`en`) and Persian (`fa`).
2. The tag `v1.2.0` starts `.github/workflows/release.yml`. It checks, builds and publishes a pre-release: the installer, its `.blockmap`, `latest.yml` and `SHA256SUMS.txt`. No app offers a pre-release.
3. Load the installer from the pre-release and try it. Then sign exactly this file on the computer that has the key, and commit the result to `main`:

   ```powershell
   node scripts/sign-update.mjs 1.2.0 .\Bot-Office-Setup-1.2.0.exe
   ```

   It writes `docs/releases/1.2.0.update.json`.
4. The workflow "Promote" compares signature, installer and `latest.yml`, uploads the signed file as `update.json` and makes the release the latest one. From then on every installed app offers it.

### The key

The app installs only what is signed with our Ed25519 key, whatever GitHub answers. `node scripts/update-key.mjs` makes the pair once. The private key goes to `%USERPROFILE%\.bot-office-release\`, readable for that user only, and never into the repository, a workflow, a log or a message. Keep a copy in a safe place: without it, everybody has to install the next version by hand. The public key belongs into `src/main/updates/update-keys.mjs`. Without one the app never looks for updates, and the release workflow fails.

To change the key, list the new public key as a second line, publish that version signed with the old key, and use the new one from the version after it. If the old key got into other hands, take it out of the list in that same version.

## Models and light

`npm run assets` builds the models and bakes the light with Blender (about seven minutes on an RTX 4060). `npm run assets -- --fast` is quick and rough, for trying.
