<div align="center">

# Bot Office

**You are the boss. Your AI agents have an office, and you can watch them work.**

[![Download for Windows](media/download.svg)](https://github.com/Hoseinkhan1998/bot-office-app/releases/latest/download/Bot-Office-Setup-1.1.0.exe)

[فارسی](README.fa.md) · [Film (61 s)](media/film.mp4) · [All versions](https://github.com/Hoseinkhan1998/bot-office-app/releases)

![A real-time 3D office where small robots work at their desks](media/work.gif)

</div>

Bot Office is a Windows desktop app. You talk to your project manager, or straight to any employee. The manager plans, gives work to a team of AI employees, checks what comes back and reports to you. The team consists of the coding agents you already use: **Codex, Claude Code and Google Antigravity**, side by side in one team.

The 3D office is not a decoration on top. Every robot shows what its agent is really doing at that moment: thinking, typing, testing, waiting for your permission, or drinking coffee because it has nothing to do.

## Install

1. [Download the installer](https://github.com/Hoseinkhan1998/bot-office-app/releases/latest/download/Bot-Office-Setup-1.1.0.exe) (113 MB) and run it. It needs 64-bit Windows 10 or 11.
2. The app is not digitally signed, so Windows will probably say "Windows protected your PC". Choose **More info**, then **Run anyway**. If Smart App Control is on in Windows 11, it may block the app completely.
3. The app opens by itself when it is ready.

To compare your download with the published one, the SHA-256 of the installer is in the [release notes](https://github.com/Hoseinkhan1998/bot-office-app/releases/latest).

## Try it without an account

Choose **"Watch a sample day"** in the first window. A prepared team goes through one small job, from your message to the accepted report, in about a minute. Nothing real happens, and the window says "Sample" the whole time.

## Work with a real team

You need at least one of these tools with your own account:

- [Codex](https://learn.chatgpt.com/docs/codex/cli)
- [Claude Code](https://code.claude.com/docs/en/setup)
- [Google Antigravity](https://antigravity.google/docs/cli)

Install it from its official page, then press **Connect** under **Accounts** in Bot Office. The tool's own sign-in opens; Bot Office never sees your password.

## What it does

| | |
|---|---|
| ![Chat beside the office](media/chat.jpg) | **One conversation.** You write what you want, in Persian or English. The manager turns it into tasks with clear criteria, and you get one answer with proof. |
| ![The workflow drawing](media/workflow.jpg) | **You draw who may give work to whom.** Lines with conditions, retry limits and approvals. Work never takes a way you did not draw. |
| ![A report](media/report.jpg) | **Reports are checked, not believed.** The office compares what an agent says with what really happened: changed files, commands and their results. A claim without proof is marked. |
| ![The browser](media/browser.jpg) | **A browser inside.** Start your project, point at an element or draw on the page, and send it with a word beside each mark. Employees can look at the pages they build, too. |

Also inside: several chats and projects at the same time, a dark theme with a real night in the office, files, folders and `@` names in a message, a plan before any change, your own **skills** from Codex, Claude Code and Antigravity with `/` for the whole team, changes taken back with one button, several people writing at once in separate copies that are joined afterwards, notes the team remembers, approval by a colleague, stop and continue, recovery after a crash.

The [film](media/film.mp4) shows a real team. Waiting runs at ten times the speed and says so. The reviewer was given one house rule the developer did not know, so that you see work being sent back. Pictures with the badge "Sample" or "Simulated" show the scripted team.

## Honest limits

- The team uses the quota of your own account, and more of it than one agent does. The terms of each tool apply.
- **A team does not write better code than a single agent.** In two measured tasks it was slower once, quicker once, and one hidden test behind both times. The worth lies in seeing, steering and checking the work.
- Approval rules read commands; they cannot see what a program does by itself. Use it for projects you have under version control.
- There are no automatic updates. New versions appear on this page; install them over the old one, your office stays.

## About

Built with Electron, React, TypeScript and Three.js. The source code is not public. The app comes as it is, without any warranty. The licences of the open-source parts are in the app under "About". Bot Office is not connected to OpenAI, Anthropic or Google; their names belong to them.
