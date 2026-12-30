# Engine

How real agents work in the office. Part 1 is what was measured on this machine on 2026-12-24. Part 2 is the design.

## 1. Measured facts

A real team ran end to end four times from one casual Persian request: PM on Codex (61 s and, with a Claude developer, 51 s), on Antigravity (74 s) and on Claude (67 s). Each time a developer wrote the code and tests, an Antigravity reviewer checked them independently, an employee without a route got no work, and the PM gave a final Persian report. Developers were Codex and Claude.

| | Codex 0.180.0 | Antigravity 1.6.3 | Claude Code 2.1.311 |
|---|---|---|---|
| Use | `codex app-server`, JSON-RPC lines on stdio | `agy acp`, Agent Client Protocol on stdio | `claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages --permission-prompt-tool stdio` |
| Signed in | yes | yes | yes, since 2026-12-24 (Pro plan) |
| Models and efforts | `model/list` with `supportedReasoningEfforts` | `session/new` returns `configOptions` `model` and `thought_level` | control request `initialize` returns `models[]` with `supportedEffortLevels`, even when signed out |
| Set them | `thread/start.model`, `turn/start.effort` | `session/set_config_option` | `--model`, `--effort` |
| Asks us before acting | yes: `item/commandExecution/requestApproval`, `item/fileChange/requestApproval` | yes: `session/request_permission` | control request `can_use_tool`; answer `{behavior: "allow", updatedInput}` or `{behavior: "deny", message}` |
| Refusal respected | yes | yes | yes |
| Stop | `turn/interrupt` gives `interrupted` | `session/cancel` gives `cancelled` | control request `interrupt` gives `result` `error_during_execution` with `is_error: true`; this is a stop, not a failure |
| Remembers after a restart | `thread/resume` | `session/load` | `--resume <session id>`, works |
| Our own tools over local HTTP MCP | `config.mcp_servers` in `thread/start`, with `http_headers` | `mcpServers` in `session/new`, with `headers` | `--mcp-config` with `type: "http"` and `headers`, works |
| Usage | `thread/tokenUsage/updated`, `account/rateLimits/updated` | `_meta.antigravity.turnUsage`, `agy usage` | `result.usage` |

One-shot `codex exec` and `agy -p` are **not** enough: they cannot ask for approval.

### Traps found

1. **Success that is not success.** `agy -p` reported `SUCCESS` after its command was refused and nothing was done. Signed-out Claude ended with `result success` too; check `is_error` and the message. Never derive "done" from an exit code or status alone.
2. **Codex sandbox.** The user's config says `windows.sandbox = "elevated"`, and that sandbox fails to start here (also in `codex doctor`), so every command failed. `-c windows.sandbox=unelevated` works. Detect the failure, say so, and never fall back to no sandbox.
3. **Inherited personal tools.** Codex employees inherit the user's connected apps: 131 tools. `-c plugins={}` and `-c mcp_servers={}` have **no effect**. `--disable apps --disable plugins --disable browser_use --disable computer_use --disable browser_use_external` removes them, but `node_repl` stays and can run code around our approvals. Disable each remaining server by name and verify with `mcpServerStatus/list`: only `office` may be left, otherwise refuse to start the agent. Do the equivalent for the other two (Claude: `--setting-sources ""`, `--strict-mcp-config`; Antigravity: an own `--gemini-dir`, see trap 15).
4. **Antigravity and Temp.** In an ordinary folder it asks before every write, inside or outside the project. Under the system Temp folder it wrote outside the project **without asking**. Refuse projects under Temp, and check changed paths after each turn.
5. **The environment leaks.** Remove every `CLAUDE*` and `ANTHROPIC*` variable from child processes, or a child may use someone else's session.
6. **Paths.** `agy` is not on PATH for processes started before its install; it is under `%LOCALAPPDATA%\Microsoft\WinGet\Packages\Google.AntigravityCLI_*\agy.exe`. `codex` and `claude` on PATH are npm shims; start the real `.exe` without a shell.
7. **Models ignore rules.** One reviewer sent a report without `status`; one developer ended without reporting. Validate every tool call on our side, return a clear error, and remind once.
8. **Order.** The Codex PM assigned the review at the same time as the coding and asked the reviewer to wait. Tasks need a real "after" field.
9. **Codex asks for approval to call our own tools** (`mcpServer/elicitation/request`); Antigravity too (`call_mcp_tool`). Allow these for the `office` server only.
10. **Cost.** Each model step carries about 16 to 27 thousand input tokens before any work, mostly cached. Do not start agents that have nothing to do.

11. **Claude's extra tools.** By default it also gets tools to schedule jobs, start remote agents and message the user's other Claude sessions (`CronCreate`, `RemoteTrigger`, `SendMessage`, `ListAgents` and more). Pass an explicit `--tools` list: `Read,Edit,Write,Glob,Grep,Bash` for a developer, `""` for the PM, plus web search when the role needs it. Then `init.tools` shows only those and `mcp__office__*`. With `--setting-sources ""` the user's own `CLAUDE.md` was not passed on; the first message `init` is the place to verify all this.
12. **Double reports are normal.** Claude sent the same `submit_report` twice in one turn. Keep the last valid one, do not fail.
13. **Usage counts differ.** Claude reports per turn, Codex a running total per thread, Antigravity's `usage` in the prompt result is per turn (a second turn in one process was smaller than the first). Convert before adding up.
14. **Claude Pro has the smallest allowance of the three here.** Warn before several Claude agents run at once.

Found while building the engine:

15. **Antigravity isolation.** `--include-default-customizations=false` has no effect. An own `--gemini-dir` folder removes every personal skill, plugin and server; sign-in still works and start tokens fall from 28.6k to 12.6k. Its built-in sub-agents stay, and their commands ask for approval too. It reports every failed command as exit code 1.
16. **Codex servers come back.** A nested `mcp_servers: {...}` in `thread/start.config` switches the user's disabled servers on again. Use the dotted key `mcp_servers.office`. Disabling a server or feature that does not exist crashes the start, so list first and disable only what is there.
17. **Codex personal instructions.** `~/.codex/AGENTS.md` is still loaded. Only another `CODEX_HOME` would prevent it, and that would lose the sign-in. Our instructions say that office rules come first.
18. **Claude servers.** `mcpServers` in `initialize` is ignored; `--mcp-config` works. The token is passed as `${BOT_OFFICE_TOKEN}` from the child's environment, so it is not in the process list. The effort really used comes from the control request `get_settings` (`applied.effort`), not from `init`.
19. **A review inside the task cannot work.** A PM once made "reviewed by Omid" a criterion of the developer's own task, which then could never be finished. It also once assigned a new task for a fix it had already returned. The PM instructions now rule out both.
20. **Hard kill.** When our own process is killed in the middle of a command, Codex and Antigravity end with everything they started, but Claude's running command went on. So every tool is put into a Windows job (`src/engine/process.ts`) that ends all of it when the app is gone, however it ended.
21. **The Codex sandbox stops test runners.** Measured with `codex sandbox` in `unelevated` mode: a program inside it cannot start another program with piped output (`spawn EPERM`); with inherited or no output it can. So `node --test` fails, and tools that start helpers the same way (vitest, vite, esbuild) must be expected to fail too. Plain `node test.mjs` works, which is why the first runs did not show it. Codex then asks to run the command again without its sandbox; with that allowed, the same `npm test` passed 6 of 6.
22. **Persian in the Codex console.** PowerShell output came back as `?????` although the file was correct UTF-8. An employee believed the console, reported "blocked" and cost two returns.
23. **An approver judged by its own limits.** A colleague with full access refused `npm test` because its own approval session is read-only. The approver must be told what the asker may do.
24. **A blocked task pulled others down.** When T2 was blocked, the review waiting for it was closed as blocked too. The PM returned T2 and had to create the review again, twice.
25. **No network.** Codex and Claude retry silently for over two minutes, and Antigravity writes its error as a normal answer. The adapters report "offline" and the engine ends the turn after 45 s without a connection (measured: about 67, 52 and 2 s until the message).

Found while preparing several writers, in a throwaway project with Git 2.49:

26. **Removing a worktree can empty the user's folder.** With a junction `node_modules` in the worktree that led to the project's own one, `git worktree remove --force` followed it and deleted everything in the project's `node_modules`, with exit code 0. Take every link out first, as a link, and check that none is left before anything is removed.
27. **A snapshot does not need the user's index.** `git add -A`, `write-tree` and `commit-tree` with an own `GIT_INDEX_FILE` give a commit of the folder as it is now, also in a project without any commit. Status, staged parts, HEAD, branches and stash stayed the same. A worktree from that commit has the uncommitted work too, but nothing that Git ignores (`node_modules`, `.env`).
28. **Joining without a merge in the user's folder.** `git merge-tree --write-tree --merge-base=<snapshot> <folder now> <work>` joins outside the folder and ends with 1 on a clash, leaving every file alone. Writing only the changed files with `checkout-index` from an own index kept CRLF, the user's staged part and a line the user typed in the meantime.

Found while building several writers:

29. **A folder with two names.** When Bot Office is started from inside a packaged app, such as the Claude desktop app, Windows redirects `%APPDATA%`, and the Codex sandbox refuses to start in the redirected folder. The data folder is resolved to its real path first.
30. **The launched process is not the app.** Under Playwright, `app.process().pid` is only a starter. Killing it leaves the app running, so a crash test proves nothing, and the next start ends at once because one copy is still open. Ask the app itself: `app.evaluate(() => process.pid)`.

Measured for the pages of employees:

31. **Pictures from our own tools arrive.** An office tool answered after 8 s with a text and an `image` part (JPEG, 900x500). Codex (gpt-6-luna), Antigravity (gemini-4-hydrogen) and Claude (haiku) each read the word, the number, the colours and the shape in it correctly, one run each.
32. **Codex can print a picture as text.** When its script prints the whole answer of a tool, the picture costs about 20,000 tokens and is not seen. It must be told to use `image(r.content[1])`.
33. **Codex destroys Persian text in files on Windows.** It reads with `Get-Content` in Windows PowerShell 5.1, which takes UTF-8 for the ANSI code page ("منو" becomes "U.U+U^"); with `-Encoding utf8` the console, code page 437 here, still turns it into "???". When the model then writes the whole file with a script, the broken letters are saved. Measured with gpt-6-luna, effort low, on a file with two Persian words: with the first instruction, 6 of 9 runs damaged the file; with `-Encoding utf8` as the only hint 2 of 3; with "show files with `rg -n "" path`, change them only with apply_patch" 0 of 3; with `[Console]::OutputEncoding` set to UTF-8 as well, `-Encoding utf8` and only apply_patch 0 of 3. A patch that contains broken letters fails by itself, because it does not match the file. Later runs through the engine: 0 of 13 damaged with a better instruction, but also 0 of 6 with the old one, so the damage comes and goes and the wording is not proven to be the cure; that is why the engine compares the text itself. `rg -n "" path` shows nothing in Windows PowerShell 5.1, because the empty argument is dropped: `rg -n '^' path` and `cmd /c type path` are right. A UTF-8 code page at the start of Codex does not reach its shells, and `[Console]::OutputEncoding` is refused in its sandbox.
34. **Playwright keeps hidden windows awake.** It starts Electron with switches that let a hidden window go on drawing. Without them `Page.captureScreenshot` on a hidden window may never answer, so employees could not see pages in the finished app while every check was green. Task pages are therefore drawn offscreen (`offscreen: true`), and `scripts/plain-eyes.mjs` starts the app without those switches. Anything about hidden, covered or background windows must be checked that way.

Found on a laptop where Codex never started in one project:

35. **Codex is slow once in a folder with many files, and that is no fault.** Before its first command in a folder it gives its sandbox the right to write there, and Windows writes that right to every file below. Measured with codex-cli 0.180.0, `unelevated`, without a model: an empty folder 0.13 s, 20,000 files 2.0 s, 261,000 files 36.1 s, and 0.11 s every time after that. Ending the program in the middle throws nearly all of it away: after our old limit of 30 s the next start needed 29.3 s again, so a slower disk never got there. Now the first command may take 15 minutes, the chat says so after 2 s, it counts neither as silence nor as time of the task, Stop ends it at once, and people in the same folder wait for one preparation instead of doing two (`src/engine/adapters/prepare.ts`). Through our adapter 261,000 files opened in 16.8 s the first time and 1.8 s the second (`src/cli/codex-first.ts`). A folder that is only linked in with a junction, as `node_modules` is for a separate copy, is not walked through: 0.14 s beside 20,000 files. `read-only` sessions need nothing of this (0.07 s). The user's folder for temporary files is a writable place too and is paid for in the same way, so Codex gets `TEMP` and `TMP` in a small folder of ours inside it, `bot-office-codex`; what is older than three days there goes at the next start of the office.

Claude is driven through its protocol directly, not through the Agent SDK: the engine needs the same control over process tree and environment for all three tools, it runs the user's own unmodified executable, and it saves several dependencies.

## 2. Design

### Parts

    renderer  <- typed preload ->  main  ->  engine (no Electron imports)  ->  adapters
                                               |
                                    SQLite (node:sqlite works in Electron 45)
                                               |
                             office tools: local MCP server on 127.0.0.1

Every adapter offers the same interface: `probe` (installed, version, signed in), `models`, `open` or `resume` a conversation, `send`, `stop`, `close`, and one stream of events: text, thinking, activity, tool started and finished, file changed, approval wanted, usage, limit reached, ended with a reason. Nothing above the adapter knows a provider's name for anything.

A fourth, scripted **fake adapter** drives tests and screenshots. Anything it shows is labelled simulated.

### Office tools

Each running agent gets its own random token, so the server knows who is calling. Agents never state who they are.

Field names are the ones in `src/engine/tools.ts`. An error names all missing and unknown fields at once: a model that gets one problem at a time needs four calls for one task.

| Tool | Who | Does |
|---|---|---|
| `team_list` | PM, and employees with outgoing routes | people the caller may hand work to, with role and state |
| `assign_task` | same | `to`, `title`, `brief`, `acceptance_criteria[]`, `after[]` (task ids), `kind`, `why` (needed when the PM could choose between several people), `for_next` (what the people further along the lines should know). Returns a task id at once; the caller then ends its turn |
| `submit_report` | whoever has a task | `status` done, failed or blocked; `verdict` pass or fail (a finished review must have one); `summary`; `changes[]`; `checks[]` (command and result); `problems[]`; `next` |
| `review_result` | the assigner | accept, or return with a `reason` |
| `read_report` | PM | any earlier report in full |
| `ask_ceo` | PM | a question with options; shown in chat |
| `find_skill`, `read_skill` | whoever the user allowed skills | search by a few words, then the text or one file of the skill's folder |

`assign_task` also takes `pictures[]` and `skills[]`: only ids of what the CEO really showed or chose in this conversation.

### Life of a task

`waiting -> running -> reported -> accepted`, or `returned -> running` again, or `failed`, `blocked`, `stopped`. After the retry limit (default 3) it goes to the CEO. A task that waits for a blocked or failed one keeps waiting while its assigner can still return that one; it is closed only when the assigner gives up on it. Reports arrive to the assigner as a new message, so nobody waits inside an open turn. Every change is one row in an append-only event log; chat, reports and the 3D office are all drawn from it. After a crash or restart, running tasks become `interrupted` and the user may continue them; nothing restarts by itself.

When the CEO stops a task or closes the app, tasks that only wait for it go on waiting. The PM hears of a stop or a continue with its next message, which costs no model step of its own, and may not hand out stopped work again. "Continue" also revives what was closed only because it waited for this task.

### Lines

The drawing is a list of lines between people (`src/shared/flow.ts`). The engine enforces it; the screen only edits it.

- `assign`: may give work to; the report comes back to the giver. `pass`: finished work goes on by itself, without asking a model, `always`, on `success` or on `failure`. A review with the verdict "fail" is a failure of the work; a tool that broke down is not, and sends nobody back to work.
- All tasks that grow out of one form a chain. The giver hears once, when the chain has come to rest, and accepts it as a whole. A task that waits for the first one waits for the end of the chain.
- `retry` limits how often a line may send work to someone who already had it. A circle without any limit gets the general one. After that the CEO decides, and "continue" starts the counting again.
- `approval` holds the hand-over until the CEO agrees. No model runs meanwhile, there is no time limit, and it survives a restart.
- Work under way keeps the lines it started with. The PM always sees the drawing of now.
- The event `handover` is written when work really passes from one person to the next. The walk with the folder is drawn from it and never delays work.

One task that may write runs at a time per project; reading tasks may run beside each other. At most 3 agents run at once by default. People on lines marked "at the same time" work in separate copies, see below.

### Separate copies

A chain that starts along a line marked `together` gets its own copy of the project (`src/engine/places.ts`), and everyone in the chain works there, one writer at a time. Everything else works in the project folder. A writer in the folder and a chain in a copy that has not begun yet do not run beside each other.

- Not a worktree of the user's repository. Each project has a bare store of ours in `<data>/places/<project>/store`; each copy is a small repository that reads from it. The user's `.git` is only read, never written.
- A copy starts from the folder as it is now, with uncommitted work. Ignored files, links and nested repositories are not in it, and the agent is told which. Installed packages are found through one `node_modules` link one level above the copies, never inside one; with workspaces they are not shared.
- When the chain has ended well, its work is joined outside the folder and then written: all files or none, each checked right before writing. A crash in the middle is finished or taken back at the next start. The state before each join is kept for 14 days in the store.
- A clash changes nothing in the folder. The last writer gets both sides in the copy, must take out the marks, and the chain is checked again. After the retry limit the CEO decides.
- Stopped or failed work stays in its copy until it goes on or the CEO throws it away.
- Needs Git 2.40. Without a repository, with submodules, LFS or an older Git, people take turns and the workflow view says why.

### What the team remembers

Two lists of short sentences (`src/engine/memory.ts`), at most 40 notes of 300 characters each: one per project, which everyone in that project gets, and one about how the CEO likes things, which only the PM gets and puts into briefs.

- Only the PM (`save_note`, `remove_note`) and the CEO write notes. `learned` in an employee's report is a proposal. The chat shows every change with "undo".
- Notes are given as information, never as orders, and change no permission, line or approval. Texts that look like a password, key or token are refused (best effort).
- Deleting really removes the text from our data file; the log keeps only that something happened, and "undo" is gone after a restart. The same words in old messages, briefs and reports stay, and a PM who opens an old report can still follow them.
- The step to 1.8 leaves one copy of the data as it was, `office-before-1.8.sqlite`, beside `office.sqlite` in the data folder. It still holds notes deleted after the step, and the window says so when such a note is deleted. The first start 30 days after a successful step deletes that one file.
- A new conversation also gets the last 10 accepted tasks of the project as titles. An open conversation gets the lists again when they changed.

### Returns that cannot help

When something was refused in a task, `review_result` returns it only with `other_way`: how to reach the goal without it. A second such return is refused if the first changed no file. Ends caused by the sandbox, a signed-out tool or a limit cannot be returned at all. Any later word of the CEO lifts this.

### Checked by us, not claimed by the agent

Beside what the agent says, the report shows what the engine saw: files really changed, commands really run with exit codes, time, tokens. If the report claims a check that never ran, it is marked. The comparison ignores shell wrappers and quoting and accepts a claimed command that is a whole-word part of what ran.

### Destroyed letters

After every round, before the work goes on or a copy is joined, the engine compares each changed text file with its state before (`src/engine/letters.ts`). For the words outside ASCII that were lost it computes every form a wrong reading gives (UTF-8 taken for a code page of Windows or of the console, question marks) and looks for it in the new lines, so a translation, a deletion or a file that was broken before raises nothing. A file that was valid UTF-8 and is not any more counts too. The work goes back once by itself with file, line, right and broken text; still broken, the task fails with the cause `damaged` and the CEO sees the places. Works for every tool and without Git.

Not noticed: new text that was broken from the start, files over 4 MB or beyond 30 MB in total, an added BOM.

The PM also hears whether something a report calls old was there before the round.

### Permissions

The engine decides every request. The CLI's own sandbox stays on as a second wall.

| Level | Edit files in the project | Run commands | Without the Codex sandbox, inside the project | Outside the project |
|---|---|---|---|---|
| Read only | refused | asks the approver; plain looking is free | asks the CEO | refused |
| Project, ask first (default) | allowed | asks the approver; plain looking is free | asks the CEO | refused |
| Project, trusted | allowed | allowed | asks the CEO | asks the approver |
| Full access | allowed | allowed | allowed | allowed |

- **Plain looking** (`src/engine/looking.ts`) is a strict allow-list: one command, or several with `;` between them, each of which only lists, shows or tests paths inside the project or a place the CEO opened, with the sandbox on. `rg -n '^' <path>` in exactly this form counts too: it is the one way in which Codex sees Persian letters on Windows. Anything not understood there asks as before.
- **What the CEO opened** for one conversation: an added folder may be read freely, and a change there asks. An attached file is a copy in the office's data folder, alone in a folder of its own, and may only be read; so may the folder of a chosen skill. A command that names only the project and such places asks, also at read level, instead of being refused as "outside". The window can name no folder the user did not pick in the system dialog.
- **A plan first**: whatever is more than looking is refused by the engine at every level, full access included, and the PM can hand out nothing. The next ordinary message ends it. It does not rest on the model's obedience.
- **Skills** (`src/engine/skills.ts`) are only read, never started: hooks, servers and agents of a plugin are left alone and the window says so. The rules of the office stand above a skill, and it gives no permission. Skills that come with a project are off until the user switches them on, and a changed text counts as a new one.
- **Taking work back** writes the text from before only into files that are byte for byte as the work left them. Binary, very large or meanwhile changed files are named and left alone, and nothing is touched while somebody works there.
- **Always the CEO** (`src/engine/human.ts`): deleting many files, publishing, pushing, paying, installing, changing the system, and hidden commands. This holds at every level, full access included, and no colleague may approve it. It is best effort: a deletion inside a script or through an edit tool is not recognised.
- **Git's own files** (`guarded` in `src/engine/paths.ts`): an edit in `.git`, or a command that writes there or gives Git a program to run, always goes to the CEO, however the path is written. An edit in `node_modules`, `.venv` or `__pycache__` goes to the CEO below full access, because the comparison of files does not look there. The office starts no Git inside a copy an agent can write to. A program that writes to `.git` from inside is not always caught beforehand; the report then names the changed files.
- **Pages of employees** are judged by the address a name really has: this computer, the network around it and names that lead nowhere are refused.
- One single search command (`rg`, `grep`, `findstr`, `Select-String`, `git grep`, `git log`) is not on the always-CEO list, whatever words its pattern has. Anything that could start or write something besides is judged as before.
- Codex with write access always runs with the approval policy `untrusted`, so the engine sees every command that Codex does not count as harmless.
- Full access answers the CLI's other requests with yes. It never uses a flag that skips permission checks.
- For Antigravity and Claude a command is not walled in by the operating system, so "allowed command" can reach outside the project. The form says so.
- "Without the sandbox" and "outside the project" are two different things and are shown as such. The first is the normal way to run tests on Codex (trap 21); a colleague may not approve it.
- The approver is the CEO or one named agent with a higher level. An approval covers one requester, exact command, folder and task, and expires with the task. Only the CEO may give a wider one: every command inside the project, with the sandbox on where there is one, until this task ends. No agent approves itself. The approver agent sees the exact request and answers through a tool. Everything is logged.
- Projects are folders the user picked. Drive roots, the home folder, Windows folders and Temp are refused.

### Robot states

| Event | Activity |
|---|---|
| text or thinking | thinking |
| file edit | coding, designing, data or writing, by `kind` of the task, then role |
| web or many reads | researching |
| a review task | reviewing |
| approval or question open | waiting |
| report accepted | done, then idle |
| failed, limit reached, signed out | error |
| nothing assigned | idle |

### Connecting accounts

A "Connections" window lists the three tools: installed or not, version, signed in or not, quota if known. "Connect" starts the tool's own official sign-in (`claude auth login`, `codex login`, `agy login`), which opens the browser, and watches until it is done. The app never sees a password or token.
