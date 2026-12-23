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

## Getting close to the reference in real time

The picture is an offline-quality still, so the default view gets the most care, and the office must look finished from every view the camera allows:

- Bake static light and ambient occlusion in Blender into lightmaps. Use real-time light and shadows only for robots and movable things.
- Physically based materials, an environment map, ACES or AgX tone mapping, light bloom and ambient occlusion.
- Instance repeated objects. Compress meshes and textures.
- The camera stays inside the room and looks in from the open side: limited turn to both near corners, limited tilt, zoom and pan. No full turn, no top view, and walls never move (user's decision, 2026-12-23).
- Target: 60 fps at 1080p on the development laptop (RTX 4060 Laptop, Ryzen 7 7435HS, 32 GB). Quality presets for weaker machines. Minimum hardware is undecided.

## Agent CLIs

Facts from official docs on 2026-12-23. Re-check against the installed version before coding an adapter.

- **Codex**: `codex exec --json`, `--sandbox read-only|workspace-write`, `--output-schema`, `codex exec resume <id>`. `--model` and `-c key=value` exist in 0.180.0; the effort setting is not confirmed yet.
- **Claude**: `claude -p --output-format stream-json`, `--model`, `--effort`, `--permission-mode`, `--allowedTools`, `--permission-prompt-tool`, `--resume`.
- **Antigravity**: `agy -p --output-format stream-json`, `--model`, `--effort`, `--json-schema`, `--sandbox`, `--conversation <id>`; `agy models` lists models. Actions that need approval are soft-denied and the run still exits 0, so exit code alone is not success.

All agents on one account share its quota: queue work, cap time and retries, stop cleanly when quota ends.

## Release constraint

Anthropic's legal page says third-party developers may not offer Claude.ai login in their apps or route requests through users' plan credentials, and should use API keys. It also says an end user may sign in to the unmodified Claude Code binary. It does not settle whether an app that launches that binary is allowed. So: personal use through the official CLI now, API-key adapters as a first-class option, and a written check of all three providers' terms before any release.

Source: https://code.claude.com/docs/en/legal-and-compliance

## Working defaults, open to change

- Up to 20 employees; the first office has 6 desks.
- New employees start as project only with human approval.
