// The MCP server as an agent sees it: JSON-RPC on stdio, with the extension played
// by plain HTTP calls. This is the whole loop without a browser.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import readline from 'node:readline';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

async function startServer() {
  const port = await freePort();
  // --no-history: a test must never read or write the person's own history file.
  const child = spawn(process.execPath, ['mcp/server.mjs', '--port', String(port), '--quiet', '--no-history'], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pending = new Map();
  let seq = 0;

  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message.id === undefined || message.id === null) return;
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    entry(message);
  });

  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  const request = (method, params) =>
    new Promise((resolve) => {
      const id = ++seq;
      pending.set(id, resolve);
      send({ jsonrpc: '2.0', id, method, params });
    });

  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${origin}/health`)).ok) break;
    } catch {}
    await sleep(50);
  }

  return {
    port,
    origin,
    request,
    post: (path, body) =>
      fetch(origin + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then((r) => r.json()),
    tool: (name, args = {}) => request('tools/call', { name, arguments: args }),
    stop: () =>
      new Promise((resolve) => {
        child.once('exit', resolve);
        child.stdin.end();
      }),
  };
}

const textOf = (response) => response.result?.content?.map((part) => part.text).join('\n') || '';

test('an MCP client can list the tools and call one', async () => {
  const server = await startServer();
  try {
    const init = await server.request('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    assert.equal(init.result.serverInfo.name, 'taptap');
    assert.ok(init.result.capabilities.tools);

    const list = await server.request('tools/list', {});
    const names = list.result.tools.map((tool) => tool.name).sort();
    assert.deepEqual(names, ['annotate', 'annotations_list', 'annotations_wait', 'bridge_status']);
    for (const tool of list.result.tools) {
      assert.ok(tool.description.length > 40, `${tool.name} needs a description an agent can act on`);
      assert.equal(tool.inputSchema.type, 'object');
    }

    const empty = await server.tool('annotations_list');
    assert.match(textOf(empty), /No Submits yet/);

    const unknown = await server.request('nothing/like/this', {});
    assert.equal(unknown.error.code, -32601);

    const badTool = await server.tool('nope');
    assert.equal(badTool.error.code, -32602);
  } finally {
    await server.stop();
  }
});

test('annotate reaches the extension and its answer comes back', async () => {
  const server = await startServer();
  try {
    await server.post('/hello', { ext: 'taptap', version: '0.1.0' });
    const call = server.tool('annotate', { url: 'https://example.com/checkout' });

    const poll = await (await fetch(`${server.origin}/poll?wait=3000`)).json();
    assert.equal(poll.commands.length, 1);
    const [command] = poll.commands;
    assert.equal(command.type, 'annotate');
    assert.equal(command.url, 'https://example.com/checkout');
    await server.post('/result', {
      id: command.id,
      ok: true,
      data: { tabId: 12, url: 'https://example.com/checkout', title: 'Checkout', active: true },
    });

    const answer = await call;
    assert.match(textOf(answer), /Annotation mode is on for https:\/\/example\.com\/checkout/);
    assert.match(textOf(answer), /annotations_wait/);
  } finally {
    await server.stop();
  }
});

test('annotations_wait returns the prompt of the next Submit', async () => {
  const server = await startServer();
  try {
    const call = server.tool('annotations_wait', { timeoutMs: 8000 });
    await sleep(150);
    await server.post('/events', {
      type: 'submitted',
      url: 'https://example.com/checkout',
      title: 'Checkout',
      count: 2,
      prompt: '# Page annotations — Checkout\n\n**Request:** make it red',
      payload: { annotations: [{ selector: '#q' }] },
    });

    const answer = await call;
    const text = textOf(answer);
    assert.match(text, /The person pressed Submit on "Checkout"/);
    assert.match(text, /with 2 annotations/);
    assert.match(text, /make it red/);

    const list = await server.tool('annotations_list');
    assert.match(textOf(list), /1\. https:\/\/example\.com\/checkout · 2 annotations/);
  } finally {
    await server.stop();
  }
});

test('a missing extension is reported, not hung on', async () => {
  const server = await startServer();
  try {
    const status = await server.tool('bridge_status');
    assert.match(textOf(status), /has not spoken to this bridge/);
    const call = await server.tool('annotate', { url: 'https://example.com/' });
    assert.equal(call.result.isError, true);
    assert.match(textOf(call), /has not connected/);
  } finally {
    await server.stop();
  }
});
