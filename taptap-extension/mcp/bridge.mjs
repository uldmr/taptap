// The bridge an MCP client talks to: an HTTP server on 127.0.0.1 that the taptap
// extension long-polls, plus the queue and the submission history that tools use.
//
// One browser, one extension, one bridge. Everything stays in this machine.

import http from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

function json(res, code, body) {
  const text = JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
    // Extension service workers have host permission for 127.0.0.1, but a plain
    // page or a curl from the same machine should be able to look too.
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  });
  res.end(text);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}

/**
 * @param {{port?: number, host?: string, historyLimit?: number}} options
 */
export async function createBridge({ port = 0, host = '127.0.0.1', historyLimit = 200, historyPath = null } = {}) {
  const state = {
    version: '',
    lastSeen: 0,
    helloAt: 0,
    queue: [],
    pending: new Map(), // command id -> {resolve, reject, timer}
    waiters: [], // people waiting for a Submit
    undelivered: [], // submits that arrived before anybody asked
    history: [],
    seq: 0,
    polls: 0,
  };

  // A submission outlives the process: the file is the record an agent or a person
  // can come back to after the bridge was restarted.
  let history = [];
  if (historyPath) {
    try {
      const raw = await readFile(historyPath, 'utf8');
      history = raw
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          try {
            return JSON.parse(line);
          } catch {
            return null;
          }
        })
        .filter(Boolean)
        .slice(-historyLimit);
    } catch {
      history = [];
    }
  }

  const saveHistory = async () => {
    if (!historyPath) return;
    try {
      await mkdir(dirname(historyPath), { recursive: true });
      await writeFile(historyPath, history.map((entry) => JSON.stringify(entry)).join('\n') + '\n', 'utf8');
    } catch {
      // Losing the file must never lose the submission that is already in memory.
    }
  };

  const waitersForPoll = new Set();

  let firstContact;
  const contact = new Promise((resolve) => {
    firstContact = resolve;
  });

  const touch = () => {
    state.lastSeen = Date.now();
    firstContact();
  };

  const flushPolls = () => {
    if (!state.queue.length) return;
    for (const reply of [...waitersForPoll]) reply();
  };

  /** True when a tool was waiting and took it right now, false when it was buffered. */
  const addSubmission = (data) => {
    history.push(data);
    if (history.length > historyLimit) history.shift();
    state.history = history;
    saveHistory();
    const waiter = state.waiters.shift();
    if (waiter) {
      clearTimeout(waiter.timer);
      waiter.resolve(data);
      return true;
    }
    state.undelivered.push(data);
    return false;
  };

  const bridge = {
    url: '',
    port: 0,
    connected: () => false,
    command: () => Promise.reject(new Error('not started')),
  };
  bridge.command = async (type, params = {}, timeoutMs = 35000) => {
    if (!state.lastSeen) {
      await Promise.race([contact, new Promise((r) => setTimeout(r, Math.min(4000, timeoutMs)))]);
      if (!state.lastSeen) {
        throw new Error(`the taptap extension has not connected to ${bridge.url} — open Chrome with taptap loaded`);
      }
    }
    const id = `c${++state.seq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        state.pending.delete(id);
        reject(
          new Error(
            `the taptap extension did not answer "${type}" in ${Math.round(timeoutMs / 1000)}s — is Chrome open with taptap enabled?`,
          ),
        );
      }, timeoutMs);
      state.pending.set(id, { resolve, reject, timer });
      state.queue.push({ id, type, ...params });
      flushPolls();
    });
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${host}`);
    const route = `${req.method} ${url.pathname}`;

    if (req.method === 'OPTIONS') return json(res, 204, {});

    if (route === 'POST /hello') {
      const body = await readBody(req);
      touch();
      state.helloAt = Date.now();
      state.version = String(body.version || '');
      return json(res, 200, { ok: true, bridge: 'taptap', version: 1 });
    }

    if (route === 'GET /health' || route === 'GET /status') {
      return json(res, 200, {
        ok: true,
        connected: Date.now() - state.lastSeen < 60000,
        version: state.version,
        lastSeen: state.lastSeen,
        polls: state.polls,
        queued: state.queue.length,
        undelivered: state.undelivered.length,
      });
    }

    if (route === 'GET /submissions') {
      // Local debugging: what the extension has handed over, newest last.
      return json(res, 200, { submissions: state.history });
    }

    if (route === 'POST /command') {
      const body = await readBody(req);
      const { type, params, ...rest } = body;
      try {
        const data = await bridge.command(String(type || ''), params || rest, 20000);
        return json(res, 200, { ok: true, data });
      } catch (err) {
        return json(res, 200, { ok: false, error: String(err?.message || err) });
      }
    }

    if (route === 'GET /poll') {
      const wait = Math.min(Math.max(Number(url.searchParams.get('wait')) || 0, 0), 60000);
      touch();
      state.polls += 1;
      if (state.queue.length || !wait) return json(res, 200, { commands: state.queue.splice(0) });

      // Hold the poll open until a command appears or the wait is over: this is how
      // the extension hears about an agent's request without any socket of its own.
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        waitersForPoll.delete(finish);
        clearTimeout(timer);
        json(res, 200, { commands: state.queue.splice(0) });
      };
      const timer = setTimeout(finish, wait);
      waitersForPoll.add(finish);
      req.on('close', () => {
        done = true;
        waitersForPoll.delete(finish);
        clearTimeout(timer);
      });
      return;
    }

    if (route === 'POST /result') {
      const body = await readBody(req);
      touch();
      const entry = state.pending.get(body.id);
      if (!entry) return json(res, 200, { ok: false, reason: 'no such command' });
      state.pending.delete(body.id);
      clearTimeout(entry.timer);
      if (body.ok) entry.resolve(body.data ?? null);
      else entry.reject(new Error(String(body.error || 'the extension failed the command')));
      return json(res, 200, { ok: true });
    }

    if (route === 'POST /events') {
      const body = await readBody(req);
      touch();
      let taken = false;
      if (body.type === 'submitted' && typeof body.prompt === 'string' && body.prompt.trim()) {
        taken = addSubmission({
          url: String(body.url || ''),
          title: String(body.title || ''),
          prompt: body.prompt,
          payload: body.payload || null,
          count: Number(body.count) || 0,
          at: Number(body.at) || Date.now(),
        });
      }
      // `taken` tells the extension whether an agent was waiting right now.
      return json(res, 200, { ok: true, taken });
    }

    return json(res, 404, { ok: false, reason: 'no such route' });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;

  bridge.url = `http://${host}:${actualPort}`;
  bridge.port = actualPort;
  bridge.connected = () => Date.now() - state.lastSeen < 60000;

  return {
    get url() {
      return bridge.url;
    },
    get port() {
      return bridge.port;
    },

    /** True when the extension has spoken to the bridge in the last minute. */
    connected() {
      return bridge.connected();
    },

    version() {
      return state.version;
    },

    /** Send one command to the extension and wait for its answer. */
    command(type, params = {}, timeoutMs = 35000) {
      return bridge.command(type, params, timeoutMs);
    },

    /** Resolve with the next Submit, or with one that already arrived. */
    nextSubmission(timeoutMs = 300000) {
      if (state.undelivered.length) return Promise.resolve(state.undelivered.shift());
      return new Promise((resolve, reject) => {
        const waiter = { resolve, reject, timer: null };
        waiter.timer = setTimeout(() => {
          state.waiters = state.waiters.filter((w) => w !== waiter);
          reject(new Error(`nobody pressed Submit in ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
        state.waiters.push(waiter);
      });
    },

    submissions() {
      return history.slice();
    },

    historyPath() {
      return historyPath;
    },

    /** Only for tests: pretend the extension said something. */
    injectSubmission(data) {
      addSubmission({ at: Date.now(), count: 1, payload: null, ...data });
    },

    async close() {
      await saveHistory();
      for (const reply of [...waitersForPoll]) reply();
      for (const entry of state.pending.values()) clearTimeout(entry.timer);
      state.pending.clear();
      for (const waiter of state.waiters) clearTimeout(waiter.timer);
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
