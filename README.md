<div align="center">

# Bot Office

**You are the boss. Your AI agents have an office, and you can watch them work.**

[![Download for Windows](docs/media/download.svg)](https://github.com/Hoseinkhan1998/bot-office-app/releases/download/v1.13.1/Bot-Office-Setup-1.13.1.exe)

[فارسی](README.fa.md) · [How it works](docs/HOW-IT-WORKS.md) · [Film (61 s)](docs/media/film.mp4) · [All versions](https://github.com/Hoseinkhan1998/bot-office-app/releases)

![A real-time 3D office where small robots work at their desks](docs/media/work.gif)

</div>

Bot Office is a Windows desktop app. You talk to your project manager, or straight to any employee. The manager does the work alone or shares it with a team of AI employees, as you say, checks what comes back and reports to you. Both run on the coding agents you already use: **Codex, Claude Code and Google Antigravity**, side by side in one team.

The 3D office is not a decoration on top. Every robot shows what its agent is really doing at that moment: thinking, typing, testing, waiting for your permission, or drinking coffee because it has nothing to do.

## Install

Bot Office needs 64-bit Windows 10 or 11 and no administrator rights. There are two ways; the app opens by itself when it is ready.

**With one line.** Open **PowerShell** from the Start menu, paste this and press Enter:

```powershell
irm https://raw.githubusercontent.com/Hoseinkhan1998/bot-office-app/main/install.ps1 | iex
```

[The script](install.ps1) loads the newest installer from this repository's releases, compares its SHA-256 with the published one, and starts it. Windows normally shows no warning this way.

**With the installer.** [Download it](https://github.com/Hoseinkhan1998/bot-office-app/releases/download/v1.13.1/Bot-Office-Setup-1.13.1.exe) (123 MB) and run it. It is [not signed yet](docs/CODE-SIGNING.md), so Windows will probably say "Windows protected your PC". Choose **More info**, then **Run anyway**.

If Smart App Control is on in Windows 11, it may block the app either way until it is signed.

For real work you need at least one of these tools with your own account: [Codex](https://learn.chatgpt.com/docs/codex/cli), [Claude Code](https://code.claude.com/docs/en/setup) or [Google Antigravity](https://antigravity.google/docs/cli). The version you have is fine: the office looks for it and works with older ones too. If nothing is installed, **Accounts** offers a separate copy for the office with one click, straight from the maker. Then press **Connect**. The tool's own sign-in opens; Bot Office never sees your password.

The Antigravity app and `agy`, its command line tool, are two programs, and each is updated by itself. The office works with `agy`. If yours is old or missing, **Accounts** says so and shows the command that updates it: `agy update`.

## Try it without an account

Choose **"Watch a sample day"** in the first window. A prepared team goes through one small job, from your message to the accepted report. Nothing real happens, no account is needed, and the window says "Sample" the whole time.

The [film](docs/media/film.mp4) (61 s) shows a real team instead, recorded before the layout of 1.4: the manager and the developer on Codex, the reviewer on Antigravity. Waiting runs at ten times the speed and says so. The reviewer was given one house rule the developer did not know, so that you see work being sent back. Pictures with the badge "Sample" or "Simulated" show the scripted team.

## What it does

| | |
|---|---|
| ![Chat beside the office](docs/media/chat.jpg) | **One conversation.** You write what you want, in Persian or English. The manager turns it into tasks with clear criteria, and you get one answer with proof. |
| ![A list of steps with ticks, thoughts and actions below it](docs/media/steps.jpg) | **Watch the work.** Longer work shows its steps, and each gets its tick when it is done. Below them stands live what the agent is thinking, saying and doing. Later it is one line that a click opens. |
| ![The chats of two projects beside the office of one of them](docs/media/projects.jpg) | **Every project is an office of its own.** It has its own project manager, team, lines, notes and permissions, and nothing of one reaches another. A new project can start with a copy of a team you have. Several can work at once: a mark shows which chat works, waits for you or has something new. |
| ![The office on its way from one floor to the next](docs/media/floors.jpg) | **Every office is a floor.** The sign by the clock says where you are, and the buttons at the edge work as in a lift: one click and you ride past the ceiling to another project. A dot on a button shows that somebody there works or waits for you. |
| ![A forked chat, with a line where the shared part ends](docs/media/fork.jpg) | **Try it another way.** Fork a chat from any finished answer: the new one knows everything up to there, and both go on apart. If the project uses Git, the branch stands below the message box and can be switched there; whatever would lose a file is refused. |
| ![The workflow drawing](docs/media/workflow.jpg) | **You draw who may give work to whom.** Lines with conditions, retry limits and approvals. Work never takes a way you did not draw. Or ask the manager to build a team for the project: it proposes people and lines on a card, and you change them, leave some out and say yes. Only you hire. |
| ![A report](docs/media/report.jpg) | **Reports are checked, not believed.** The office compares what an agent says with what really happened: changed files, commands and their results. A claim without proof is marked. |
| ![The browser](docs/media/browser.jpg) | **A browser inside.** Start your project, point at an element or draw on the page, and send it with a word beside each mark. Employees can look at the pages they build, too. |
| ![A question about a website](docs/media/website.jpg) | **They use websites, you hold the reins.** An employee opens a site in a tab you see, or in your own Chrome if you add the extension, and a mouse with its name shows every move. You are asked for every site, and again before anything is sent, bought, deleted or signed in. Whoever you give full access is asked about money only. One click in the page and it is yours. |
| ![A window of the computer](docs/media/windows.jpg) | **They see your windows and help you there.** With a switch of its own, for whom you choose, an employee looks at an open program, reads it, writes and presses buttons, or tells you step by step where to press. Your mouse and keyboard stay yours the whole time. |

Also inside: a black theme with a real night in the office, files, folders and `@` names in a message, a plan before any change, your own **skills** from Codex, Claude Code and Antigravity with `/` for the whole team, changes of a person taken back with one button, several people writing at once in separate copies that are joined afterwards, notes the team remembers, approval by a colleague, stop and continue, recovery after a crash, and updates with one click that wait until nobody works.

## What makes it interesting to read

- **Three different agent protocols behind one interface**: JSON-RPC (`codex app-server`), the Agent Client Protocol (`agy acp`) and Claude Code's stream-json, all with long-lived connections so that every action can be approved or refused.
- **An engine that knows no window.** Tasks, routes, approvals and recovery are plain TypeScript with an event log in SQLite, tested with scripted agents.
- **Evidence instead of trust.** Models say "all tests pass" when they do not. Snapshots before and after each round, seen commands and damage checks for non-Latin text make the difference visible.
- **Security as a design input**: sandboxed renderer, one typed and validated bridge, a strict allow-list for commands that need no question, agents that end with the app even if it is killed.
- **A modelled and baked scene**: everything is made by Blender scripts in this repository; light is baked, robots are lit live, and a body check looks for a robot passing through a chair in every movement.

The long version, with diagrams, is in [How it works](docs/HOW-IT-WORKS.md).

## Honest limits

- Windows 10 and 11 only.
- The installer has no certificate yet. Updates are checked with [a signature of our own](docs/HOW-IT-WORKS.md#updates) instead.
- The terms and limits of the tools you connect apply, and a team uses more of your quota than one agent.
- **A team does not write better code than a single agent.** In two measured tasks it was slower once, quicker once, and one hidden test behind both times. The worth lies in seeing, steering and checking the work. Measured numbers are in [How it works](docs/HOW-IT-WORKS.md#what-was-measured).
- On a website the office controls what an employee does and where a page leads. It cannot stop a page's own scripts from sending data to public sites, as in every browser. Passwords, codes and card numbers are never typed by an employee.
- The Chrome extension is loaded by hand from a folder; it is not in the Chrome Web Store.
- Windows of other programs are used only as far as it works silently, without your mouse and keyboard; for the rest the employee guides you. Browsers and terminals are only looked at, password managers and the office itself not at all.
- Approval rules read commands; they cannot see what a program does by itself. The tool's own sandbox is the second wall. Use it for projects you have under version control.

## Run it from the source

Needs Node.js 22.12 or newer.

```powershell
npm install
npm run dev
```

| Command | |
|---|---|
| `npm run build`, then `npm start` | the built app |
| `npm run typecheck`, `npm test` | types and tests |
| `npm run e2e` | the whole app with a scripted team, both languages |
| `npm run dist` | the installer, into `release/` |
| `npm run assets` | models and baked light again, needs Blender (about seven minutes on an RTX 4060) |

More checks and the switches for development are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## How it was made

One person decided what to build and judged every result. The planning, the code and the reviews were done with AI agents in two roles: one wrote the prompts and reviewed, the other implemented one prompt at a time.

## Licence

The source code, the models and the pictures are under the [MIT licence](LICENSE). See also [Contributing](CONTRIBUTING.md), [Security](SECURITY.md), and [Code signing policy and privacy](docs/CODE-SIGNING.md).

Fonts, packages and textures with their licences are listed in [docs/ASSETS.md](docs/ASSETS.md) and in "About" in the app. Bot Office is not connected to OpenAI, Anthropic or Google; their names belong to them.
