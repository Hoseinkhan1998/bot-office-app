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

## Checks in the real window

After `npm run build`, one after the other:

| | |
|---|---|
| `npm run e2e` | hiring, editing, chat, approval, stop, report, opening again, in both languages |
| `npm run size-check` | small windows and enlarged screens |
| `node scripts/input-check.mjs` | camera and mouse |
| `node scripts/browser-check.mjs` | the browser and its refusals |
| `node scripts/eyes-check.mjs`, `node scripts/plain-eyes.mjs` | pages of employees, the second one without the switches of Playwright |
| `node scripts/crash.mjs` | the app is really killed while agents work |
| `node scripts/pace-check.mjs` | drawing in front, behind and minimised |
| `node scripts/motion-check.mjs` | bodies: nobody passes through anything |
| `npm run dist`, then `node scripts/installed-check.mjs` | the finished app |

`npm run perf` measures speed, `npm run ui-shots` and `npm run flow-shots` take pictures of all windows, `node scripts/media.mjs` makes the pictures of the README.

## The engine without a window

Needs a signed-in tool and uses its quota. Example teams are in `docs/progress/05/teams/`.

```powershell
npm run team -- --probe
npm run team -- --project D:\some\project --team docs/progress/05/teams/1-codex-pm.json "your request"
```

## Models and light

`npm run assets` builds the models and bakes the light with Blender (about seven minutes on an RTX 4060). `npm run assets -- --fast` is quick and rough, for trying.
