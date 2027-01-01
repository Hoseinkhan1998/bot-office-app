import { MOST_STEPS, NOTE_LENGTH, TASK_KINDS } from '../shared/engine-types';
import { WIDTH } from './pages';
import type { Schema } from './check';
import { JOBS, PROPOSED_LEVELS } from '../shared/hiring';

export interface Tool { name: string; description: string; inputSchema: Schema }
export type ToolName = 'team_list' | 'assign_task' | 'submit_report' | 'review_result' | 'read_report' | 'ask_ceo' | 'hiring_options' | 'propose_team' | 'save_note' | 'remove_note' | 'answer_approval' | 'page_open' | 'page_look' | 'page_act' | 'web_open' | 'web_look' | 'web_read' | 'web_act' | 'find_skill' | 'read_skill' | 'set_steps' | 'desktop_list' | 'desktop_look' | 'desktop_act';
export const SKILL_TOOLS = ['find_skill', 'read_skill'] as const satisfies ToolName[];
export const PAGE_TOOLS = ['page_open', 'page_look', 'page_act'] as const satisfies ToolName[];
export const WEB_TOOLS = ['web_open', 'web_look', 'web_read', 'web_act'] as const satisfies ToolName[];

export const DESKTOP_TOOLS = ['desktop_list', 'desktop_look', 'desktop_act'] as const satisfies ToolName[];

const line: Schema = { type: 'string', minLength: 1, maxLength: 2000 };
const width: Schema = { type: 'number', minimum: WIDTH.least, maximum: WIDTH.most, description: 'Window width; 375 is a phone. Stays until changed.' };
const lines: Schema = { type: 'array', items: { type: 'string', maxLength: 2000 }, maxItems: 100 };

/** The only way agents act on the office. The server knows who calls; agents never say who they are. */
export const TOOLS: Record<ToolName, Tool> = {
  set_steps: {
    name: 'set_steps',
    description: 'Shows the CEO the list of steps of your work, live. For work of three steps or more write it before your first action; a question or a small thing gets no list. Always send the whole list. The CEO watches the ticks, so work on one step at a time and never act for two steps in one message. When a step is really done, call this in the same message as the first action of the next step; do not save ticks up for the end. Tick the last one before your answer. When the plan changes, change the list.',
    inputSchema: {
      type: 'object', required: ['steps'],
      properties: {
        steps: {
          type: 'array', minItems: 2, maxItems: MOST_STEPS,
          items: { type: 'object', required: ['text', 'state'], properties: { text: { type: 'string', minLength: 1, maxLength: 200, description: 'A few plain words, in the language of the CEO.' }, state: { type: 'string', enum: ['open', 'now', 'done'] } } },
        },
      },
    },
  },
  team_list: {
    name: 'team_list',
    description: 'The people you may give work to, with their role and what they are doing now.',
    inputSchema: { type: 'object', properties: {} },
  },
  assign_task: {
    name: 'assign_task',
    description: 'Give one task to one person. Returns the task id at once. The report reaches you later as a message, so end your turn after assigning.',
    inputSchema: {
      type: 'object',
      required: ['to', 'title', 'brief', 'acceptance_criteria', 'kind'],
      properties: {
        to: { ...line, description: 'The id from team_list.' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        brief: { type: 'string', minLength: 1, maxLength: 20_000, description: 'Everything the person needs to know. They cannot see your conversation.' },
        acceptance_criteria: { ...lines, description: 'Facts that can be checked.' },
        after: { ...lines, description: 'Ids of tasks that must be reported as done before this one starts.' },
        why: { type: 'string', maxLength: 500, description: 'Why this person and not another, in one sentence in the language of the CEO. Needed when you could choose.' },
        pictures: { ...lines, maxItems: 10, description: 'Ids of pictures the CEO showed in this conversation that the person should see too.' },
        skills: { ...lines, maxItems: 5, description: 'Ids of skills the CEO chose in this conversation that this work should follow.' },
        for_next: { type: 'string', maxLength: 10_000, description: 'Only when team_list says that the result goes on to others by itself: what they should do with it.' },
        kind: { type: 'string', enum: TASK_KINDS, description: 'research and review only read; the others may change files.' },
      },
    },
  },
  submit_report: {
    name: 'submit_report',
    description: 'Your final report on your task. Call it exactly once, when you are finished or cannot go on.',
    inputSchema: {
      type: 'object',
      required: ['status', 'summary'],
      properties: {
        status: { type: 'string', enum: ['done', 'failed', 'blocked'] },
        verdict: { type: 'string', enum: ['pass', 'fail'], description: 'Needed for a review, and useful whenever you check the work of someone else: pass when it meets every criterion, otherwise fail.' },
        summary: { type: 'string', minLength: 1, maxLength: 10_000 },
        changes: { ...lines, description: 'Files you changed.' },
        checks: {
          type: 'array', maxItems: 50, description: 'Commands you really ran, exactly as you ran them.',
          items: { type: 'object', required: ['command', 'result'], properties: { command: line, result: { type: 'string', maxLength: 4000 } } },
        },
        problems: { ...lines, description: 'Faults found, refusals, and anything still open.' },
        next: { type: 'string', maxLength: 4000, description: 'What should happen next, if anything.' },
        learned: { type: 'array', items: { type: 'string', maxLength: 500 }, maxItems: 5, description: 'What you had to find out about this project and the next person will need again, such as the exact command for the checks when no guide names it. One short sentence each, in your own words. Not what you did.' },
      },
    },
  },
  review_result: {
    name: 'review_result',
    description: 'Decide on a report about a task you assigned: accept it, or return it to the same person with exact reasons.',
    inputSchema: {
      type: 'object',
      required: ['task_id', 'decision'],
      properties: {
        task_id: line,
        decision: { type: 'string', enum: ['accept', 'return'] },
        reason: { type: 'string', maxLength: 10_000, description: 'Needed when you return it: what is wrong and what you expect.' },
        other_way: { type: 'string', maxLength: 4000, description: 'Only when something was refused in this task: how exactly to reach the goal without it.' },
      },
    },
  },
  read_report: {
    name: 'read_report',
    description: 'Any earlier task of this project with its full report and what the office saw.',
    inputSchema: { type: 'object', required: ['task_id'], properties: { task_id: line } },
  },
  save_note: {
    name: 'save_note',
    description: 'Write down one lasting fact, so that later conversations know it. The CEO sees it at once.',
    inputSchema: {
      type: 'object', required: ['about', 'text'],
      properties: {
        about: { type: 'string', enum: ['project', 'ceo'], description: 'project: how this project works, for everyone who works in it. ceo: how the CEO likes things, for this project and only for you.' },
        text: { type: 'string', minLength: 1, maxLength: 1000, description: `One or two plain sentences in your own words, at most ${NOTE_LENGTH} characters.` },
        replaces: { ...line, description: 'The id of the note this one takes the place of.' },
        from_task: { ...line, description: 'The id of the task whose report showed it.' },
      },
    },
  },
  remove_note: {
    name: 'remove_note',
    description: 'Remove a note that is no longer true.',
    inputSchema: { type: 'object', required: ['note_id'], properties: { note_id: line } },
  },
  ask_ceo: {
    name: 'ask_ceo',
    description: 'Ask the CEO one question. It is shown in the chat and the answer reaches you as a message, so end your turn after asking.',
    inputSchema: { type: 'object', required: ['question'], properties: { question: { ...line, description: 'In the language of the CEO.' }, options: { ...lines, maxItems: 6 } } },
  },
  hiring_options: {
    name: 'hiring_options',
    description: 'Only when the CEO asks for people or a team: what can be hired here now, and how to propose it. Read it before propose_team.',
    inputSchema: { type: 'object', properties: {} },
  },
  propose_team: {
    name: 'propose_team',
    description: 'Shows the CEO a proposal of people to hire. It hires nobody; only the CEO can.',
    inputSchema: {
      type: 'object', required: ['summary', 'people'],
      properties: {
        summary: { ...line, description: 'One sentence for the whole.' },
        people: { type: 'array', minItems: 1, maxItems: 20, items: {
          type: 'object', required: ['name', 'role', 'title', 'job', 'tool', 'model', 'level', 'why'],
          properties: { name: line, role: { type: 'string', enum: JOBS }, title: line, job: { type: 'string', maxLength: 20_000 }, tool: line, model: line, effort: { type: 'string', maxLength: 100 }, level: { type: 'string', enum: PROPOSED_LEVELS }, approver: line, why: line },
        } },
        lines: { type: 'array', maxItems: 40, items: {
          type: 'object', required: ['from', 'to', 'kind'],
          properties: { from: line, to: line, kind: { type: 'string', enum: ['assign', 'pass', 'beside'] }, when: { type: 'string', enum: ['always', 'success', 'failure'] } },
        } },
      },
    },
  },
  find_skill: {
    name: 'find_skill',
    description: 'Search the skills you may use: written ways of doing some kind of work well. Answers with ids, names and what they are for.',
    inputSchema: { type: 'object', required: ['words'], properties: { words: { type: 'string', minLength: 1, maxLength: 200, description: 'A few words about the work, in English when unsure.' } } },
  },
  read_skill: {
    name: 'read_skill',
    description: 'Read a skill, or one file of its folder.',
    inputSchema: { type: 'object', required: ['skill'], properties: { skill: { ...line, description: 'The id or the exact name.' }, file: { type: 'string', maxLength: 500, description: 'Such as "references/checks.md"; without it the text of the skill itself.' } } },
  },
  desktop_list: {
    name: 'desktop_list',
    description: 'The open windows of this computer with their ids, from front to back, and its screens.',
    inputSchema: { type: 'object', properties: {} },
  },
  desktop_look: {
    name: 'desktop_look',
    description: 'Look at one window, also when it lies behind others: what can be read and used in it, one numbered element per line, and a picture if you want one. Or a picture of a whole screen.',
    inputSchema: {
      type: 'object',
      properties: {
        window: { type: 'string', maxLength: 40, description: 'The id from desktop_list. Without it the window you looked at last.' },
        screen: { type: 'number', minimum: 0, maximum: 20, description: 'Instead of a window: the number of a screen. Only a picture comes.' },
        picture: { type: 'boolean', description: 'Add a picture. Only few are left for each task, so take it when the words are not enough.' },
        within: { type: 'number', minimum: 1, description: 'Only this element and what is in it, by its number; its whole text too.' },
        from: { type: 'number', minimum: 0, description: 'Go on at this line of a long answer.' },
      },
    },
  },
  desktop_act: {
    name: 'desktop_act',
    description: 'One step in the window you looked at last, without the mouse and the keyboard of the CEO. Answers with what changed. It cannot press keys, use the clipboard or close programs. Before something is paid or ordered the office asks the CEO by itself.',
    inputSchema: {
      type: 'object', required: ['action'],
      properties: {
        action: { type: 'string', enum: ['press', 'write', 'choose', 'tick', 'untick', 'open', 'close', 'scroll', 'launch'], description: 'write: puts "text" into a field in place of what is there. choose: an entry, or in a list or box the entry called "text". open, close: a branch. scroll: "text" is "up" or "down". launch: starts the program called "text", such as "notepad".' },
        element: { type: 'number', minimum: 1, description: 'Its number in the last answer. For everything but launch.' },
        text: { type: 'string', maxLength: 20_000 },
        why: { type: 'string', maxLength: 300, description: 'One sentence for the CEO, in the language of the CEO. Needed when something is paid or ordered.' },
      },
    },
  },
  page_open: {
    name: 'page_open',
    description: 'Open a web page from your own folder. Answers with a picture, the readable text with selectors, and errors. Call it again after you changed a file.',
    inputSchema: {
      type: 'object', required: ['path'],
      properties: {
        path: { ...line, description: 'Such as "/index.html".' },
        script: { type: 'string', maxLength: 200, description: 'Only when the pages need their own server: the script of package.json that starts it. It runs until your task ends.' },
        restart: { type: 'boolean', description: 'Start the script again, for a change it does not notice.' },
        width,
      },
    },
  },
  page_look: {
    name: 'page_look',
    description: 'Look at the open page again: picture, text, errors.',
    inputSchema: { type: 'object', properties: { width, whole: { type: 'boolean', description: 'The whole page, not only the window.' } } },
  },
  page_act: {
    name: 'page_act',
    description: 'Click or type on the open page as a person would. Answers with the text and errors afterwards, without a picture.',
    inputSchema: {
      type: 'object', required: ['action', 'selector'],
      properties: { action: { type: 'string', enum: ['click', 'type'] }, selector: { ...line, description: 'From the last answer.' }, text: { type: 'string', maxLength: 2000, description: 'Replaces what is in the field.' }, enter: { type: 'boolean', description: 'Press Enter after typing.' } },
    },
  },
  web_open: {
    name: 'web_open',
    description: 'Open a website in a tab the CEO can see. The office asks the CEO once for each site. Answers with a picture and the readable text with selectors.',
    inputSchema: {
      type: 'object', required: ['address', 'why'],
      properties: {
        address: { ...line, description: 'A full address, such as "https://example.com/page".' },
        why: { type: 'string', minLength: 1, maxLength: 300, description: 'One sentence for the CEO, in the language of the CEO: what you need this site for.' },
        use: { type: 'boolean', description: 'True when you must click, choose or type there. Without it you only look: follow plain links, scroll, read.' },
        browser: { type: 'string', enum: ['office', 'chrome'], description: 'The browser the CEO asked for in this part of the work: "office" is the one inside the office, "chrome" is the CEO\'s own Chrome. Leave it out when the CEO said nothing about it. web_look and web_act then mean the page opened last.' },
      },
    },
  },
  web_look: {
    name: 'web_look',
    description: 'Look at the open website again, or at the page the CEO handed over to you: readable text with selectors, and a picture if you want one.',
    inputSchema: { type: 'object', properties: { picture: { type: 'boolean' } } },
  },
  web_read: {
    name: 'web_read',
    description: 'Read the text of the open website from beginning to end, in parts. For long articles.',
    inputSchema: { type: 'object', properties: { from: { type: 'number', minimum: 0, maximum: 10_000_000, description: 'The letter to begin at; the last answer says where to go on.' } } },
  },
  web_act: {
    name: 'web_act',
    description: 'Do one thing on the open website as a person would, and see the words afterwards. The CEO is asked by the office before anything is sent, ordered, published, deleted or signed in; just do the step and wait.',
    inputSchema: {
      type: 'object', required: ['action'],
      properties: {
        action: { type: 'string', enum: ['click', 'type', 'choose', 'scroll', 'key', 'back', 'wait', 'ask_ceo'], description: '"wait" waits for a text to appear. "ask_ceo" gives the page to the CEO for something only a person may do, such as signing in; say it in "why".' },
        selector: { type: 'string', maxLength: 2000, description: 'From the last answer. For click, type, choose, and for the keys Enter and Space.' },
        text: { type: 'string', maxLength: 2000, description: 'type: replaces what is in the field. choose: the words of the option. scroll: "down" or "up". key: such as "Escape". wait: the words to wait for.' },
        enter: { type: 'boolean', description: 'Press Enter after typing.' },
        why: { type: 'string', maxLength: 300, description: 'One sentence for the CEO when this may need a yes, in the language of the CEO.' },
      },
    },
  },
  answer_approval: {
    name: 'answer_approval',
    description: 'Allow or refuse the exact request you were shown.',
    inputSchema: { type: 'object', required: ['approval_id', 'allow', 'reason'], properties: { approval_id: line, allow: { type: 'boolean' }, reason: { ...line, description: 'One sentence.' } } },
  },
};
