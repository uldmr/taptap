// Service worker: owns the per-tab "annotation mode is on" flag, the toolbar action,
// and the local bridge an MCP server talks to.

import { announceState, bridgeConnected, deliver, hello, startBridge } from './bridge.js';
import { installProbe } from './content/stack.js';
import { CMD } from '../shared/protocol.js';

const ACTIVE_KEY = 'taptap:active-tabs'; // chrome.storage.session: { [tabId]: true }
const GROUP_KEY = 'taptap:agent-group';
const HISTORY_KEY = 'taptap:submissions'; // chrome.storage.local: the last submissions
const HISTORY_LIMIT = 200;
const BRAND = '#38BDF8';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function readActive() {
  const got = await chrome.storage.session.get(ACTIVE_KEY);
  return got[ACTIVE_KEY] || {};
}

async function writeActive(map) {
  await chrome.storage.session.set({ [ACTIVE_KEY]: map });
}

async function paint(tabId, on) {
  await chrome.action.setBadgeText({ tabId, text: on ? 'ON' : '' });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: BRAND });
  await chrome.action.setBadgeTextColor?.({ tabId, color: '#0D0D0D' });
  await chrome.action.setTitle({
    tabId,
    title: on ? 'Stop annotating (Alt+A)' : 'Annotate this page (Alt+A)',
  });
}

async function setActive(tabId, on) {
  const map = await readActive();
  if (on) map[tabId] = true;
  else delete map[tabId];
  await writeActive(map);
  await paint(tabId, on);
  // A page that is switched on later still has to know whether an agent waits.
  if (on) chrome.tabs.sendMessage(tabId, { type: 'taptap:bridge', connected: bridgeConnected() }).catch(() => {});
  announce();
}

/** Tell the page to switch modes. False when no page script answers (chrome://, store, PDF). */
async function tell(tabId, on, extra = {}) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'taptap:set-active', active: on, ...extra });
    return true;
  } catch {
    return false;
  }
}

/** Is the page script there at all? Used while a tab is still loading. */
async function present(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'taptap:ping' });
    return true;
  } catch {
    return false;
  }
}

/** The tabs in annotation mode, as the bridge and the HUD see them. */
async function activeTabs() {
  const map = await readActive();
  const out = [];
  for (const key of Object.keys(map)) {
    const tab = await chrome.tabs.get(Number(key)).catch(() => null);
    if (!tab) continue;
    out.push({ tabId: tab.id, url: tab.url || '', title: tab.title || '', active: !!tab.active });
  }
  return out;
}

/** Keep what was submitted, so the history page and a restart do not lose it. */
async function appendSubmission(record) {
  try {
    const got = await chrome.storage.local.get(HISTORY_KEY);
    const list = Array.isArray(got[HISTORY_KEY]) ? got[HISTORY_KEY] : [];
    list.push(record);
    await chrome.storage.local.set({ [HISTORY_KEY]: list.slice(-HISTORY_LIMIT) });
  } catch {
    // A full disk must not stop the submission from reaching the agent.
  }
}

async function announce() {
  if (bridgeConnected()) await announceState(await activeTabs());
}

/**
 * Put the page script into a tab that has none: a page opened before the
 * extension was installed or reloaded never runs the declared content script,
 * and Chrome does not go back and inject it. Injecting on the first tap is what
 * makes the toolbar button work on that tab instead of asking for a reload.
 */
async function revive(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    return true;
  } catch (err) {
    console.warn('[taptap] cannot inject the page script:', err?.message || err);
    return false;
  }
}

/** True when the page script is present and was told to switch modes. */
async function reach(tabId, on) {
  if (await tell(tabId, on)) return true;
  if (!(await revive(tabId))) return false;
  // The script is there now; the second call is the one that counts.
  return tell(tabId, on);
}

async function toggle(tab) {
  if (!tab?.id || !/^https?:/.test(tab.url || '')) {
    await flashUnavailable(tab?.id, 'Only http and https pages can be annotated');
    return;
  }
  const map = await readActive();
  const on = !map[tab.id];
  if (on && !(await reach(tab.id, true))) {
    await flashUnavailable(tab.id, 'This page blocks scripts — taptap cannot run here');
    return;
  }
  await setActive(tab.id, on);
  if (!on) await tell(tab.id, false);
}

/** A short "!" badge when the page cannot run the annotation script. */
async function flashUnavailable(tabId, reason = 'Taptap cannot run on this page') {
  if (!tabId) return;
  console.warn('[taptap]', reason, 'tab', tabId);
  await chrome.action.setBadgeText({ tabId, text: '!' });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: '#F87171' });
  await chrome.action.setBadgeTextColor?.({ tabId, color: '#0D0D0D' });
  await chrome.action.setTitle({ tabId, title: reason });
  setTimeout(() => {
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
    chrome.action
      .setTitle({ tabId, title: 'Annotate this page (Alt+A)' })
      .catch(() => {});
  }, 2500);
}

chrome.action.onClicked.addListener((tab) => {
  toggle(tab);
});

// --- the local bridge -------------------------------------------------------

/** Put a new tab in one reusable "Agent" group, the way bopbop does it. */
async function groupTab(tabId) {
  try {
    const got = await chrome.storage.session.get(GROUP_KEY);
    const groupId = got[GROUP_KEY];
    const id = await chrome.tabs.group(groupId ? { tabIds: [tabId], groupId } : { tabIds: [tabId] });
    await chrome.storage.session.set({ [GROUP_KEY]: id });
    await chrome.tabGroups.update(id, { title: 'Agent', color: 'cyan' });
  } catch {
    // Grouping is a courtesy: a browser without tab groups still annotates.
  }
}

/** Wait for a page script on a tab that may still be loading, then switch the mode on. */
async function reachWhenReady(tabId, timeoutMs = 15000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await present(tabId)) return true;
    if (await revive(tabId) && (await present(tabId))) return true;
    await sleep(500);
  }
  return false;
}

async function bridgeStatus() {
  return {
    connected: bridgeConnected(),
    version: chrome.runtime.getManifest().version,
    tabs: await activeTabs(),
  };
}

/** `annotate`: an agent asks for a page to be annotated by the person in front of it. */
async function annotateTab(cmd) {
  let tab = null;
  if (cmd.tabId) tab = await chrome.tabs.get(Number(cmd.tabId)).catch(() => null);
  if (!tab && cmd.url) {
    const url = String(cmd.url);
    const tabs = await chrome.tabs.query({});
    tab = tabs.find((t) => t.url === url) || tabs.find((t) => t.url && t.url.startsWith(url)) || null;
  }
  if (!tab && cmd.url) {
    tab = await chrome.tabs.create({ url: String(cmd.url), active: true });
    if (cmd.group !== false) await groupTab(tab.id);
  }
  if (!tab?.id) throw new Error('pass a url or a tabId');
  if (!/^https?:/.test(tab.url || cmd.url || '')) throw new Error('only http and https pages can be annotated');

  const ready = await reachWhenReady(tab.id);
  if (!ready) throw new Error('the page did not accept the annotation script');
  await tell(tab.id, true, { by: 'agent' });
  await setActive(tab.id, true);
  await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  const fresh = await chrome.tabs.get(tab.id);
  return { tabId: tab.id, url: fresh.url || '', title: fresh.title || '', active: true };
}

async function stopTab(cmd) {
  const tabId = Number(cmd.tabId);
  if (!tabId) throw new Error('pass a tabId');
  await tell(tabId, false);
  await setActive(tabId, false);
  return { tabId, active: false };
}

async function runCommand(cmd) {
  if (cmd?.type === CMD.annotate) return annotateTab(cmd);
  if (cmd?.type === CMD.status) return bridgeStatus();
  if (cmd?.type === CMD.stop) return stopTab(cmd);
  throw new Error(`unknown command: ${cmd?.type}`);
}

/** Tell every page in the mode whether an agent is attached, so the HUD can say so. */
async function tellBridgeState(connected) {
  const tabs = await activeTabs();
  for (const tab of tabs) {
    chrome.tabs.sendMessage(tab.tabId, { type: 'taptap:bridge', connected }).catch(() => {});
  }
}

startBridge({
  onCommand: runCommand,
  onConnected: (connected) => {
    tellBridgeState(connected);
    if (connected) {
      hello();
      announce();
    }
  },
});

chrome.alarms.create('taptap:bridge', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'taptap:bridge') startBridge();
});
chrome.runtime.onInstalled.addListener(() => {
  startBridge();
  hello();
});
chrome.runtime.onStartup.addListener(() => {
  startBridge();
  hello();
});

// The toolbar handler is also reachable from the service worker's console and
// from the end-to-end test, which cannot press a toolbar button.
globalThis.__taptapToggle = toggle;
globalThis.__taptapBridge = { status: bridgeStatus, annotate: annotateTab, start: startBridge, run: runCommand };

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-annotations') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) toggle(tab);
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const tabId = sender?.tab?.id;
  if (!tabId) return;

  if (msg?.type === 'taptap:ping') {
    reply({ ok: true });
    return;
  }
  if (msg?.type === 'taptap:hello') {
    readActive().then((map) => reply({ active: !!map[tabId], bridge: bridgeConnected() }));
    return true;
  }
  if (msg?.type === 'taptap:probe-ready') {
    // Component names live on page-world wrappers; only a MAIN-world script can read them.
    injectProbe(tabId).then((ok) => reply({ ok }));
    return true;
  }
  if (msg?.type === 'taptap:deactivate') {
    setActive(tabId, false).then(() => reply({ ok: true }));
    return true;
  }
  if (msg?.type === 'taptap:activate') {
    setActive(tabId, true).then(() => reply({ ok: true }));
    return true;
  }
  if (msg?.type === 'taptap:open-history') {
    chrome.tabs
      .create({ url: chrome.runtime.getURL('history.html') })
      .then(() => reply({ ok: true }))
      .catch(() => reply({ ok: false }));
    return true;
  }
  if (msg?.type === 'taptap:submitted') {
    // The person pressed Submit: this is the hand-off an agent is waiting for, and
    // the page gets the honest outcome — taken, buffered, kept, or no bridge at all.
    const tab = sender.tab || {};
    const record = {
      tabId,
      url: tab.url || msg.url || '',
      title: tab.title || msg.title || '',
      prompt: msg.prompt || '',
      payload: msg.payload || null,
      count: msg.count || 0,
      at: Date.now(),
    };
    Promise.all([deliver(record), appendSubmission(record)])
      .then(([result]) => reply(result))
      .catch(() => reply({ ok: false, queued: false }));
    return true;
  }
});

async function injectProbe(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: installProbe });
    return true;
  } catch {
    return false;
  }
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const map = await readActive();
  if (!(tabId in map)) return;
  delete map[tabId];
  await writeActive(map);
});

// A reload keeps the tab id, so mode survives it; only a new session clears the set.
chrome.runtime.onStartup?.addListener(() => writeActive({}));
