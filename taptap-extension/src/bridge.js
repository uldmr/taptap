// Service-worker side of the local bridge: a long-poll loop against
// http://127.0.0.1:<port>, plus the events the extension pushes back.
//
// It is deliberately dumb: this file knows HTTP and reconnection, while sw.js owns
// every chrome.* call. The bridge is off only if chrome.storage.local says so.

import { BRIDGE_HOST, BRIDGE_PORT, EVENT, POLL_WAIT_MS } from '../shared/protocol.js';

const CONFIG_KEY = 'taptap:bridge';

let config = { enabled: true, port: BRIDGE_PORT };
let connected = false;
let pumping = false;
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

async function post(path, body) {
  const res = await fetch(base() + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json().catch(() => ({}));
}

function setConnected(next) {
  if (connected === next) return;
  connected = next;
  handlers.onConnected?.(next);
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (connected || attempts < 4) {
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

/** Push an event to the bridge. Silent when the bridge is not there. */
export async function emit(type, data) {
  if (!config.enabled) return false;
  try {
    await post('/events', { type, ...data });
    return true;
  } catch {
    return false;
  }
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
  pump();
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
