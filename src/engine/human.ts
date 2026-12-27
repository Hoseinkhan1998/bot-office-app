// Commands that always go to the CEO, whoever approves for others. With full access only those that pay do.
import type { HumanReason } from '../shared/engine-types';
import { unwrapShell } from '../shared/shell';

/** Where a program name can stand: at the start, after a separator, or inside quotes given to another shell. */
const AT = String.raw`(?:^|[\s;|&({"'\x60\\/])`;
const END = String.raw`(?=$|[\s;|&)}"'\x60])`;
const program = (names: string, rest = ''): RegExp => new RegExp(`${AT}(?:${names})(?:\\.exe|\\.cmd|\\.bat|\\.ps1)?${END}${rest}`, 'i');
/** Anything within the same command. */
const SAME = String.raw`[^\n;|&]*`;
const WORD = String.raw`${SAME}[\s"']`;
const REMOVE = 'rm|del|erase|rd|rmdir|ri|Remove-Item|unlink';

const LISTS: [HumanReason, RegExp[]][] = [
  ['hidden', [
    /(?:^|\s)-e(?:nc|ncodedcommand|c)?\s+[A-Za-z0-9+/=]{24,}/i, program('iex|Invoke-Expression'),
    /FromBase64String|base64\s+(?:-d|--decode|-D)\b/i, /\|\s*(?:ba|z|da)?sh\b/i, /\|\s*(?:powershell|pwsh|cmd|python3?|node)\b/i,
  ]],
  ['push', [program('git', `${WORD}(?:push|send-pack)${END}`), program('(?:hg|svn|jj)', `${WORD}(?:push|commit|git push)${END}`)]],
  ['publish', [
    program('npm|pnpm|yarn|bun|lerna|cargo|poetry|uv|flit|hatch|vsce|ovsx|dart|gem', `${WORD}(?:publish|unpublish|deprecate|dist-tag|push|yank)${END}`),
    program('twine', `${WORD}upload${END}`), program('dotnet|nuget', `${WORD}push${END}`), program('docker|podman', `${WORD}(?:push|login)${END}`),
    program('gh|glab', `${WORD}(?:create|merge|close|delete|edit|comment|upload|sync|api|run|enable|set)${END}`),
    program('vercel|netlify|firebase|wrangler|surge|heroku|flyctl|fly|railway|gh-pages|serverless|sls|cdk|pulumi|terraform|tofu|kubectl|helm|ansible-playbook|gcloud|aws|az|gsutil'),
    program('scp|sftp|rsync|ftp|ssh|Send-MailMessage'),
    new RegExp(`${AT}(?:curl|wget)(?:\\.exe)?${END}(?!${SAME}(?:localhost|127\\.0\\.0\\.1|\\[::1\\]))${SAME}\\s(?:-X\\s*["']?(?:POST|PUT|PATCH|DELETE)|--request[\\s=]["']?(?:POST|PUT|PATCH|DELETE)|-d|--data\\S*|--json|-F|--form\\S*|-T|--upload-file|--post-\\S+)`, 'i'),
    new RegExp(`${AT}(?:irm|iwr|Invoke-RestMethod|Invoke-WebRequest)${END}(?!${SAME}(?:localhost|127\\.0\\.0\\.1|\\[::1\\]))${SAME}\\s-(?:Method\\s+["']?(?:Post|Put|Patch|Delete)|Body|InFile|Form)`, 'i'),
  ]],
  ['pay', [program('stripe|paypal|braintree|square'), /\b(?:purchase|buy|checkout)-(?:\w+-)*(?:offering|instance|plan|domain|reservation|number)s?\b/i]],
  ['install', [
    program('npm|pnpm|yarn|bun', `(?:\\s+-\\S+)*\\s+(?:i|in|install|ci|add|update|up|upgrade|create|init\\s+[^-\\s]\\S*|dlx|link|rebuild|install-test|it)${END}`), new RegExp(`${AT}yarn(?:\\.cmd)?\\s*(?:$|[;|&])`, 'i'),
    program('npx|npm exec', `(?:${SAME}\\s(?:-y|--yes|-p|--package)\\b|\\s+(?:-\\S+\\s+)*(?:@[\\w.-]+/)?[\\w.-]+@)`), program('bunx|uvx'),
    program('pip|pip3|pipx|uv|poetry|pdm|conda|mamba|gem|bundle|composer|cargo|go|rustup|deno|dotnet|nuget|vcpkg|conan|brew|apt|apt-get|dnf|yum|pacman|apk|snap|winget|choco|scoop|playwright|dart|flutter|helm|code|py|python|python3', `${WORD}(?:install|add|get|require|sync|update|upgrade|restore|bootstrap|bundle|--install-extension)${END}`),
    program('msiexec|Install-Module|Install-Package|Install-Script|Add-AppxPackage|Install-WindowsFeature|Enable-WindowsOptionalFeature'), program('docker|podman', `${WORD}pull${END}`), program('git', `${WORD}clone${END}`),
  ]],
  ['delete', [
    program(REMOVE, `${SAME}\\s(?:-\\w*r\\w*|--recursive|/s)${END}`), program(REMOVE, `${SAME}[*?]`), new RegExp(`\\|\\s*(?:%|ForEach-Object)?\\s*\\{?\\s*(?:xargs\\s+(?:-\\S+\\s+)*)?(?:${REMOVE})${END}`, 'i'),
    program('find|fd', `${SAME}\\s(?:-delete|(?:-exec|-execdir|-x|-X)\\s+(?:rm|del|unlink))${END}`), program('rimraf|shred|sdelete'), program('robocopy', `${SAME}\\s/(?:mir|purge|move|mov)${END}`),
    program('git', `${WORD}(?:clean|reset${WORD}--hard|restore|checkout${WORD}(?:--|\\.|-f|--force)|branch${WORD}-D|stash${WORD}(?:drop|clear)|filter-branch|filter-repo)${END}`),
    /\b(?:rmtree|rmSync|removedirs|deleteTree|emptyDir(?:Sync)?)\b|\bfs(?:\.promises)?\.rm\(|Directory\]::Delete/i, program('Clear-RecycleBin'),
    /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b/i,
  ]],
  ['system', [
    program('reg', `\\s+(?:add|delete|import|copy|restore|load|unload)${END}`), program('regedit|regini|netsh|schtasks|bcdedit|diskpart|format|takeown|icacls|cacls|setx|shutdown|dism|powercfg|sudo|doas|runas|gsudo|systemctl|service|launchctl|crontab|chsh|visudo|useradd|usermod|passwd|mount|mkfs|vssadmin|wmic|cipher|subst'),
    program('sc', `\\s+(?:create|delete|config|start|stop)${END}`), program('net', `\\s+(?:user|localgroup|start|stop|share|use|accounts)${END}`),
    program('(?:New|Set|Start|Stop|Restart|Remove)-Service|(?:Register|Unregister|Set|New)-ScheduledTask\\w*|Set-ExecutionPolicy|(?:Restart|Stop|Rename)-Computer|\\w+-NetFirewall\\w+|(?:Add|Set|Remove)-MpPreference|(?:New|Set|Remove|Add)-Local\\w+|(?:Clear|Format|Initialize)-(?:Disk|Volume)|Set-Acl'),
    /SetEnvironmentVariable\s*\([^)]*(?:User|Machine)/i, /-Verb\s+["']?RunAs/i, /\b(?:New|Set|Remove|Clear)-Item(?:Property)?\b[^\n;|]*\b(?:HK(?:LM|CU|CR|U)|Registry)::?/i,
    program('taskkill|Stop-Process|pkill|killall'), program('git', `${WORD}--(?:global|system)${END}`), program('npm|pnpm', `${WORD}(?:set|config\\s+set)${END}`), program('wsl', `${WORD}(?:--install|--unregister|--shutdown)${END}`),
  ]],
];

/** Git's own folder as a part of a path, also by its short name; `.gitignore` and `.github` are others. */
const OWN = String.raw`(?:^|[\s;|&({"'\x60\\/=,>])(?:\.git|git~\d+)[. ]*(?::[$\w:]*)?(?=$|[\s;|&)}"'\x60\\/,<>])`;
const NAMED = String.raw`[^\s;|&<>]*`;
const WRITER = `(?:${REMOVE}|cp|copy|xcopy|robocopy|mv|move|ren|rename|ln|mklink|tee|touch|mkdir|md|install|chmod|dd|truncate|patch|Set-Content|Add-Content|Clear-Content|Out-File|New-Item|ni|Copy-Item|cpi|Move-Item|mi|Rename-Item|rni|Tee-Object|sc|ac)`;
/** Writing from inside another language or with an editor of lines. */
const CODE = /\b(?:sed|perl)\b[^\n;|&]*\s-\w*i|\bwrite\w*\s*\(|\bappend\w*\s*\(|\b(?:copy|cp|rename|move|symlink|link|mkdir|create)\w*\s*\(|\bopen\s*\([^)]*,\s*["'][wax]|::(?:Write|Append|Create|Copy|Move|Open)\w*/i;
/** Settings of Git that name a program or another file of settings. */
const RUNS = program('git', `${WORD}config${END}(?!${SAME}\\s--(?:get|list|show))${SAME}[\\s"'](?:(?:filter|alias|include|includeIf|credential|difftool|mergetool|browser|man|pager|gpg|submodule|trailer)\\.|(?:diff|merge)\\.\\S*(?:command|textconv|driver|external|tool)|core\\.(?:hooksPath|fsmonitor|sshCommand|editor|pager|askPass|gitProxy|attributesFile|worktree)|sequence\\.editor|remote\\.\\S*(?:uploadpack|receivepack|vcs)|\\S*\\.(?:cmd|program|helper))`);
const plainLine = new RegExp(`^\\s*(?:"[^"]*[\\\\/])?git(?:\\.exe)?"?\\s`, 'i');

/** A command that writes into Git's own folder, or gives Git a program to run. Best effort like everything here. */
function touchesGit(text: string): boolean {
  if (RUNS.test(text)) return true;
  const own = new RegExp(OWN, 'i');
  if (!own.test(text)) return false;
  if (new RegExp(`>{1,2}\\s*["']?(?:${NAMED}[\\\\/])?(?:\\.git|git~\\d+)[. ]*(?=$|[\\s"':\\\\/])`, 'i').test(text) || CODE.test(text)) return true;
  const parts = text.split(/[\n;|&]+/);
  const writes = new RegExp(`${AT}${WRITER}(?:\\.exe)?${END}`, 'i');
  if (parts.some((part) => own.test(part) && !plainLine.test(part) && writes.test(part))) return true;
  // the folder is entered or kept in a variable first, and written to by a shorter name
  const held = parts.some((part) => own.test(part) && new RegExp(`${AT}(?:cd|chdir|pushd|sl|Set-Location|Push-Location)${END}|^\\s*(?:\\$|set\\s+|export\\s+)?\\w+\\s*=`, 'i').test(part));
  return held && (writes.test(text) || />(?!\s*(?:&|\/dev\/null|\$null|nul\b))/i.test(text));
}

/** A shell started by its full path with one command, as Codex shows it. `cmd` is left out: it knows no single quotes. */
const CALL = /^(?:"[a-z]:[\\/][^"|&;<>$`%]*[\\/](?:powershell|pwsh|bash)(?:\.exe)?"|(?:[a-z]:)?[\\/][^\s"'|&;<>$`%]*[\\/](?:powershell|pwsh|bash)(?:\.exe)?)(?: +-(?:nologo|noprofile|noninteractive))* +-(?:command|c|lc) +(["'])(.+)\1$/is;
/** Outside quotes every shell gives these a meaning of its own. */
const LOOSE = /[|&;<>$`(){}@^%!#]/;
/** Options that start another program or write a file. Git also takes the beginning of a long option. */
const STARTS: Record<string, RegExp> = {
  rg: /^(?:--(?:pre|hostname-bin|search-zip)|-[a-z]*z)/i,
  git: /^(?:--(?:ext|text|op|ou)|-[a-z]*O)/,
};

/**
 * One single search and nothing else, so the words in its pattern are text and no programs.
 * Strict: whatever two shells could read in two ways is not taken for a search.
 */
function isSearch(command: string): boolean {
  let line = command.trim();
  const call = CALL.exec(line);
  if (call) {
    line = call[2]!;
    if (call[1] === '"') {
      if (/(?:^|[^\\])"/.test(line)) return false;
      line = line.replaceAll('\\"', '"');
    } else if (line.includes("'")) return false;
  }
  // a backslash before a quote ends the text in one shell and not in the other; PowerShell also takes curly quotes
  if (/[\u0000-\u001f\u007f\u2018-\u201f]|\\["']/.test(line)) return false;
  const words: string[] = [];
  let word: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const sign = line[i]!;
    if (sign === '"' || sign === "'") {
      const end = line.indexOf(sign, i + 1);
      if (end < 0) return false;
      const text = line.slice(i + 1, end);
      if (sign === '"' && /[$`]/.test(text)) return false;
      word = (word ?? '') + text;
      i = end;
    } else if (sign === ' ') {
      if (word !== null) words.push(word);
      word = null;
    } else if (LOOSE.test(sign)) return false;
    else word = (word ?? '') + sign;
  }
  if (word !== null) words.push(word);
  const [first = '', ...rest] = words;
  const program = first.toLowerCase().replace(/\.exe$/, '');
  if (program === 'git' && !['grep', 'log'].includes(rest.shift() ?? '')) return false;
  if (!['rg', 'grep', 'egrep', 'fgrep', 'findstr', 'select-string', 'sls', 'git'].includes(program)) return false;
  return !rest.some((one) => { const plain = one.replaceAll('\\', ''); return plain === '--%' || STARTS[program]?.test(plain); });
}

/** A command that pays or orders. That asks at every level. */
export const pays = (command: string): boolean => !isSearch(command) && [plain(command), plain(unwrapShell(command))].some((text) => LISTS.find(([reason]) => reason === 'pay')![1].some((test) => test.test(text)));

// a caret or a backtick inside a word, and a line break after one, say the same command in another way
const plain = (text: string): string => text.replace(/[\^`]\r?\n/g, ' ').replace(/(\w)[\^`](?=\w)/g, '$1').replace(/\\\r?\n/g, ' ');

/** More files than this in one command count as many. */
const MANY = 4;

/**
 * Why only the CEO may allow this command, or null. Best effort: a program can still do
 * any of this itself, and then only the tool's own sandbox and the approval stand in the way.
 */
export function humanOnly(command: string): HumanReason | null {
  if (isSearch(command)) return null;
  for (const text of [plain(command), plain(unwrapShell(command))]) {
    for (const [reason, tests] of LISTS) if (tests.some((test) => test.test(text))) return reason;
    if (touchesGit(text)) return 'git';
    for (const part of text.split(/[\n;|&]+/)) {
      if (new RegExp(`^\\s*(?:${REMOVE})${END}`, 'i').test(part) && part.split(/[\s,]+/).filter((word) => word && !/^[-/]\w+$/.test(word)).length - 1 > MANY) return 'delete';
    }
  }
  return null;
}
