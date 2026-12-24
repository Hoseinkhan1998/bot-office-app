// Every word on screen, in both languages.
import type { Activity, CauseCode, Level, TaskKind, TaskStatus } from '../../shared/engine-types';
import type { Role } from '../../shared/office/types';
import type { ProblemCode, Values } from '../../shared/problem';
import { useOffice } from './store';

export type Template = Exclude<Role, 'pm' | 'ceo'>;

const en = {
  close: 'Close', cancel: 'Cancel', save: 'Save', back: 'Back', next: 'Next', loading: 'Loading…', retry: 'Try again', noScene: 'The 3D office could not be drawn. Chat and work go on without it. If trying again does not help, close Bot Office and open it again.', none: 'None', all: 'All', you: 'You', copy: 'Copy', copied: 'Copied',
  simulated: 'Simulated', simulatedNote: 'A scripted team. Nothing here is real work.',
  pm: 'Project manager', ceo: 'CEO', ceoNote: 'That is you.', failure: 'This did not work',
  hire: 'Hire', reports: 'Reports', accounts: 'Accounts', settings: 'Settings', homeView: 'Default view',
  hireHere: 'Free desk. Hire someone here.', stopAll: 'Stop everything', more: (n: string) => `${n} more waiting`,
  composer: 'Message your PM…', send: 'Send', stop: 'Stop', attach: 'Attach files or pictures', newChat: 'New conversation', chats: 'Conversations', search: 'Search', fullChat: 'Fill the window', besideChat: 'Beside the office',
  chatWithPm: 'Chat with your PM', emptyChat: 'Tell your PM what you need, in your own words.', noChats: 'No conversations yet.', nothingFound: 'Nothing found.',
  example: 'Add a function that turns prices into text, with a test, and have it checked.',
  noProject: 'Choose the folder your team works in first.', pickProject: 'Choose a folder', addProject: 'Add a folder…', project: 'Project', forgetProject: 'Forget this folder',
  noTeam: 'Your PM has nobody to give work to yet.', noImages: 'The PM’s model cannot look at pictures. Remove the picture or choose another model.', badFile: (name: string) => `“${name}” cannot be read here. Pictures and plain text files work.`, tooLarge: (name: string) => `“${name}” is too large.`,
  goOn: 'Go on', goOnText: 'Please go on.', openAccounts: 'Open accounts', stoppedHere: 'You stopped the PM here.', slept: 'The computer slept for a while. Work went on afterwards.', needsCeo: 'This was sent back too often. You decide how to go on.',
  answers: 'is answering', showReport: 'Report', continueTask: 'Continue',
  doing: { command: 'runs', edit: 'edits', read: 'reads', web: 'looks up', office: 'uses the office', other: 'uses', offline: 'cannot connect, trying again' } as Record<string, string>,
  asks: (name: string) => `${name} asks to run a command`, asksEdit: (name: string) => `${name} asks to change files`, asksOther: (name: string) => `${name} asks for permission`, inFolder: 'in', fullText: 'Full text',
  unsandboxed: 'This runs without the protected area that Codex normally uses, so Windows does not hold it inside the project. Running tests usually needs this.',
  outside: 'This reaches outside the project folder.', commandFree: 'This tool has no protected area. An allowed command can reach anything you can.',
  once: 'Allow once', forTask: 'Allow this command during this task', forProject: 'Allow all commands in the project during this task', refuse: 'Refuse',
  answerIt: 'Your answer', sendAnswer: 'Answer', pmAsks: 'Your PM asks', answered: 'You answered',
  installed: 'Installed', notInstalled: 'Not installed', signedIn: 'Signed in', signedOut: 'Not signed in', connect: 'Connect', connecting: 'Finish signing in in your browser…', checking: 'Checking…', used: 'used', opensAgain: 'opens again', reopens: 'It opens again at', changePm: 'Change the PM’s model', unknownQuota: 'This tool does not say how much is left.',
  accountsNote: 'Sign in with your own account. Bot Office starts the tool’s own sign-in and never sees your password.', personalFile: ['Codex employees also read your personal file', ''], weekly: 'Weekly', fiveHours: '5 hours', installHelp: 'Install it from its official site, then check again.', checkAgain: 'Check again',
  name: 'Name', role: 'Role', title: 'Role title', job: 'Job description', tool: 'Tool', model: 'Model', effort: 'Effort', effortDefault: 'Default', color: 'Colour', look: 'Look', face: 'Face', antenna: 'Sprout antenna', headphones: 'Headband', glasses: 'Glasses', star: 'Star', bowtie: 'Bow tie',
  permission: 'Permission', approver: 'Who approves', approverYou: 'You', projects: 'Projects', allProjects: 'All projects', extra: 'Extra instructions', advanced: 'Advanced', fromPm: 'The PM may give this person work',
  hireTitle: 'Hire someone', editTitle: 'Edit', hireButton: 'Hire', tryIt: 'Try it', trying: 'Waiting for a real answer…', triedIn: (time: string) => `Answered in ${time}`, appliesNext: 'Changes count from the next task.', deskFull: 'All six desks are taken. Remove someone first.', pickRole: 'Start from a role',
  webNote: 'Web access is always allowed.', noSandboxNote: 'Commands of Antigravity and Claude have no sandbox: one you allow can reach outside the project.',
  remove: 'Remove', removeSure: (name: string) => `Remove ${name}? Current work stops. Reports stay.`, edit: 'Edit', free: 'Free', noReports: 'No reports yet.', noReportsNote: 'Every task your team does will be kept here.', noModels: 'The models of this tool could not be read.',
  allPeople: 'Everyone', allStates: 'Every state', allProjectsFilter: 'Every project', exportMd: 'Export', brief: 'The task', criteria: 'Must be true', theReport: 'What they reported', noReport: 'There is no report.', changes: 'Changes', checks: 'Checks', problems: 'Open points', nextStep: 'Next', seen: 'What the office saw', files: 'Files', noFiles: 'No file changed.', commands: 'Commands', noCommands: 'No commands ran.', history: 'What happened', liveLog: 'Live', tokens: 'tokens', took: 'Time', returnedTimes: (n: string) => `sent back ${n}×`, unproven: 'Not proven', attention: 'Attention', shared: 'Someone else worked in the project at the same time, so some of these changes may be theirs.', hiddenDiff: 'Not text, or too large to show.', refused: 'refused', allowed: 'allowed',
  /** The engine's own findings, by the start of its sentence. */
  findings: [] as [string, string][], withoutSandbox: 'without sandbox', exit: 'code', handedOut: 'handed out by',
  language: 'Language', retryLimit: 'How often work may be sent back', maxAgents: 'How many may work at once', tokenLimit: 'Token limit per employee and task', tokenLimitNote: '0 means no limit. Some tools only count at the end of a step.', notify: 'Notifications', notifyDone: 'When work is finished', notifyNeeds: 'When someone needs you',
  welcome: 'Welcome to your office', welcomeNote: 'Four small steps, and your team can start.', skip: 'Skip', stepAccounts: 'Connect at least one tool', stepProject: 'Choose the folder your team may work in', stepProjectNote: 'Your team only works in folders you choose. Nothing leaves this list by itself.', stepTeam: 'Your PM and a first team', stepTeamNote: 'You talk to the PM. The PM gives work to the others.', teamOffer: 'Hire these three', noConnected: 'No tool is connected yet. You can go on and connect later.', stepReady: 'Ready', stepReadyNote: 'Try this, or write your own.', start: 'Go to the office',
  roles: { developer: 'Developer', researcher: 'Researcher', designer: 'Designer', analyst: 'Analyst', writer: 'Writer', reviewer: 'Reviewer' } as Record<Template, string>, own: 'Write your own',
  jobs: {
    developer: 'Writes and changes code and its tests. Keeps changes small and in the style of the project.', reviewer: 'Reads and tests the work of others. Tries what the existing tests do not cover.', researcher: 'Finds facts and compares options. Names its sources.',
    designer: 'Designs screens and their styles. Cares about clarity, spacing and contrast.', analyst: 'Works with data: cleans it, counts it and explains what it says.', writer: 'Writes clear texts and documents for people who do not know the project.',
  } as Record<Template, string>,
  names: ['Sara', 'Omid', 'Lena', 'Amir', 'Nora', 'Reza', 'Mina', 'Sam'],
  levels: { read: 'Only read', ask: 'Work in the project, ask before commands', trusted: 'Work and run commands in the project', full: 'Full access' } as Record<Level, string>,
  levelNotes: { read: 'Changes nothing. Every command needs your yes.', ask: 'May change files in the project. Every command needs your yes.', trusted: 'May change files and run commands in the project. Going outside needs your yes.', full: 'May do anything you can do on this computer, without asking.' } as Record<Level, string>,
  activities: { idle: 'Free', thinking: 'Thinking', coding: 'Writing code', designing: 'Designing', data: 'Working with data', writing: 'Writing', researching: 'Researching', reviewing: 'Reviewing', waiting: 'Waiting for you', done: 'Done', error: 'Something went wrong' } as Record<Activity, string>,
  states: { waiting: 'In line', running: 'Working', reported: 'Reported', accepted: 'Done', returned: 'Sent back', failed: 'Failed', blocked: 'Blocked', stopped: 'Stopped', interrupted: 'Interrupted' } as Record<TaskStatus, string>,
  kinds: { code: 'Code', design: 'Design', data: 'Data', writing: 'Writing', research: 'Research', review: 'Review' } as Record<TaskKind, string>,
  causes: {
    stopped: 'You stopped this.', failed: 'The tool reported an error.', crashed: 'The tool ended unexpectedly. Your files are as it left them.', limit: 'This account has reached its usage limit.', 'signed-out': 'The tool is not signed in any more. Sign in again, then go on.', network: 'The tool could not reach its service. Check your internet connection, then go on.',
    sandbox: 'The protected area for commands did not start, so nothing was run.', silent: 'There was no sign of life for a long time, so this was ended.', outside: 'A file outside the project was changed without permission, so this was stopped.', budget: 'The token limit for one task is used up. Raise it in settings to go on.',
    interrupted: 'Bot Office was closed in the middle of this.', 'no-report': 'It ended twice without a report.', 'waited-for': 'It waited for a task that was not finished.', 'retry-limit': 'It was sent back too often. You decide how to go on.', removed: 'This employee was removed.', 'no-project': 'This project was removed from the list.', 'not-allowed': 'You did not allow this hand-over.',
  } as Record<CauseCode, string>,
  toolProblem: 'This tool reported a problem.', unknownProblem: 'Something went wrong. The full text says more.',
  troubles: {
    'setting-range': (v) => `Choose a whole number from ${v['least']} to ${v['most']}.`,
    'folder-remote': () => 'The project must be a folder on this computer.', 'folder-missing': () => 'This folder does not exist any more.', 'folder-drive': () => 'A whole drive cannot be a project. Choose a folder in it.', 'folder-home': () => 'Your whole home folder cannot be a project. Choose a folder in it.', 'folder-temp': () => 'The Temp folder cannot hold a project, because some tools do not ask for permission there.', 'folder-system': () => 'A folder of Windows or of installed programs cannot be a project.', 'folder-tool': () => 'This folder belongs to another tool.',
    'project-busy': () => 'People are still working in this project. Stop them first.', 'no-employee': () => 'This person does not work here any more.', 'needs-name': () => 'A name and a role title are needed.', 'no-tool': () => 'This tool cannot be used here.', 'desks-full': (v) => `All ${v['most']} desks are taken. Remove someone first.`,
    'approver-self': () => 'Nobody can approve their own requests.', 'approver-level': () => 'Only you or someone with a higher permission can approve.', 'pm-stays': () => 'The PM always stays.', 'route-self': () => 'A line must join two different people.', 'route-pm': () => 'Nobody gives work to the PM. Reports return to the PM by themselves.',
    'no-project': () => 'This project is not on the list any more. Add its folder again.', 'empty-message': () => 'The message is empty.', 'question-closed': () => 'This question is already answered.', 'request-closed': () => 'This request is over. It was answered, or its work has ended.', 'too-wide': () => 'Only a command that stays inside the project and its protected area can be allowed for a whole task.',
    'not-stopped': () => 'Only a task that stopped can be continued.', 'do-first': (v) => `“${v['task']}” must be done first. Continue that one.`, 'no-conversation': () => 'This conversation does not exist.',
  } as Record<ProblemCode, (values: Values) => string>,
};

const fa: typeof en = {
  close: 'بستن', cancel: 'انصراف', save: 'ذخیره', back: 'قبلی', next: 'بعدی', loading: 'در حال خواندن…', retry: 'دوباره', noScene: 'دفتر سه‌بعدی نمایش داده نشد. چت و کارها بدون آن ادامه دارند. اگر تلاش دوباره کمک نکرد، Bot Office را ببندید و باز کنید.', none: 'هیچ', all: 'همه', you: 'شما', copy: 'کپی', copied: 'کپی شد',
  simulated: 'نمایشی', simulatedNote: 'این تیم از روی نوشته بازی می‌کند. هیچ‌چیز اینجا کار واقعی نیست.',
  pm: 'مدیر پروژه', ceo: 'مدیرعامل', ceoNote: 'این خود شمایید.', failure: 'انجام نشد',
  hire: 'استخدام', reports: 'گزارش‌ها', accounts: 'حساب‌ها', settings: 'تنظیمات', homeView: 'نمای اصلی',
  hireHere: 'میز خالی است. یک نفر را استخدام کنید.', stopAll: 'توقف همه', more: (n) => `${n} مورد دیگر منتظر است`,
  composer: 'پیام به مدیر پروژه…', send: 'فرستادن', stop: 'توقف', attach: 'پیوست فایل یا عکس', newChat: 'گفت‌وگوی تازه', chats: 'گفت‌وگوها', search: 'جست‌وجو', fullChat: 'تمام پنجره', besideChat: 'کنار دفتر',
  chatWithPm: 'گفت‌وگو با مدیر پروژه', emptyChat: 'با زبان خودتان بگویید چه لازم دارید.', noChats: 'هنوز گفت‌وگویی نیست.', nothingFound: 'چیزی پیدا نشد.',
  example: 'یک تابع اضافه کنید که قیمت را به متن تبدیل کند، تست هم داشته باشد و یک نفر بررسی‌اش کند.',
  noProject: 'اول پوشه‌ای را انتخاب کنید که تیم در آن کار می‌کند.', pickProject: 'انتخاب پوشه', addProject: 'افزودن پوشه…', project: 'پروژه', forgetProject: 'فراموش کردن این پوشه',
  noTeam: 'مدیر پروژه هنوز کسی را ندارد که کار به او بدهد.', noImages: 'مدل مدیر پروژه نمی‌تواند عکس ببیند. عکس را بردارید یا مدل دیگری انتخاب کنید.', badFile: (name) => `«${name}» اینجا خوانده نمی‌شود. عکس و فایل متنی ساده قابل استفاده است.`, tooLarge: (name) => `«${name}» خیلی بزرگ است.`,
  goOn: 'ادامه بده', goOnText: 'لطفاً ادامه بده.', openAccounts: 'باز کردن حساب‌ها', stoppedHere: 'اینجا مدیر پروژه را متوقف کردید.', slept: 'رایانه مدتی خواب بود. بعد از آن کار ادامه پیدا کرد.', needsCeo: 'این کار بیش از حد برگشت خورد. تصمیم با شماست.',
  answers: 'جواب می‌دهد', showReport: 'گزارش', continueTask: 'ادامه',
  doing: { command: 'اجرا می‌کند:', edit: 'تغییر می‌دهد:', read: 'می‌خواند:', web: 'جست‌وجو می‌کند:', office: 'با ابزار دفتر کار می‌کند', other: 'استفاده می‌کند از', offline: 'وصل نمی‌شود، دوباره تلاش می‌کند' },
  asks: (name) => `${name} می‌خواهد فرمانی اجرا کند`, asksEdit: (name) => `${name} می‌خواهد فایل‌ها را تغییر دهد`, asksOther: (name) => `${name} اجازه می‌خواهد`, inFolder: 'در', fullText: 'متن کامل',
  unsandboxed: 'این فرمان بیرون از محیط محافظت‌شدهٔ Codex اجرا می‌شود و ویندوز آن را داخل پروژه نگه نمی‌دارد. اجرای تست‌ها معمولاً به این نیاز دارد.',
  outside: 'این درخواست به بیرون از پوشهٔ پروژه می‌رسد.', commandFree: 'این ابزار محیط محافظت‌شده ندارد. فرمانی که اجازه بدهید به هرچه شما دسترسی دارید می‌رسد.',
  once: 'یک بار اجازه بده', forTask: 'همین فرمان تا پایان این کار', forProject: 'همهٔ فرمان‌های داخل پروژه تا پایان این کار', refuse: 'اجازه نده',
  answerIt: 'جواب شما', sendAnswer: 'جواب بده', pmAsks: 'مدیر پروژه می‌پرسد', answered: 'جواب شما',
  installed: 'نصب است', notInstalled: 'نصب نیست', signedIn: 'وارد شده', signedOut: 'وارد نشده', connect: 'اتصال', connecting: 'ورود را در مرورگر خود کامل کنید…', checking: 'در حال بررسی…', used: 'مصرف شده', opensAgain: 'باز می‌شود', reopens: 'دوباره باز می‌شود:', changePm: 'تغییر مدل مدیر پروژه', unknownQuota: 'این ابزار نمی‌گوید چقدر مانده است.',
  accountsNote: 'با حساب خودتان وارد شوید. Bot Office فقط صفحهٔ ورود خود ابزار را باز می‌کند و رمز شما را نمی‌بیند.', personalFile: ['کارمندهای Codex فایل شخصی شما', 'را هم می‌خوانند.'], weekly: 'هفتگی', fiveHours: '۵ ساعته', installHelp: 'آن را از سایت رسمی‌اش نصب کنید و دوباره بررسی کنید.', checkAgain: 'بررسی دوباره',
  name: 'نام', role: 'نقش', title: 'عنوان نقش', job: 'شرح کار', tool: 'ابزار', model: 'مدل', effort: 'سطح فکر', effortDefault: 'پیش‌فرض', color: 'رنگ', look: 'ظاهر', face: 'چهره', antenna: 'آنتن جوانه‌ای', headphones: 'هدفون تلی', glasses: 'عینک', star: 'ستاره', bowtie: 'پاپیون',
  permission: 'سطح دسترسی', approver: 'چه کسی اجازه می‌دهد', approverYou: 'شما', projects: 'پروژه‌ها', allProjects: 'همهٔ پروژه‌ها', extra: 'دستورهای اضافه', advanced: 'پیشرفته', fromPm: 'مدیر پروژه می‌تواند به او کار بدهد',
  hireTitle: 'استخدام', editTitle: 'ویرایش', hireButton: 'استخدام', tryIt: 'امتحان کن', trying: 'منتظر جواب واقعی…', triedIn: (time) => `در ${time} جواب داد`, appliesNext: 'تغییرها از کار بعدی حساب می‌شوند.', deskFull: 'هر شش میز پر است. اول یک نفر را بردارید.', pickRole: 'از یک نقش شروع کنید',
  webNote: 'دسترسی به وب همیشه باز است.', noSandboxNote: 'فرمان‌های Antigravity و Claude محیط محافظت‌شده ندارند؛ فرمانی که اجازه بدهید می‌تواند به بیرون پروژه برسد.',
  remove: 'حذف', removeSure: (name) => `${name} حذف شود؟ کار فعلی‌اش متوقف می‌شود. گزارش‌ها می‌مانند.`, edit: 'ویرایش', free: 'آزاد', noReports: 'هنوز گزارشی نیست.', noReportsNote: 'هر کاری که تیم انجام بدهد اینجا می‌ماند.', noModels: 'مدل‌های این ابزار خوانده نشد.',
  allPeople: 'همهٔ افراد', allStates: 'همهٔ وضعیت‌ها', allProjectsFilter: 'همهٔ پروژه‌ها', exportMd: 'خروجی', brief: 'شرح کار', criteria: 'باید برقرار باشد', theReport: 'گزارش خودش', noReport: 'گزارشی نیست.', changes: 'تغییرها', checks: 'بررسی‌ها', problems: 'نکته‌های باز', nextStep: 'قدم بعد', seen: 'آنچه دفتر دید', files: 'فایل‌ها', noFiles: 'فایلی تغییر نکرد.', commands: 'فرمان‌ها', noCommands: 'فرمانی اجرا نشد.', history: 'چه گذشت', liveLog: 'زنده', tokens: 'توکن', took: 'زمان', returnedTimes: (n) => `${n} بار برگشت خورد`, unproven: 'ثابت نشده', attention: 'توجه', shared: 'هم‌زمان کس دیگری هم در پروژه کار می‌کرد؛ شاید بعضی از این تغییرها کار او باشد.', hiddenDiff: 'متن نیست یا برای نمایش خیلی بزرگ است.', refused: 'اجازه داده نشد', allowed: 'اجازه داده شد',
  findings: [
    ['Reported check was never seen running:', 'در گزارش آمده، ولی دفتر اجرای آن را ندید:'],
    ['Reported as successful, but it ended with code', 'در گزارش موفق آمده، ولی با این کد خطا تمام شد:'],
    ['Reported changes, but no file in the project changed', 'در گزارش از تغییر گفته، ولی فایلی در پروژه تغییر نکرد.'],
    ['Files changed during a task that may only read (someone else also worked in the project):', 'در کاری که فقط اجازهٔ خواندن داشت فایل‌ها تغییر کردند (کس دیگری هم در پروژه کار می‌کرد):'],
    ['Files changed during a task that may only read:', 'در کاری که فقط اجازهٔ خواندن داشت فایل‌ها تغییر کردند:'],
  ], withoutSandbox: 'بیرون از محیط محافظت‌شده', exit: 'کد', handedOut: 'از طرف',
  language: 'زبان', retryLimit: 'کار چند بار می‌تواند برگردد', maxAgents: 'چند نفر هم‌زمان کار کنند', tokenLimit: 'سقف توکن هر کارمند برای هر کار', tokenLimitNote: 'صفر یعنی بدون سقف. بعضی ابزارها فقط در پایان هر مرحله می‌شمارند.', notify: 'اعلان‌ها', notifyDone: 'وقتی کار تمام شد', notifyNeeds: 'وقتی کسی به شما نیاز دارد',
  welcome: 'به دفتر خودتان خوش آمدید', welcomeNote: 'چهار قدم کوتاه، بعد تیم شما آماده است.', skip: 'رد کردن', stepAccounts: 'دست‌کم یک ابزار را وصل کنید', stepProject: 'پوشه‌ای را که تیم در آن کار می‌کند انتخاب کنید', stepProjectNote: 'تیم فقط در پوشه‌هایی کار می‌کند که شما انتخاب کرده‌اید.', stepTeam: 'مدیر پروژه و اولین تیم', stepTeamNote: 'شما با مدیر پروژه حرف می‌زنید. او کار را به بقیه می‌دهد.', teamOffer: 'این سه نفر را استخدام کن', noConnected: 'هنوز ابزاری وصل نیست. می‌توانید ادامه بدهید و بعداً وصل کنید.', stepReady: 'آماده است', stepReadyNote: 'این را امتحان کنید یا خودتان بنویسید.', start: 'رفتن به دفتر',
  roles: { developer: 'برنامه‌نویس', researcher: 'پژوهشگر', designer: 'طراح', analyst: 'تحلیل‌گر', writer: 'نویسنده', reviewer: 'بازبین' }, own: 'خودم می‌نویسم',
  jobs: {
    developer: 'کد و تست‌هایش را می‌نویسد و تغییر می‌دهد. تغییرها را کوچک و هم‌سبک پروژه نگه می‌دارد.', reviewer: 'کار دیگران را می‌خواند و امتحان می‌کند. چیزهایی را می‌سنجد که تست‌های موجود پوشش نمی‌دهند.', researcher: 'اطلاعات پیدا می‌کند و گزینه‌ها را مقایسه می‌کند. منبع‌ها را می‌گوید.',
    designer: 'صفحه‌ها و ظاهرشان را طراحی می‌کند. به خوانایی، فاصله و کنتراست اهمیت می‌دهد.', analyst: 'با داده کار می‌کند: تمیزش می‌کند، می‌شمارد و توضیح می‌دهد چه می‌گوید.', writer: 'متن و مستند روشن می‌نویسد، برای کسی که پروژه را نمی‌شناسد.',
  },
  names: ['سارا', 'امید', 'لنا', 'امیر', 'نورا', 'رضا', 'مینا', 'سام'],
  levels: { read: 'فقط خواندن', ask: 'کار در پروژه، پرسیدن پیش از فرمان', trusted: 'کار و اجرای فرمان در پروژه', full: 'دسترسی کامل' },
  levelNotes: { read: 'چیزی را تغییر نمی‌دهد. هر فرمان اجازهٔ شما را می‌خواهد.', ask: 'فایل‌های پروژه را تغییر می‌دهد. هر فرمان اجازهٔ شما را می‌خواهد.', trusted: 'فایل‌ها را تغییر می‌دهد و در پروژه فرمان اجرا می‌کند. برای بیرون از پروژه اجازه می‌گیرد.', full: 'هر کاری که شما در این رایانه می‌توانید، بدون پرسیدن انجام می‌دهد.' },
  activities: { idle: 'آزاد', thinking: 'فکر می‌کند', coding: 'کد می‌نویسد', designing: 'طراحی می‌کند', data: 'با داده کار می‌کند', writing: 'می‌نویسد', researching: 'پژوهش می‌کند', reviewing: 'بررسی می‌کند', waiting: 'منتظر شماست', done: 'تمام شد', error: 'مشکلی پیش آمد' },
  states: { waiting: 'در صف', running: 'در حال کار', reported: 'گزارش داد', accepted: 'تمام شد', returned: 'برگشت خورد', failed: 'ناموفق', blocked: 'گیر کرده', stopped: 'متوقف شد', interrupted: 'نیمه‌کاره' },
  kinds: { code: 'کد', design: 'طراحی', data: 'داده', writing: 'نوشتن', research: 'پژوهش', review: 'بررسی' },
  causes: {
    stopped: 'شما این را متوقف کردید.', failed: 'ابزار خطا داد.', crashed: 'ابزار ناگهان بسته شد. فایل‌ها همان‌طور که بودند مانده‌اند.', limit: 'سهمیهٔ این حساب تمام شده است.', 'signed-out': 'ابزار دیگر وارد حساب نیست. دوباره وارد شوید و ادامه بدهید.', network: 'ابزار به سرویس خود نرسید. اینترنت را بررسی کنید و ادامه بدهید.',
    sandbox: 'محیط محافظت‌شدهٔ فرمان‌ها بالا نیامد، برای همین چیزی اجرا نشد.', silent: 'مدت زیادی خبری نشد، برای همین پایان داده شد.', outside: 'فایلی بیرون از پروژه بدون اجازه تغییر کرد، برای همین متوقف شد.', budget: 'سقف توکن یک کار پر شد. برای ادامه، سقف را در تنظیمات بالا ببرید.',
    interrupted: 'وسط این کار Bot Office بسته شد.', 'no-report': 'دو بار بدون گزارش تمام شد.', 'waited-for': 'منتظر کاری بود که تمام نشد.', 'retry-limit': 'بیش از حد برگشت خورد. تصمیم با شماست.', removed: 'این کارمند حذف شد.', 'no-project': 'این پروژه از فهرست برداشته شد.', 'not-allowed': 'شما این تحویل را اجازه ندادید.',
  },
  toolProblem: 'این ابزار مشکلی گزارش کرد.', unknownProblem: 'مشکلی پیش آمد. متن کامل توضیح بیشتری دارد.',
  troubles: {
    'setting-range': (v) => `یک عدد درست از ${number(Number(v['least']))} تا ${number(Number(v['most']))} انتخاب کنید.`,
    'folder-remote': () => 'پروژه باید پوشه‌ای روی همین رایانه باشد.', 'folder-missing': () => 'این پوشه دیگر وجود ندارد.', 'folder-drive': () => 'یک درایو کامل نمی‌تواند پروژه باشد. پوشه‌ای داخل آن را انتخاب کنید.', 'folder-home': () => 'کل پوشهٔ کاربری نمی‌تواند پروژه باشد. پوشه‌ای داخل آن را انتخاب کنید.', 'folder-temp': () => 'پوشهٔ Temp نمی‌تواند پروژه باشد، چون بعضی ابزارها آنجا اجازه نمی‌گیرند.', 'folder-system': () => 'پوشهٔ ویندوز یا برنامه‌های نصب‌شده نمی‌تواند پروژه باشد.', 'folder-tool': () => 'این پوشه مال ابزار دیگری است.',
    'project-busy': () => 'هنوز کسانی در این پروژه کار می‌کنند. اول متوقفشان کنید.', 'no-employee': () => 'این فرد دیگر اینجا کار نمی‌کند.', 'needs-name': () => 'نام و عنوان نقش لازم است.', 'no-tool': () => 'این ابزار اینجا قابل استفاده نیست.', 'desks-full': (v) => `هر ${number(Number(v['most']))} میز پر است. اول یک نفر را بردارید.`,
    'approver-self': () => 'هیچ‌کس نمی‌تواند درخواست خودش را تأیید کند.', 'approver-level': () => 'فقط شما یا کسی با سطح دسترسی بالاتر می‌تواند اجازه بدهد.', 'pm-stays': () => 'مدیر پروژه همیشه می‌ماند.', 'route-self': () => 'خط باید دو نفر مختلف را به هم وصل کند.', 'route-pm': () => 'کسی به مدیر پروژه کار نمی‌دهد. گزارش‌ها خودشان به او برمی‌گردند.',
    'no-project': () => 'این پروژه دیگر در فهرست نیست. پوشه‌اش را دوباره اضافه کنید.', 'empty-message': () => 'پیام خالی است.', 'question-closed': () => 'به این سؤال قبلاً جواب داده شده است.', 'request-closed': () => 'این درخواست تمام شده است؛ یا جواب گرفته یا کارش پایان یافته.', 'too-wide': () => 'فقط فرمانی که داخل پروژه و محیط محافظت‌شده می‌ماند برای کل کار قابل اجازه است.',
    'not-stopped': () => 'فقط کاری که متوقف شده ادامه پیدا می‌کند.', 'do-first': (v) => `اول باید «${v['task']}» تمام شود. همان را ادامه بدهید.`, 'no-conversation': () => 'این گفت‌وگو وجود ندارد.',
  },
};

export const TEXT = { en, fa };
export type Words = typeof en;
export const TOOLS: Record<string, string> = { codex: 'Codex', antigravity: 'Antigravity', claude: 'Claude', fake: 'Simulated' };

export const useText = (): Words => TEXT[useOffice((office) => office.state.settings.language)];

const locale = (): string => (useOffice.getState().state.settings.language === 'fa' ? 'fa-IR' : 'en-US');
export const number = (value: number): string => value.toLocaleString(locale());
export const percent = (value: number): string => (value / 100).toLocaleString(locale(), { style: 'percent', maximumFractionDigits: 0 });
/** 0:42, 12:05 or 1:02:09. */
export function duration(ms: number): string {
  const all = Math.max(0, Math.round(ms / 1000));
  const two = (value: number): string => value.toLocaleString(locale(), { minimumIntegerDigits: 2, useGrouping: false });
  const plain = (value: number): string => value.toLocaleString(locale(), { useGrouping: false });
  const hours = Math.floor(all / 3600);
  const minutes = Math.floor(all / 60) % 60;
  return `${hours ? `${plain(hours)}:${two(minutes)}` : plain(minutes)}:${two(all % 60)}`;
}
export const clock = (at: number): string => new Date(at).toLocaleString(locale(), Date.now() - at < 72_000_000 && at < Date.now() + 72_000_000 ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
