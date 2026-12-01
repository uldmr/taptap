// The submissions page: what was handed to an agent, when, from which page, and the
// exact prompt. Everything comes from chrome.storage.local, so it survives a restart
// of the browser and never leaves the machine.
//
// The two helpers at the top are pure and unit-tested; the page boots only when it is
// actually in a document.

const HISTORY_KEY = 'taptap:submissions';

/** The requests inside a prompt, in the order they were written. */
export function requestsOf(prompt) {
  const out = [];
  for (const line of String(prompt || '').split('\n')) {
    const match = line.match(/^\*\*Request:\*\*\s*(.+)$/);
    if (match) out.push(match[1]);
  }
  return out;
}

/** `Today 14:03`, `Yesterday 09:12`, `3 Mar 11:40` — short, and local. */
export function whenOf(at, now = Date.now()) {
  const date = new Date(at);
  const sameDay = date.toDateString() === new Date(now).toDateString();
  const yesterday = new Date(now - 86400000).toDateString() === date.toDateString();
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  if (sameDay) return `Today ${time}`;
  if (yesterday) return `Yesterday ${time}`;
  return `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
}

function el(tag, cls = '', text = '') {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function copyButton(text, label = 'Copy prompt') {
  const button = el('button', '', label);
  button.type = 'button';
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Copy failed';
    }
    setTimeout(() => {
      if (button.isConnected) button.textContent = label;
    }, 1600);
  });
  return button;
}

function renderRow(item) {
  const row = el('li');

  const top = el('div', 'top');
  top.append(el('span', 'title', item.title || item.url || 'Untitled page'));
  top.append(el('span', 'when', whenOf(item.at)));
  row.append(top);

  if (item.url) row.append(el('div', 'url', item.url));

  const requests = requestsOf(item.prompt);
  const count = item.count || requests.length || 0;
  const meta = el('div', 'meta');
  meta.append(el('span', 'tag', `${count} annotation${count === 1 ? '' : 's'}`));
  meta.append(copyButton(item.prompt));
  row.append(meta);

  if (requests.length) {
    const ul = el('ul', 'requests');
    for (const request of requests) ul.append(el('li', '', request));
    row.append(ul);
  }

  const details = el('details');
  details.append(el('summary', '', 'The whole prompt'));
  details.append(el('pre', '', item.prompt || ''));
  row.append(details);

  return row;
}

function start() {
  const listEl = document.getElementById('list');
  const countEl = document.getElementById('count');
  const emptyEl = document.getElementById('empty');
  const clearEl = document.getElementById('clear');
  const footEl = document.getElementById('foot');
  if (!listEl || !chrome?.storage?.local) return;

  const load = async () => {
    const got = await chrome.storage.local.get(HISTORY_KEY);
    const history = Array.isArray(got[HISTORY_KEY]) ? got[HISTORY_KEY] : [];
    const newestFirst = history.slice().reverse();

    countEl.textContent = String(newestFirst.length);
    emptyEl.hidden = newestFirst.length > 0;
    clearEl.hidden = newestFirst.length === 0;
    footEl.hidden = newestFirst.length === 0;
    listEl.replaceChildren(...newestFirst.map(renderRow));
  };

  clearEl.addEventListener('click', async () => {
    if (clearEl.dataset.armed !== '1') {
      clearEl.dataset.armed = '1';
      clearEl.textContent = 'Sure?';
      setTimeout(() => {
        if (clearEl.isConnected && clearEl.dataset.armed === '1') {
          clearEl.dataset.armed = '0';
          clearEl.textContent = 'Clear history';
        }
      }, 3000);
      return;
    }
    await chrome.storage.local.set({ [HISTORY_KEY]: [] });
    load();
  });

  load();
}

if (typeof document !== 'undefined' && document.getElementById('list')) start();
