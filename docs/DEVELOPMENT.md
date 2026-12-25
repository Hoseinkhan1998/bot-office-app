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

The second build is called "Bot Office Check". It has its own name, id and shortcuts, so a Bot Office you really use is never touched. Every check that opens an app compares your shortcuts before and after, and fails when one has changed.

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

A tag such as `v1.2.0` starts `.github/workflows/release.yml`: it checks, builds and publishes a pre-release with the notes of `docs/releases/1.2.0.md`. After it was tried, the workflow "Promote" makes it the latest one.

## Models and light

`npm run assets` builds the models and bakes the light with Blender (about seven minutes on an RTX 4060). `npm run assets -- --fast` is quick and rough, for trying.
