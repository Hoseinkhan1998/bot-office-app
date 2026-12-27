# Architecture

Decided 2026-12-23. Change a decision by editing this file with the reason.

## Stack

| Part | Choice | Reason |
|---|---|---|
| Desktop | Electron, electron-vite | needs child processes, files and an embedded browser |
| UI | React, TypeScript, Zustand | |
| 3D | Three.js, React Three Fiber, drei, postprocessing | lives in the same UI as chat and browser |
| Models | Blender, scripted in Python, exported to GLB | reproducible and fully ours |
| Storage | SQLite, preferring the runtime's built-in `node:sqlite` | avoids native rebuilds; confirm in phase 2 |
| Route editor | React Flow, phase 3 | |
| Installer | electron-builder, phase 5 | |

Add a dependency only in the phase that needs it.

## Shape

    renderer: office, chat, workflow
        | typed preload API
    main: windows, IPC validation, permissions
        |
    engine: tasks, routes, queue, approvals, event log
        |
    adapters: codex | claude | antigravity | direct API

One event stream drives both the chat and the 3D scene. The engine must be testable without a window. Closing or slowing the scene must not affect work.

## The browser

`src/main/browser/`, with its own typed preload API `window.browser` and the same sender and input checks as the engine.

- Every tab is a sandboxed `WebContentsView` in the partition `persist:browser`, without Node and without anything of ours. Permissions, devices, other protocols and unasked pop-ups are refused. A view lies above our page, so any open dialog makes it give way to a still picture.
- Picking: the click comes from real input events and the element is read in an isolated world, so a page cannot fake it. The card shows exactly what is sent; hidden text is left out. The engine marks it as content from a page and never an instruction.
- Run: only the user starts it. The window shows the exact command with its pre and post steps, and a command that changed since is not started. It runs without npm in a Windows job of its own and ends with the app, also after a crash. One run at a time.
- A download waits in our data folder, up to 50 MB, until the user answers.
- Limits: width presets change only the width; inside a frame only the whole frame can be picked; HTTP password dialogs do not open.

### The PM at work

- Its own work is one step per turn, numbered P1, P2, beside the T numbers of the team. The step begins as looking only, so a PM that talks holds nobody up; the first change or command makes it a writer.
- If somebody writes in the project then, the turn ends and the PM goes on in a copy, which the office joins like any other.
- Reports that arrive during its own step wait until the step has ended. Text alone makes no report.

### Pages of employees

`src/engine/pages.ts` knows no Electron; the window comes through the interface `Eyes` (`src/main/browser/eyes.ts`).

- Three tools for everybody who works, the PM too unless its level is "only read": `page_open`, `page_look`, `page_act`. At most 12 pictures and 60 uses in one round, because Codex carries every picture through all later steps.
- A task has its own server from its own folder, so a separate copy shows its own page. It runs in its own Windows job, is offered a free port through `PORT`, and Windows is asked who listens at a port, so a page of another program is never shown as the task's own. It ends with the task, a stop, and a crash.
- Every page has storage in memory that nobody shares, and the refusals of the browser; downloads, dialogs and leaving the task's server are refused and told to the employee.
- Starting a script follows the rules for commands. In a reading task it asks even at "trusted", not at "full". After 20 s without an answer the turn ends, and the answer arrives as a message.
- The report keeps the last picture of each page and width, one from before the change, and marks pictures older than the last change.

### Websites, in the office's browser and in Chrome

- `src/engine/web.ts` (`TaskWeb`) holds what may be done and speaks to the CEO; `web-rules.ts` names the steps that are always asked or never done; `sites.ts` says what one site is (public suffix list). None of them knows Electron. The browser comes in through `WebTabs` and `WebTab`.
- `Hold` in `src/main/browser/hands.ts` is the grip on one tab: works, paused, taken, over. It is the same for both browsers; below it lies `Line`, the DevTools protocol of a tab. `hands-page.ts` runs in an isolated world and reads through the real prototype getters, because a page can shadow properties with names.
- A step is aimed, asked, compared with what was asked, and only then done. What is asked is never repeated by itself, also after a broken connection.
- Every request of a held tab passes `Hold.passes`. In the office's browser that is the session's request hook; in Chrome it is `Fetch` of the debugger, with rules of `declarativeNetRequest` and a `sandbox` header for what `Fetch` does not see (WebSockets, new windows, downloads).
- `extension/` is Manifest V3 without packages. It keeps the list of its tabs itself and uses a tab only while the whole guard stands. All its rules are session rules for one tab and go with the grip, with a restart of the extension, and with the app.
- `src/main/chrome/link.ts` is the door: WebSocket on 127.0.0.1, one of three fixed ports, only while a pairing exists or is being made. A wrong origin, path or host gets no answer. Pairing: commitment, ECDH P-256, six digits on both sides; afterwards an HMAC proof from both sides on each connection. The secret lies in `safeStorage` here and in `chrome.storage.local` there.
- Why not native messaging: it needs a second program and registry keys for every browser, and our program cannot run as plain Node. Why not the extensions of Claude or Playwright: one serves only one tool, the other gives every tab and knows no rules of ours.
- The files Chrome loads lie at one fixed place in the app's data folder and are renewed at the start of the app; the extension then loads itself again when nobody works.

## Getting close to the reference in real time

The picture is an offline-quality still, so the default view gets the most care, and the office must look finished from every view the camera allows:

- Bake static light and ambient occlusion in Blender into lightmaps. Use real-time light and shadows only for robots and movable things.
- Physically based materials, an environment map, ACES or AgX tone mapping, light bloom and ambient occlusion.
- Instance repeated objects. Compress meshes and textures.
- The camera stays inside the room and looks in from the open side: limited turn to both near corners, limited tilt, zoom and pan. No full turn, no top view, and walls never move.
- Target: 60 fps at 1080p on the development laptop (RTX 4060 Laptop, Ryzen 7 7435HS, 32 GB). Quality presets for weaker machines. Minimum hardware is undecided.

## Agent CLIs

Measured facts, traps and the engine design are in `ENGINE.md`. In short: long-lived two-way connections (`codex app-server`, `agy acp`, Claude's stream-json), not one-shot commands, because only those ask for approval.

All agents on one account share its quota: queue work, cap time and retries, stop cleanly when quota ends.

## Working defaults, open to change

- Up to 20 employees; the first office has 6 desks.
- New employees start as project only with human approval.

## Day, night and theme (version 1.1)

- `src/shared/daylight.ts` computes how much day there is from the clock and the main city of the time zone. No place is asked for and no web is used.
- `src/shared/office/ambience.ts` turns that and the theme into five numbers: outside, blinds, day, sun, lamps. The table of states is tested there.
- `Daylight.tsx` is the only place that writes the light of the moment (`light.ts`); every material mixes the two bakes (`light_*.webp` for the day, `lamps_*.webp` for the lamps). A change of the room needs both bakes: `npm run assets`.
- The theme belongs to `nativeTheme` in the main process; the page follows `prefers-color-scheme`. All colours of the interface stand in `ui/colors.css`, and a test refuses others.

## Direct work and many chats (version 1.1)

- A run is one agent in one conversation. Its role is `pm`, `task`, `direct` or `approver`. The same person may have runs in several conversations; in one conversation it does one thing at a time.
- Direct work is a task record from the CEO without a duty to report. A plain answer stays `quiet` and out of the reports.
