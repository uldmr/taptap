#!/usr/bin/env node
// taptap's MCP server: JSON-RPC over stdio for the agent, the local bridge on
// 127.0.0.1 for the extension. One process, no dependencies.
//
//   node mcp/server.mjs [--port 9370] [--quiet]
//
// The agent side is newline-delimited JSON-RPC, as MCP over stdio is. stdout is the
// protocol, so every log line goes to stderr.

import { homedir } from 'node:os';
import { join } from 'node:path';
import { createBridge } from './bridge.mjs';
import { makeTools } from './tools.mjs';
import { BRIDGE_PORT } from '../shared/protocol.js';

const argv = process.argv.slice(2);
const argOf = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const quiet = argv.includes('--quiet');
const port = Number(argOf('--port') || process.env.TAPTAP_BRIDGE_PORT || BRIDGE_PORT);
// Submissions are kept on disk so they survive a restart; --no-history turns it off.
const historyPath = argv.includes('--no-history')
  ? null
  : argOf('--history') || process.env.TAPTAP_HISTORY || join(homedir(), '.taptap', 'submissions.jsonl');
const log = (message) => {
  if (!quiet) process.stderr.write(`[taptap] ${message}\n`);
};

const bridge = await createBridge({ port, historyPath }).catch((err) => {
  log(`cannot listen on 127.0.0.1:${port} — ${err.message}`);
  log('another taptap bridge may already be running; pass --port <n> to use a different one');
  process.exit(1);
});
const tools = makeTools(bridge);
const toolByName = new Map(tools.map((tool) => [tool.name, tool]));

log(`bridge listening on ${bridge.url}`);
if (historyPath) log(`submission history: ${historyPath}`);
log('load taptap in chrome://extensions; it connects by itself within 30 seconds');

const send = (message) => {
  process.stdout.write(`${JSON.stringify(message)}\n`);
};

const ok = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

async function callTool(id, params) {
  const tool = toolByName.get(params?.name);
  if (!tool) return fail(id, -32602, `unknown tool: ${params?.name}`);
  try {
    const result = await tool.run(params?.arguments || {});
    ok(id, result);
  } catch (err) {
    ok(id, { isError: true, content: [{ type: 'text', text: String(err?.message || err) }] });
  }
}

async function handle(message) {
  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  if (method === 'initialize') {
    return ok(id, {
      protocolVersion: params?.protocolVersion || '2025-06-18',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'taptap', version: '0.1.0' },
      instructions: [
        'taptap lets the person point at elements on their own page and describe the change.',
        'Use `annotate` to switch the mode on, then `annotations_wait` to receive their Submit.',
        'The annotations are theirs: do not invent requests, and wait for them.',
      ].join(' '),
    });
  }
  if (isNotification) return; // initialized, cancelled, and friends need no answer

  if (method === 'tools/list') return ok(id, { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
  if (method === 'tools/call') return callTool(id, params);
  if (method === 'ping') return ok(id, {});
  if (method === 'resources/list') return ok(id, { resources: [] });
  if (method === 'prompts/list') return ok(id, { prompts: [] });
  if (method === 'logging/setLevel') return ok(id, {});

  return fail(id, -32601, `method not found: ${method}`);
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      fail(null, -32700, 'parse error');
      continue;
    }
    Promise.resolve(handle(message)).catch((err) => {
      if (message?.id !== undefined) fail(message.id, -32603, String(err?.message || err));
    });
  }
});

const shutdown = async () => {
  await bridge.close().catch(() => {});
  process.exit(0);
};
process.stdin.on('end', shutdown);
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
