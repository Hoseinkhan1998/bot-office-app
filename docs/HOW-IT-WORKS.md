# How it works

A tour through Bot Office for people who want to know how it is built. The decisions with their reasons are in [ARCHITECTURE.md](ARCHITECTURE.md), measured facts and traps of the three tools in [ENGINE.md](ENGINE.md).

## The shape

```mermaid
flowchart TB
  subgraph window["Window (sandboxed, no Node)"]
    chat[Chat, reports, workflow]
    scene[3D office]
  end
  subgraph main["Main process"]
    gate["Typed bridge: every call checked against a schema"]
    subgraph engine["Engine (knows no Electron)"]
      tasks[Tasks, lines, approvals, recovery]
      log[(Event log, SQLite)]
      tools["Office tools: local MCP server, one token per agent"]
      watch["Watch: what really changed, what really ran"]
    end
    browser[Browser and pages of employees]
    door["Door for Chrome: 127.0.0.1, both sides prove who they are"]
    updates["Updates: own signature"]
  end
  codex["codex app-server"]
  agy["agy acp"]
  claude["claude, stream-json"]
  chat & scene <--> gate <--> engine
  tasks --> log --> gate
  tasks <--> codex & agy & claude
  codex & agy & claude -- "assign, report, ask" --> tools --> tasks
  watch --> tasks
  tools --> browser
  tools --> door <--> chrome["Our extension in the user's Chrome"]
```

One rule holds it together: **the engine decides, everything else shows.** Chat, reports and the 3D office are three views of the same event log. A slow or closed window never delays work.

## One request, from message to answer

```mermaid
sequenceDiagram
  actor You
  participant PM as Manager
  participant O as Office (engine)
  participant D as Developer
  participant R as Reviewer
  You->>PM: "Let customers sort the list by price"
  PM->>O: assign_task(brief, criteria)
  O->>O: Is there a line from the manager to this person?
  O->>D: the task
  D->>O: may I run "npm test"?
  O->>You: asks, unless the level allows it
  D->>O: submit_report
  O->>O: compares the report with what really happened
  O->>R: passes on along the drawn line
  R->>O: verdict: fail, with reasons
  O->>D: returned (counts against the limit)
  D->>O: submit_report
  R->>O: verdict: pass
  O->>PM: the whole chain came to rest
  PM->>You: one answer, with proof
```

The manager can also do the work itself, by the same rules and in a copy of its own when a colleague is writing. It is the usual way and not the only one: the user can also write straight to one employee, without a line and without a review, and the manager hears of it afterwards. Several conversations in several projects run at the same time, and the same employee can work in more than one.

**Every project is an office of its own.** Its manager, people, lines, notes, website answers and tabs belong to it alone. A person is stored by project *and* id, so nobody can be asked for without saying where, and the type checker refuses code that forgets it. Two tests guard the wall. In one, a project is full of marked words, everything the office can do happens in the other, and none of the words may turn up in anything an agent is told. In the other, thousands of random calls in one project must leave its neighbour the same to the byte. What one sees of it is a building: each project is a floor, and changing it rides the office up or down. The ride is a still picture of the old floor moving out while the living scene moves in, so nothing is built twice and nothing waits for it.

When the user asks for people, the manager reads what can be hired here now (tools that are signed in, their models, free desks) and hands in a proposal, which the engine checks like something from a stranger. It can do no more than that: people and lines come only from the user's yes on that very card, all in one step or not at all, and after everything was checked again.

Agents never wait inside an open turn for somebody else. They end their turn, and the office wakes them with a message. That keeps usage down and makes every step survive a restart.

## Three tools, one interface

The office starts the official, unmodified programs, and the user signs in to them. It never reads, stores or passes on a login.

| | Codex | Antigravity | Claude Code |
|---|---|---|---|
| Connection | JSON-RPC over stdio | Agent Client Protocol | stream-json over stdio |
| Asks before it acts through | approval requests | `session/request_permission` | `can_use_tool` |

**Any version, anywhere.** The first users had other versions in other places than we did, so nothing is taken for granted:

1. *Find.* Every usual way to install is looked through (npm, pnpm, nvm, fnm, Volta, Scoop, bun, WinGet, the maker's installer, desktop apps, extensions of VS Code), then once all built-in drives. A program found on a drive is started only after Windows confirms the maker's signature.
2. *Ask, don't guess.* The program itself says what it can do, and the command line is made from that. Comfort may be missing, such as the limits; protection may not: a version that cannot ask before each step or cannot leave out personal servers is not used.
3. *A copy of the office's own.* When that happens, or nothing is installed, one click loads the maker's current program from the maker's server. SHA-512 and signature are compared before it is put in its place, in the app's data folder. The user's installation is never changed.

`npm run versions-check` puts a version in front of a stand-in model with traps in its settings (a personal server, a hook, a skill, "allow everything") and sees whether anything gets through. Seen working: Claude Code 2.1.41 to 2.1.358, Codex 0.118 to 0.180, Antigravity CLI 1.5.27 and 1.6.4.

One-shot calls such as `codex exec` would have been simpler, but they cannot ask for permission. A fourth, scripted adapter drives the tests and the sample day.

What it took in practice was mostly unglamorous: personal plugins that leak into every agent, a sandbox that does not start, a tool that reports success after its command was refused, text broken by a wrong code page. The 34 traps found are written down in [ENGINE.md](ENGINE.md).

## Watching the work

While somebody works, the conversation shows their list of steps and below it, in order, what they think, say and do. Three rules keep it honest:

- **Only the agent ticks.** It gets one small tool, `set_steps`, and sends the whole list each time. The office never ticks by itself: work that was stopped or left something out keeps its open steps.
- **Thoughts are shown as they come.** They are the summaries the tool sends, neither translated nor shortened. Claude Code sends them when asked with an option that is missing in its help, so the office finds out by giving a wrong value and reading the complaint; versions before that option (seen: 2.1.89) work as before, without thoughts. Antigravity sends them by itself. Codex has the messages for it, but sent only empty ones in our tries; then only "thinks" and the time are shown.
- **What is a remark and what is the answer** no tool says in time. Words are a remark once work follows them, and the answer when nothing does.

All of it stays on this computer beside the conversation, with passwords and keys taken out, and no other agent and no later session gets it.

## Forks and branches

**A fork** is a new conversation with everything that was finished up to one answer. Nothing later reaches it, and nothing that was still under way: running work, open questions and waiting messages stay with the source. Forking starts nobody. When a person is first spoken to in the fork, their tool is asked to fork its own session up to the same point:

| | Whole session | Up to a point |
|---|---|---|
| Claude Code | `--fork-session` | `--resume-session-at`, where the version has it |
| Codex | `thread/fork` | `lastTurnId`, where the version's own schema names it |
| Antigravity | `session/fork` | no |

A session that knows more than the fork shows is never handed over. Where the tool cannot end at the right point, the conversation goes along in words from the office's own log, up to 60,000 letters. Only the talk is forked: both chats work in the same folder.

**The branch** is read from the repository's `HEAD` file, so nothing is started to show it. Switching is locked while the message box holds something, while anybody works or waits in that repository, and while a separate copy is not joined yet. Plain `git switch` replaces ignored files such as `.env` without a word; the office always switches with `--no-overwrite-ignore` and never forces, stashes or fetches anything. Hooks are off. If the repository's own settings name a program that a switch would start, the office does not switch, because an agent could have written them; Git LFS from your own settings works. Afterwards everybody with an open talk there is told that the files may be different, and no report counts the files of a switch as somebody's work.

## Names and deleting

**A name** costs no run of its own. While a chat has none, one short request goes along with the message, and whoever answers puts the name in a marked line before the first words. The engine takes that line out of the stream before anything is shown or kept, cleans it and uses it once. A name the user typed is never replaced.

**Deleting** removes the messages, tasks, attached files and sessions of a chat from the data folder, all of it or nothing, also when the app is closed in the middle. The log is append-only for everything else. A fork keeps what it shows and the memory of its people: of the deleted source only the order of its turns and the ids of its sessions stay, not one word, and they go with the last fork. What Codex, Claude Code and Antigravity keep about a session themselves is theirs and is not touched.

## Evidence instead of trust

Language models report things that did not happen, usually without bad intent. So a report has two halves: what the agent says, and what the office saw.

- **Files**: every file is compared before and after each round.
- **Commands**: a check that is claimed in the report must be among the commands that really ran, with its exit code. Otherwise it is marked as not proven.
- **Letters**: Persian text written through a wrong code page is recognised by computing every form in which it could have been broken. The work goes back by itself.
- **Pages**: employees who build a page can open it, click and take pictures. The report keeps the last picture and one from before the change, and says when a picture is older than the last change.

## What a message can carry

One plus holds it all: any file (the office copies it and agents only read the copy), another folder, a file of the project with `@`, a skill with `/`, and "plan first". A plan is not a request to the model: until the user says so, the engine refuses every change and every hand-out.

**Skills.** Claude Code, Codex and their plugins keep written guides on the computer. The office finds them (263 on the development laptop, in about an eighth of a second), reads them and gives them to any of the three tools, whoever they were written for. It runs nothing that comes with them.

**Drawing on a page.** The page stands still, the user draws frames, ovals, arrows or lines and writes a word beside them. The picture goes to the agent together with the element that lies under every mark, so a model without good eyes finds the place too.

## Websites

An employee can open a site, read it, click and type. All three tools get the same four orders for it (`web_open`, `web_look`, `web_read`, `web_act`), and the engine decides about each one. This is how it goes at every level below "full access":

- **Each site is asked once**: only look, use it, or no. "Always" is kept until you take it back, and taking it back counts at once, also for work under way.
- **Each serious step is asked alone**: sending a form, buying, publishing, deleting, accepting terms, signing in or out. The card says what the button is called, which values go out and to which site. A yes is good for one press of that button as it was; if the page changes it meanwhile, nothing is pressed.
- **Some things are never done for you**: passwords, codes, card numbers, files, puzzles for people. The employee asks you to come to the page, and sees no picture and no word of it while you have it.
- **You see it and can take it.** A mouse of its own, with the name and the colour of the employee, travels to everything it presses, types into or scrolls; yours stays free. It is only a picture, which the page can neither read nor use; what is pressed is checked again at the last moment. The tab wears the face of its employee, never comes to the front by itself, and has Pause, Take over and Stop. A click of yours in the page is enough to take it.
- **The page is a stranger.** What it says is content. Its scripts cannot lead the tab to a site you did not allow, open windows, reach the home network or answer a card. After an employee has read a website, commands that reach the internet or leave the project need your yes.

**With full access** none of this is asked: sites, forms, deleting, publishing and signing in with what the browser already knows just happen, also on running projects of this computer and devices of your network. Only a step that orders or pays still asks. Passwords, codes and card numbers stay yours, the tab still shows what is done, and the files of the office itself stay closed to everybody.

**In your own Chrome.** The normal place is the browser of the office. With a small extension the same hands work in your Chrome, where you are signed in; the card then lets you choose, and "only look" is what it suggests there. The extension has no rules of its own to trust: it passes every request of its tabs to the office, and refuses by itself whatever is outside its tabs or not guarded completely. App and extension find each other through a WebSocket on 127.0.0.1 which answers nobody else. The first time both show the same six digits, made from a key exchange, and you compare them; after that both prove on every connection that they know the secret, without saying it.

**Windows of this computer.** Somebody with full access can get one more switch: to see and use the windows of other programs. Behind it stands [agent-desktop](https://github.com/vercel-labs/agent-desktop) (Apache-2.0), pinned, shipped with the app and checked by its hash before the first start. Only its silent ways are used, through the accessibility of Windows: no mouse, no keys, no clipboard, no change of focus, also in a window behind others. What does not work in this way is left to you, and the employee says where to press. The engine decides by the program file, never by a title: the office itself and password managers are closed, browsers, terminals, other agents, code editors and security windows are only looked at. Before each step it looks again whether it is still the same window, process and element; steps that pay or order ask you, and passwords are neither read nor typed. With the picture of a whole screen everything on it goes to the company of the tool, except what is closed.

Chrome says that the extension can "read and change all your data on all websites". That is true for every extension that can work on any site, so the app says it before you add it, together with what ours does and does not do. It is checked with a hostile site of our own that tries about thirty ways out.

## Several people at once

People on lines marked "at the same time" get a copy of the project each, including work that is not committed. The copies are small repositories beside the project; the user's own `.git` is only read. When a chain ends well, its changes are joined outside the folder and written all or nothing. A clash goes back to the last writer with both sides, and is checked again.

## Safety

The wall has several layers, and none of them is perfect alone:

1. The official tool with its own sandbox, never started with a switch that skips its checks.
2. The office decides on every request: four levels per person, an approver, and a list of things that always need the user (installing, publishing, pushing, paying, deleting many files, changing the system, and touching Git's own files). "Full access" is the exception, given by you for one person after a page that says what it means: no question at all except about money, and nothing but the project's files can be taken back.
3. A strict allow-list for commands that only look. What it does not understand, it asks about. The list had a hole from 1.2.0 to 1.4.0: a certain way to write the command that reads a file could start another program without a question. It was found in a review and closed in 1.5.0.
4. Every agent runs in a Windows job object. If the app is killed, no agent goes on.
5. The window is sandboxed and treated as untrusted. Pages from the web live in views of their own and reach nothing of the office; what they say is passed on as content, never as an instruction.

An example of what a review of the finished code found: edits inside a project needed no question, and `.git` is inside a project. Git runs programs that its settings name, so an agent could have written a setting there and the office's own next Git command would have started it. The proof was a small test with a throwaway repository. Now such an edit always goes to the user, however the path is written (other case, short name, a link that leads there), the office starts no Git inside a copy an agent can write to, and a report says when Git's own files changed. In the same review, pages of employees lost their way into the home network: a name is judged by the address it really has.

**What it cannot do:** the rules read commands, not intentions. An allowed `npm test` runs whatever the project's tests contain. An agent may look things up on the web, and an address can carry data out. On a website the scripts of the page itself can still send data to other public sites. Use it on projects under version control, and do not give "full access" to an agent that reads texts from strangers.

## Updates

The installer has no certificate yet, so the app cannot ask Windows whether a new version is ours. It decides that itself:

- Every release carries `update.json`: version, file, size, SHA-512 and what is new, signed with an Ed25519 key that is never on GitHub. The app knows only the public half. Whoever could change a release still could not make the app install something.
- The file is measured again right before it starts. Older versions are refused, and so is a `latest.yml` that says anything else than what was signed.
- `electron-updater` only does the loading, and only the blocks that changed. Everything it asks goes through one session that reaches our releases and nothing else, without the id the library would send.
- The app restarts only when nobody works, no question is open and no project runs, or when the user closes it. The new version opens the same conversation with the half written message in it.

A release is built by GitHub Actions as a pre-release, tried by hand, signed on another computer than the one that built it, and only then offered.

## The office

- **Models** are written as Python scripts for Blender: room, furniture and robots can be built again with one command.
- **Light** is baked with Cycles into lightmaps, once for the day and once for the lamps alone. The office mixes the two by the real position of the sun for the user's time zone. Robots, chairs and screens are lit live and fit in, because the environment light is captured from the office itself.
- **Life** is planned, not random: a robot reserves its way, seat and place at the coffee machine before it gets up. Work always comes before coffee.
- **Movement** is checked with bodies. A test poses the real skeleton, takes solid shapes from it and looks for anything that passes through a chair, a sofa or another robot, in every transition and over many simulated hours.
- **Work flies.** Tasks and reports cross the room as a small card along a line of light, so you see who gives what to whom without anybody having to walk.
- **In the background** the office draws nothing when it is covered or minimised.

## How it is tested

| Check | What it looks at |
|---|---|
| Unit tests | engine, routes, rules, joining with a real Git, damage to letters, movement |
| `npm run e2e` | the whole app with a scripted team, in both languages |
| Browser, eyes, crash, input, size checks | the real window: refusals of pages, a killed app, exact mouse control, small and scaled screens |
| Websites, Chrome | an ordinary and a hostile site of our own, in the office's browser and through the real extension in a separate Chromium |
| Bodies | collisions in every movement |
| Installed app | the finished program from the installer's folder |
| Real runs | real teams on throwaway projects, looked at by hand after every step |

## What was measured

The same request went once to a team (manager and developer on Codex, reviewer on Antigravity) and once to a single Codex agent, all with the same small models at low effort. Hidden tests, written before and never shown to anybody, judged the result.

| Task | | Time | Hidden tests | Tokens read and written |
|---|---|---|---|---|
| Small: three functions | Team | 123 s | 27 of 28 | 222k and the manager |
| | One agent | **89 s** | **28 of 28** | 285k |
| Larger: five modules from a page of rules | Team | **205 s** | 86 of 87 | 443k and the manager |
| | One agent | 332 s | **87 of 87** | 1,120k, nearly all of it cached |

One run each, so this shows a direction and proves nothing. What can be said honestly: a team was not better in either case, and both times the reviewer passed a loosely written amount ("1,2,3" and "1234,567") that a hidden test caught. With the larger task it was quicker, probably because each agent carries a shorter conversation. A stricter instruction for the reviewer was tried afterwards with a planted fault: it was found in 0 of 2 runs before and in 1 of 3 with the new words, which is no proof of a gain. The reason to use the office is that you can see, steer and check the work, not a promise of better code.

Speed of the office on the development laptop (Ryzen 7 7435HS, RTX 4060 Laptop, 1920 x 1080): 84 to 134 frames per second without a limit. Covered or minimised it draws nothing.

