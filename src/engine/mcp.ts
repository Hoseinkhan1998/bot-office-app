import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { problemsWith } from './check';
import { Shown } from './pages';
import { TOOLS, type ToolName } from './tools';

/** What one running agent may do. Throwing in `call` gives the agent the message as an error. */
export interface Caller {
  tools: ToolName[];
  call(name: ToolName, args: Record<string, unknown>): unknown;
  /** Hears about every call that was not accepted, so the log can explain it. */
  refused(name: string, why: string): void;
  /** The tool wanted a second connection with a token that is good for one only. From now on it has no office tools. */
  cutOff?(): void;
}

const LIMIT = 1_000_000;

/** The office tools as a local MCP server. Each running agent has its own random token. */
export class OfficeServer {
  private readonly callers = new Map<string, Caller>();
  /** Tokens that are good for one connection only, and the name that connection got; '' before it began. */
  private readonly bound = new Map<string, string>();
  private server: Server | null = null;
  url = '';

  async start(): Promise<void> {
    const server = createServer((request, response) => {
      this.handle(request, response).catch(() => { if (!response.headersSent) response.writeHead(400).end(); });
    });
    this.server = server;
    await new Promise<void>((done, fail) => {
      server.once('error', fail);
      server.listen(0, '127.0.0.1', done);
    });
    this.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  }

  /**
   * `once`: for a tool that writes its token into a file. The first connection takes it, and without the name given to that
   * connection, which stands nowhere, whoever finds the token can do nothing with it.
   */
  admit(caller: Caller, once = false): string {
    const token = randomBytes(32).toString('hex');
    this.callers.set(token, caller);
    if (once) this.bound.set(token, '');
    return token;
  }

  dismiss(token: string): void {
    this.callers.delete(token);
    this.bound.delete(token);
  }

  async stop(): Promise<void> {
    this.callers.clear();
    this.bound.clear();
    const server = this.server;
    this.server = null;
    if (!server) return;
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    // web pages must not reach this server, whatever name they give it
    if (request.headers.origin || request.headers.host !== new URL(this.url).host) return void response.writeHead(403).end();
    const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.authorization ?? '')?.[1] ?? '';
    const caller = this.callers.get(token);
    // before anybody has connected there is nothing to call yet
    if (!caller) return void response.writeHead(401).end();
    if (this.bound.get(token) && request.headers['mcp-session-id'] !== this.bound.get(token)) {
      caller.cutOff?.();
      return void response.writeHead(401).end();
    }
    if (request.url !== '/mcp') return void response.writeHead(404).end();
    if (request.method !== 'POST') return void response.writeHead(405, { allow: 'POST' }).end();
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      size += (chunk as Buffer).length;
      if (size > LIMIT) return void response.writeHead(413).end();
      chunks.push(chunk as Buffer);
    }
    const message = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { id?: unknown; method?: string; params?: Record<string, unknown> };
    if (message.id === undefined) return void response.writeHead(202).end();
    const head: Record<string, string> = { 'content-type': 'application/json' };
    if (this.bound.get(token) === '') {
      if (message.method === 'initialize') {
        const name = randomBytes(32).toString('hex');
        this.bound.set(token, name);
        head['mcp-session-id'] = name;
      } else if (message.method === 'tools/call') return void response.writeHead(401).end();
    }
    const answer = await this.answer(caller, message.method ?? '', message.params ?? {});
    response.writeHead(200, head).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, ...answer }));
  }

  private async answer(caller: Caller, method: string, params: Record<string, unknown>): Promise<object> {
    if (method === 'initialize') {
      return { result: { protocolVersion: params['protocolVersion'] ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'office', version: '1.0.0' } } };
    }
    if (method === 'ping') return { result: {} };
    if (method === 'tools/list') return { result: { tools: caller.tools.map((name) => TOOLS[name]) } };
    if (method !== 'tools/call') return { error: { code: -32601, message: 'Method not found' } };
    const name = params['name'] as ToolName;
    const say = (text: string, isError: boolean): object => {
      if (isError) caller.refused(String(name), text);
      return { result: { content: [{ type: 'text', text }], isError } };
    };
    if (!caller.tools.includes(name)) return say('You do not have this tool.', true);
    const args = (params['arguments'] ?? {}) as Record<string, unknown>;
    const problem = problemsWith(TOOLS[name].inputSchema, args);
    if (problem) return say(`Not accepted: ${problem}. Correct it and call ${name} again.`, true);
    try {
      const answer = await caller.call(name, args);
      if (!(answer instanceof Shown)) return say(JSON.stringify(answer), false);
      return { result: { content: [{ type: 'text', text: answer.text }, ...(answer.picture ? [{ type: 'image', data: answer.picture, mimeType: 'image/jpeg' }] : [])], isError: false } };
    } catch (error) {
      return say((error as Error).message, true);
    }
  }
}
