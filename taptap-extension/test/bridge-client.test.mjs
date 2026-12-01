// The extension's side of a submission: did it reach the bridge, did an agent take
// it, and what happens when the bridge is not there.

import assert from 'node:assert/strict';
import test from 'node:test';

// --- stand-ins --------------------------------------------------------------

function fakeChrome() {
  const session = {};
  return {
    session,
    api: {
      storage: {
        local: { get: async () => ({ 'taptap:bridge': { enabled: true, port: 9370 } }), set: async () => {} },
        session: {
          get: async (key) => ({ [key]: session[key] }),
          set: async (obj) => Object.assign(session, obj),
        },
      },
    },
  };
}

/** A fetch that answers /poll with an empty long poll and /events from `answer`. */
function fakeFetch(answer) {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), body: options.body ? JSON.parse(options.body) : null });
    if (String(url).includes('/poll')) {
      await new Promise((r) => setTimeout(r, 5));
      return { ok: true, json: async () => ({ commands: [] }) };
    }
    const verdict = answer();
    if (verdict === 'down') throw new Error('ECONNREFUSED');
    return { ok: true, json: async () => verdict };
  };
  return calls;
}

let version = 0;
async function load(module) {
  return import(`../src/${module}?v=${++version}`);
}

const SUBMISSION = {
  tabId: 1,
  url: 'https://example.com/',
  title: 'Example',
  prompt: '# Page annotations\n\n**Request:** red',
  count: 1,
};

// --- cases ------------------------------------------------------------------

test('an agent that is waiting takes the submission', async () => {
  const chrome = fakeChrome();
  globalThis.chrome = chrome.api;
  fakeFetch(() => ({ ok: true, taken: true }));
  const { deliver, startBridge } = await load('bridge.js');

  const result = await deliver(SUBMISSION);
  assert.deepEqual(result, { ok: true, taken: true });
  assert.deepEqual(chrome.session['taptap:outbox'], undefined, 'nothing to keep');
});

test('a submission nobody waits for is still the bridge’s problem, not the outbox', async () => {
  const chrome = fakeChrome();
  globalThis.chrome = chrome.api;
  fakeFetch(() => ({ ok: true, taken: false }));
  const { deliver } = await load('bridge.js');

  assert.deepEqual(await deliver(SUBMISSION), { ok: true, taken: false });
  assert.equal(chrome.session['taptap:outbox'], undefined);
});

test('with no bridge ever seen, the submission is not kept', async () => {
  const chrome = fakeChrome();
  globalThis.chrome = chrome.api;
  fakeFetch(() => 'down');
  const { deliver } = await load('bridge.js');

  assert.deepEqual(await deliver(SUBMISSION), { ok: false, queued: false });
  assert.equal(chrome.session['taptap:outbox'], undefined);
});

test('a bridge that was there and then went away keeps the submission', async () => {
  const chrome = fakeChrome();
  globalThis.chrome = chrome.api;
  let answer = { ok: true, taken: true };
  fakeFetch(() => answer);
  const { deliver, startBridge, stopBridge } = await load('bridge.js');

  await startBridge({ onCommand: async () => null, onConnected: () => {} });
  await new Promise((r) => setTimeout(r, 40)); // one poll answers: the bridge is alive
  try {
    assert.deepEqual(await deliver(SUBMISSION), { ok: true, taken: true });

    answer = 'down';
    assert.deepEqual(await deliver({ ...SUBMISSION, prompt: 'second' }), { ok: false, queued: true });
    const outbox = chrome.session['taptap:outbox'];
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].prompt, 'second');
  } finally {
    stopBridge();
  }
});

test('the outbox is flushed when the bridge comes back, oldest first', async () => {
  const chrome = fakeChrome();
  globalThis.chrome = chrome.api;
  let answer = { ok: true, taken: true };
  fakeFetch(() => answer);
  const { deliver, flushOutbox, startBridge, stopBridge } = await load('bridge.js');

  await startBridge({ onCommand: async () => null, onConnected: () => {} });
  await new Promise((r) => setTimeout(r, 40));
  try {
    answer = 'down';
    await deliver({ ...SUBMISSION, prompt: 'first' });
    await deliver({ ...SUBMISSION, prompt: 'second' });
    assert.equal(chrome.session['taptap:outbox'].length, 2);

    answer = { ok: true, taken: false };
    assert.equal(await flushOutbox(), 2);
    assert.equal(chrome.session['taptap:outbox'].length, 0);
  } finally {
    stopBridge();
  }
});

test('the outbox keeps the last five', async () => {
  const chrome = fakeChrome();
  globalThis.chrome = chrome.api;
  let answer = { ok: true, taken: true };
  fakeFetch(() => answer);
  const { deliver, startBridge, stopBridge } = await load('bridge.js');

  await startBridge({ onCommand: async () => null, onConnected: () => {} });
  await new Promise((r) => setTimeout(r, 40));
  try {
    answer = 'down';
    for (let i = 1; i <= 7; i++) await deliver({ ...SUBMISSION, prompt: `p${i}` });

    const outbox = chrome.session['taptap:outbox'];
    assert.equal(outbox.length, 5);
    assert.deepEqual(
      outbox.map((item) => item.prompt),
      ['p3', 'p4', 'p5', 'p6', 'p7'],
    );
  } finally {
    stopBridge();
  }
});
