/** `powershell.exe -Command '...'` and friends: only the inner command matters. */
export function unwrapShell(command: string): string {
  const match = /^\s*"?[^"]*?(?:powershell|pwsh|cmd|bash|sh)(?:\.exe)?"?\s+(?:-\w+\s+(?:Bypass\s+)?)*?(?:-Command|-c|-lc|\/c|\/d \/s \/c)\s+([\s\S]+)$/i.exec(command);
  const inner = (match?.[1] ?? command).trim();
  const quote = inner[0];
  return (quote === '"' || quote === "'") && inner.endsWith(quote) && inner.length > 1 && match ? inner.slice(1, -1) : inner;
}
