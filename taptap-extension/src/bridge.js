// Service-worker side of the local bridge: a long-poll loop against
// http://127.0.0.1:<port>, plus the events the extension pushes back.
//
// It is deliberately dumb: this file knows HTTP and reconnection, while sw.js owns
// every chrome.* call. The bridge is off only if chrome.storage.local says so.

import { BRIDGE_HOST, BRIDGE_PORT, EVENT, POLL_WAIT_MS } from '../shared/protocol.js';

const CONFIG_KEY = 'taptap:bridge';
const OUTBOX_KEY = 'taptap:outbox'; // chrome.storage.session: submissions the bridge missed
const OUTBOX_LIMIT = 5;
const POST_TIMEOUT_MS = 5000;

let config = { enabled: true, port: BRIDGE_PORT };
let connected = false;
let everConnected = false;
let pumping = false;
let alive = false;
let attempts = 0;
let handlers = { onCommand: null, onConnected: null };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = () => `http://${BRIDGE_HOST}:${config.port}`;

export function bridgeConnected() {
  return connected;
}

export function bridgePort() {
  return config.port;
}

async function post(path, body, timeoutMs = POST_TIMEOUT_MS) {
  // A bridge that stops answering must not hang the reply to the page: the person
  // is waiting for a toast, and a hung POST would leave it spinning.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(base() + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`${path} answered ${res.status}`);
    return res.json().catch(() => ({}));
  } finally {
    clearTimeout(timer);
  }
}

function setConnected(next) {
  if (connected === next) return;
  connected = next;
  if (next) {
    everConnected = true;
    flushOutbox();
  }
  handlers.onConnected?.(next);
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (alive && (connected || attempts < 4)) {
      if (!config.enabled) return;
      try {
        const res = await fetch(`${base()}/poll?wait=${POLL_WAIT_MS}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`poll answered ${res.status}`);
        const { commands = [] } = await res.json();
        attempts = 0;
        setConnected(true);
        for (const command of commands) {
          try {
            const data = await handlers.onCommand?.(command);
            await post('/result', { id: command.id, ok: true, data: data ?? null });
          } catch (err) {
            await post('/result', { id: command.id, ok: false, error: String(err?.message || err) });
          }
        }
      } catch {
        setConnected(false);
        attempts += 1;
        // Four quick tries cover a bridge that is starting up; after that an alarm
        // restarts this loop, so a missing bridge costs one fetch every 30s.
        await sleep(Math.min(3000 * attempts, 12000));
      }
    }
  } finally {
    pumping = false;
  }
}

/** Push an event to the bridge. Null when the bridge is not there. */
export async function emit(type, data) {
  if (!config.enabled) return null;
  try {
    return (await post('/events', { type, ...data })) || { ok: true };
  } catch {
    return null;
  }
}

async function readOutbox() {
  try {
    const got = await chrome.storage.session.get(OUTBOX_KEY);
    return Array.isArray(got[OUTBOX_KEY]) ? got[OUTBOX_KEY] : [];
  } catch {
    return [];
  }
}

async function writeOutbox(list) {
  try {
    await chrome.storage.session.set({ [OUTBOX_KEY]: list.slice(-OUTBOX_LIMIT) });
  } catch {
    // Session storage can be gone after a browser restart; the clipboard still has it.
  }
}

/** Retry what the bridge missed while it was restarting. */
export async function flushOutbox() {
  const list = await readOutbox();
  if (!list.length) return 0;
  const left = [];
  for (const item of list) {
    const res = await emit(EVENT.submitted, item);
    if (!res) left.push(item);
  }
  await writeOutbox(left);
  return list.length - left.length;
}

/**
 * Hand a submission over, and never pretend it worked:
 *   { ok: true, taken: true }  an agent was waiting and has it
 *   { ok: true, taken: false } the bridge has it, the agent will pick it up
 *   { ok: false, queued: true } the bridge was there before and missed it — kept
 *   { ok: false, queued: false } no bridge at all
 */
export async function deliver(event) {
  const res = await emit(EVENT.submitted, event);
  if (res) return { ok: true, taken: !!res.taken };
  if (!everConnected) return { ok: false, queued: false };
  const list = await readOutbox();
  await writeOutbox([...list, event]);
  return { ok: false, queued: true };
}

async function readConfig() {
  try {
    const got = await chrome.storage.local.get(CONFIG_KEY);
    const saved = got[CONFIG_KEY] || {};
    config = {
      enabled: saved.enabled !== false,
      port: Number(saved.port) > 0 ? Number(saved.port) : BRIDGE_PORT,
    };
  } catch {
    config = { enabled: true, port: BRIDGE_PORT };
  }
}

/** Start (or restart) the loop. Safe to call on every wakeup. */
export async function startBridge(next) {
  if (next) handlers = { ...handlers, ...next };
  await readConfig();
  attempts = 0;
  if (!config.enabled) {
    setConnected(false);
    return;
  }
  alive = true;
  pump();
}

/** Stop polling. The service worker is killed by Chrome anyway; tests need this. */
export function stopBridge() {
  alive = false;
  setConnected(false);
}

/** A tab opened before the extension or a fresh page script: say who we are. */
export async function hello() {
  if (!config.enabled) return;
  try {
    await post('/hello', {
      ext: 'taptap',
      version: chrome.runtime.getManifest().version,
      port: config.port,
    });
    attempts = 0;
  } catch {
    // The bridge is not running; the poll loop will say the same thing.
  }
}

/** Re-emit a state event so the bridge always knows which tabs are in the mode. */
export async function announceState(tabs) {
  return emit(EVENT.state, { tabs });
}
