// The bridge on its own: the long-poll the extension uses, the commands queued for
// it, and the submissions coming back.

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createBridge } from './bridge.mjs';

const post = (bridge, path, body) =>
  fetch(bridge.url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then((r) => r.json());

const submit = (bridge, prompt, extra = {}) =>
  post(bridge, '/events', {
    type: 'submitted',
    prompt,
    count: 1,
    url: 'https://example.com/checkout',
    title: 'Checkout',
    payload: { annotations: [] },
    ...extra,
  });

test('the health route says whether the extension has spoken', async () => {
  const bridge = await createBridge();
  try {
    let health = await (await fetch(`${bridge.url}/health`)).json();
    assert.equal(health.connected, false);

    await post(bridge, '/hello', { ext: 'taptap', version: '0.1.0' });
    health = await (await fetch(`${bridge.url}/health`)).json();
    assert.equal(health.connected, true);
    assert.equal(health.version, '0.1.0');
  } finally {
    await bridge.close();
  }
});

test('a command waits for the extension poll and resolves with its answer', async () => {
  const bridge = await createBridge();
  try {
    const pending = bridge.command('annotate', { url: 'https://example.com/a' }, 5000);

    const poll = await (await fetch(`${bridge.url}/poll?wait=2000`)).json();
    assert.equal(poll.commands.length, 1);
    const [command] = poll.commands;
    assert.equal(command.type, 'annotate');
    assert.equal(command.url, 'https://example.com/a');

    await post(bridge, '/result', { id: command.id, ok: true, data: { tabId: 7, url: 'https://example.com/a' } });
    assert.deepEqual(await pending, { tabId: 7, url: 'https://example.com/a' });
  } finally {
    await bridge.close();
  }
});

test('a failed command rejects with the extension reason', async () => {
  const bridge = await createBridge();
  try {
    const pending = bridge.command('annotate', { url: 'chrome://settings' }, 5000);
    const settled = pending.then(
      () => null,
      (err) => err,
    );
    const [command] = (await (await fetch(`${bridge.url}/poll?wait=2000`)).json()).commands;
    await post(bridge, '/result', { id: command.id, ok: false, error: 'only http and https pages can be annotated' });
    assert.match(String((await settled)?.message), /only http and https/);
  } finally {
    await bridge.close();
  }
});

test('an unanswered command times out with a message about Chrome', async () => {
  const bridge = await createBridge();
  try {
    await post(bridge, '/hello', { ext: 'taptap', version: '0.1.0' }); // the extension is there...
    await assert.rejects(bridge.command('status', {}, 300), /did not answer "status"/); // ...but silent
  } finally {
    await bridge.close();
  }
});

test('a command is refused at once when the extension never connected', async () => {
  const bridge = await createBridge();
  try {
    await assert.rejects(bridge.command('status', {}, 50), /has not connected/);
  } finally {
    await bridge.close();
  }
});

test('a submit that arrives while nobody waits is kept and delivered once', async () => {
  const bridge = await createBridge();
  try {
    await submit(bridge, '# Page annotations\n\n**Request:** make it red', { count: 2 });
    const first = await bridge.nextSubmission(300);
    assert.equal(first.count, 2);
    assert.match(first.prompt, /make it red/);
    assert.equal(bridge.submissions().length, 1);
    await assert.rejects(bridge.nextSubmission(200), /nobody pressed Submit/);
  } finally {
    await bridge.close();
  }
});

test('a submit that arrives later wakes a waiter', async () => {
  const bridge = await createBridge();
  try {
    const waiting = bridge.nextSubmission(5000);
    await submit(bridge, 'do the thing');
    const result = await waiting;
    assert.equal(result.url, 'https://example.com/checkout');
    assert.equal(result.title, 'Checkout');
  } finally {
    await bridge.close();
  }
});

test('the bridge says whether an agent took the submission', async () => {
  const bridge = await createBridge();
  try {
    // Order matters: a buffered submission would satisfy the next wait.
    const waiting = bridge.nextSubmission(3000);
    const taken = await submit(bridge, 'an agent is waiting');
    assert.equal(taken.taken, true);
    assert.match((await waiting).prompt, /an agent is waiting/);

    const buffered = await submit(bridge, 'nobody is waiting');
    assert.equal(buffered.taken, false);
  } finally {
    await bridge.close();
  }
});

test('an empty or missing prompt is not a submission', async () => {
  const bridge = await createBridge();
  try {
    await post(bridge, '/events', { type: 'submitted', prompt: '   ' });
    await post(bridge, '/events', { type: 'state', tabs: [] });
    assert.equal(bridge.submissions().length, 0);
  } finally {
    await bridge.close();
  }
});

test('a command can be sent over plain HTTP, and submissions read back', async () => {
  const bridge = await createBridge();
  try {
    await post(bridge, '/hello', { ext: 'taptap', version: '0.1.0' });

    const command = post(bridge, '/command', { type: 'annotate', url: 'https://example.com/x' });
    const [sent] = (await (await fetch(`${bridge.url}/poll?wait=2000`)).json()).commands;
    assert.equal(sent.type, 'annotate');
    assert.equal(sent.url, 'https://example.com/x');
    await post(bridge, '/result', { id: sent.id, ok: true, data: { tabId: 3, url: 'https://example.com/x' } });
    assert.equal((await command).data.tabId, 3);

    await submit(bridge, '**Request:** hello from the page');
    const listed = await (await fetch(`${bridge.url}/submissions`)).json();
    assert.equal(listed.submissions.length, 1);
    assert.match(listed.submissions[0].prompt, /hello from the page/);
  } finally {
    await bridge.close();
  }
});

test('submissions are kept on disk and come back after a restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'taptap-history-'));
  const file = join(dir, 'submissions.jsonl');
  try {
    const first = await createBridge({ historyPath: file });
    await submit(first, '**Request:** first change');
    await submit(first, '**Request:** second change');
    await first.close();

    const onDisk = (await readFile(file, 'utf8')).trim().split('\n');
    assert.equal(onDisk.length, 2);

    const again = await createBridge({ historyPath: file });
    const list = again.submissions();
    assert.equal(list.length, 2);
    assert.match(list[0].prompt, /first change/);
    assert.match(list[1].prompt, /second change/);
    await again.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the poll answers at once when there is nothing to wait for', async () => {
  const bridge = await createBridge();
  try {
    const started = Date.now();
    const poll = await (await fetch(`${bridge.url}/poll?wait=0`)).json();
    assert.deepEqual(poll.commands, []);
    assert.ok(Date.now() - started < 1000);
  } finally {
    await bridge.close();
  }
});
