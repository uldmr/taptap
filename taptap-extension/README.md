# taptap

Tap any element on a page, write what should change, and get one prompt that an agent
can act on. A separate MV3 extension that lives next to `prototype/` (the bopbop MCP
relay) and does not touch it.

```
tap element → card with its attributes → your request → HUD → Submit → prompt → clipboard
```

## What it does

- **Annotation mode** on the current tab, from the toolbar button or `Alt+A`. The button
  works on tabs that were already open when the extension was installed or reloaded:
  Chrome never injects a declared content script into those, so the worker injects it on
  the first click.
- A **brand frame** around the viewport, a **replaced cursor**, and a **hover box** with
  the element's name, so the mode is impossible to mistake for the page.
- **Tap to select**: page clicks are swallowed while the mode is on, so links and
  buttons never fire.
- A **card** with the element's `id`, `name`, `type`, `role`, test id, classes and
  component name, plus the textarea for the request. It follows its element while you
  scroll and picks the side with room (top by default, then bottom, right, left).
  `Enter` saves, `Shift`+`Enter` is a line break.
- **Many annotations per page**. An annotated element keeps its outline, with the number
  as a badge stuck in the corner of it; edit or delete any of them.
- A **draggable HUD** with the list, `Reset` (two clicks) and `Submit`.
- **Submit** sends the prompt: to the agent when a local MCP bridge is attached, and to
  the clipboard either way. Nothing pops up over the page — a toast says where it went.
- **The prompt itself is behind a button** in the HUD (the document icon), available
  whenever the page has at least one annotation: open it, read it, copy it. It is built
  from the page as it is at that moment: page, stack, selector, attributes, classes,
  component chain, parent, text, HTML, and your request per element.
- **Every submission is kept** in this browser (the last 200) and listed on the history
  page — page, time, annotations, the requests themselves, and the whole prompt with a
  Copy button. The clock icon in the HUD opens it.
- **Persistence**: annotations live in `chrome.storage.local`, keyed by origin + path,
  and come back after a reload or an SPA navigation. The mode itself survives a reload
  of the tab and is dropped when the browser closes.

## Install

```bash
npm install          # once
npm run build        # writes dist/
```

Then `chrome://extensions` → *Developer mode* → *Load unpacked* → pick **`taptap-extension/dist/`**.

Pick `dist/`, not `taptap-extension/`. The source folder deliberately has
`manifest.src.json` instead of `manifest.json`, so pointing Chrome at it fails with
"Manifest file is missing" instead of loading an extension whose scripts do not exist
yet — which looks like a button that does nothing.

Google Chrome (branded) refuses `--load-extension` since 137, which is why the smoke
test drives a Chrome for Testing build instead. Loading unpacked by hand works as usual.

## Troubleshooting

**The toolbar icon shows a small red `!` and nothing happens.** The page script is not
in the tab and Chrome would not let taptap inject it. Taptap injects the script on the
first click, so this no longer happens for a tab that was open before the extension was
installed or reloaded — it does happen on pages Chrome protects (`chrome://`,
the Web Store, PDFs, pages that block extensions), and the tooltip says why.

**Nothing happens and the icon stays plain.** Check that the mode is on for *this* tab
(a reload of the tab, `Alt+A`, or the toolbar button) and look for
`data-taptap-engine="1"` on `<html>` in DevTools → Elements: that attribute is set by the
page script and is the quickest way to tell "the script never ran" from "the script ran
and something else is wrong". The service worker's console (`chrome://extensions` →
*Service worker*) logs the reason it could not reach a page.

## Keys

| Key | Action |
|---|---|
| `Alt+A` | toggle annotation mode |
| `Esc` | close the card, then the prompt, then leave the mode |
| `Enter` | save the request in the card |
| `Shift` + `Enter` | a line break inside the request |
| `⌘` click (`Ctrl` click) | give this one click to the page |

Rebind `Alt+A` at `chrome://extensions/shortcuts` if it clashes. Every hint in the UI
uses the modifier of the OS it runs on: `⌘↵` on a Mac, `Ctrl+Enter` elsewhere.

## The modifier click

Annotating a menu item, a tab or a dialog is impossible while a plain click is swallowed:
the markup only exists after the thing is opened. Holding the OS modifier passes the
click through untouched — the page opens its menu, and its items can be annotated
normally afterwards. The frame turns dashed while the modifier is held, so it is always
clear which click you are about to make.

What happens to such an annotation is described under *Elements that are not there yet*.

## Look

The marks that sit on the page are one mid-tone cyan (`#0EA5E9`) with a dark hairline, so
they read on a white page and on a black one. The panels follow the OS light/dark
preference: white glass with a darker cyan for text on light, near-black glass with the
bopbop `#38BDF8` accent on dark. Primary actions carry an icon and a label, secondary
ones are icons with tooltips.

## How an element is anchored

The annotation stores an ordered list of candidate selectors, not one string, and a
fingerprint (tag, role, accessible name, text). On load the resolver takes the first
candidate that finds exactly one element whose tag matches:

1. `#id`
2. `data-testid` / `data-test` / `data-cy` / `data-qa` / `data-pw` / `data-e2e`
3. `[name]`, `[aria-label]`, `[role][aria-label]`, `a[href]` (same-origin paths)
4. a stable class — the local part of a CSS-module class (`HeaderSearch_input__VSV_n`
   becomes `HeaderSearch_input`), never a build hash, never an atomic `css-1x2a3b`,
   never a Tailwind variant (`@md:text-*`)
5. a positional path (`body > form:nth-of-type(1) > input:nth-of-type(3)`)

An element that no candidate finds again is reported in the HUD instead of being
silently re-attached to a lookalike.

## Elements that are not there yet

Client-rendered pages do not keep a menu, a tab panel or a dialog in the DOM while it is
closed: there is nothing to tap, and nothing to find again after a reload.

- **Opening it is the modifier click** (above), so the markup exists before you annotate.
- **The card and the prompt record what opened it.** An element inside an open container
  carries `opened by: open menu`, `tab panel "Rooms"`, `details "Filters"` or
  `dialog "Filters"` — on the card as an attribute, in the prompt as `- reveal: …`, so an
  agent knows it has to open the same thing before looking for the element.
- **An annotation that resolves to nothing after a reload is kept, not dropped.** It stays
  in the HUD marked *not on the page*, keeps its stored selector, path and HTML, and the
  prompt adds `- note: this element was not in the page when the prompt was built`.
  A toast says how many were lost, so nothing disappears quietly.

## What goes into the prompt

```markdown
## 3. input [data-testid="email"]

- selector: `[data-testid="email"]`
- attributes: id `email` · name `email` · type `email` · role `textbox`
- classes: `EmailField_input` (+2 more)
- component: React 19.1.0 · `EmailField` ← `CheckoutForm`
- name: "Email address"
- path: `body > form:nth-of-type(1) > input:nth-of-type(3)`
- text: "Email address"
- parent: `form` · `[data-testid="checkout-form"]` · component `CheckoutForm`
- html: `<input id="email" name="email" type="email">`

**Request:** Make the label float above the field and mark the error state in red.
```

The header carries the page URL, the detected stack (Next.js, Nuxt, SvelteKit, Astro,
Gatsby, Angular, Vue, Svelte, React, Solid, Alpine.js), the component of the last
selection and the viewport size.

## History

The clock button in the HUD opens `history.html`: every submission, newest first, with
the page it came from, the time, how many annotations it carried, the requests as a list,
and the full prompt behind a disclosure with **Copy prompt**.

- Stored in `chrome.storage.local` under `taptap:submissions`, last 200, in this browser
  only. Nothing is uploaded anywhere.
- **Clear history** takes two clicks.
- The local bridge keeps its own copy on disk, `~/.taptap/submissions.jsonl` (last 200,
  `--no-history` turns it off, `--history <path>` moves it), so an agent's
  `annotations_list` still answers after the MCP server is restarted.

## Handing it to an agent (MCP)

`Submit` always builds the prompt and puts it on the clipboard. When a local bridge is
running, the same submission also goes to the agent that asked for the page — no copy,
no paste, no cloud: one HTTP server on `127.0.0.1`.

```bash
npm run mcp            # the bridge on 127.0.0.1:9370, MCP on stdio
```

Register it with the client once:

```bash
# Claude Code
claude mcp add -s user taptap -- node "$PWD/mcp/server.mjs"
# Codex
codex mcp add taptap -- node "$PWD/mcp/server.mjs"
```

Any other client takes the usual shape:

```json
{ "mcpServers": { "taptap": { "command": "node", "args": ["/absolute/path/to/taptap-extension/mcp/server.mjs"] } } }
```

| Tool | What it does |
|---|---|
| `annotate` | Switches annotation mode on for a page, in the person's own Chrome. An open tab with that URL is reused; otherwise a tab opens in the **Agent** group. |
| `annotations_wait` | Blocks until the person presses `Submit` and returns the prompt plus the structured annotations. |
| `annotations_list` | Every submission of this session. |
| `bridge_status` | Whether the extension is connected and which tabs are in the mode. |

The loop an agent follows:

1. `annotate { url }` — “show me what should change here”.
2. The person taps elements, writes requests, presses `Submit`. The HUD shows an **agent**
   chip while a bridge is attached, so it is clear somebody is waiting.
3. `annotations_wait` returns the markdown prompt with `payload` alongside it: selectors,
   anchor candidates, component chains, page title and URL.

Notes:

- `Submit` sends the prompt to the agent and puts it on the clipboard. The toast says
  which of four things happened, because the extension actually knows:
  | Toast | Meaning |
  |---|---|
  | *Delivered to the agent · N annotations* | a tool was waiting and took it |
  | *Sent — the agent will pick it up* | the bridge has it; the next `annotations_wait` or `annotations_list` gets it |
  | *Saved — it will send when the bridge is back* | the bridge was attached earlier and missed it: the submission is kept in session storage and sent on reconnect |
  | *Copied — no agent attached* | no bridge has been seen this session |
  The panel with the prompt is not opened for you: the document button in the HUD opens it
  whenever you want to read or copy it.
- The extension finds a bridge that appears later within 30 seconds; the wait is 30s worst
  case, not a reload.
- Port `9370` by default. To use another one, either pass `--port <n>` to the server and
  tell the extension, or keep the server on `--port 0` and read the port it prints:
  ```js
  // service worker console of taptap
  chrome.storage.local.set({ 'taptap:bridge': { enabled: true, port: 9371 } })
  chrome.storage.local.set({ 'taptap:bridge': { enabled: false } }) // opt out
  ```
- The bridge is also usable without an MCP client, which is how it is tested:
  ```bash
  curl -s 127.0.0.1:9370/health                     # connected? polls? queued?
  curl -s 127.0.0.1:9370/submissions                # what the person has submitted
  curl -s -X POST 127.0.0.1:9370/command \
       -H 'content-type: application/json' \
       -d '{"type":"annotate","url":"https://example.com"}'
  ```
- There is no authentication: any local process can talk to the bridge and ask for
  annotation mode. It can never read a page, and nothing leaves the machine except what
  the person types and presses Submit on.


| File | Role |
|---|---|
| `src/sw.js` | toolbar action, keyboard command, the per-tab "mode is on" flag, injection of the page script and of the probe |
| `src/content/main.js` | engine: activation, hover, selection, cards, markers, HUD, prompt, SPA tracking |
| `src/content/overlay.js` | the whole UI inside a closed shadow root; `place()` is the panel placement rule |
| `src/content/anchor.js` | attribute digest and the ordered anchor candidates |
| `src/content/dom.js` | role, accessible name, text, visibility, shadow-piercing query (from bopbop's page agent, MIT) |
| `src/content/stack.js` | framework detection from the DOM, and the page-world probe for component names |
| `src/content/prompt.js` | the Markdown prompt and the JSON payload |
| `src/content/store.js` | `chrome.storage.local` records per page |
| `history.html` + `src/history.js` | the submissions page: reads `taptap:submissions` and renders it |
| `src/bridge.js` | the service worker's side of the bridge: long-poll, reconnect, events |
| `shared/protocol.js` | the port, the command names and the event names both sides use |
| `mcp/bridge.mjs` | the HTTP bridge: command queue, submission history, long-poll |
| `mcp/tools.mjs` | the four MCP tools and the text they return |
| `mcp/server.mjs` | the CLI: JSON-RPC over stdio plus the bridge |

Three decisions worth knowing:

- **Closed shadow root.** A page's Tailwind reset cannot reach the card, and the page
  cannot query our UI. The content script runs in an isolated world, so `__taptapEngine`
  is invisible to the page as well.
- **The content script is dormant.** It ships on every http(s) page but does nothing
  until the tab is switched on: no listeners, no DOM, no requests.
- **Component names come from a page-world probe.** React fibers and Vue instances are
  expandos on page-world wrappers an isolated script cannot read, so on activation the
  service worker injects a tiny MAIN-world listener; the content script asks it about
  the element under the pointer by coordinates and gets plain data back. Minified
  production names are dropped rather than passed along as `x ← m ← n`.

## Development

```bash
npm test          # 44 tests: prompt building, panel placement, class names, page keys,
                  # the worker's tab decisions against a chrome stand-in, the bridge and
                  # MCP server with the extension played by HTTP calls, the submission
                  # client with its outbox, and the history page's helpers
npm run build     # dist/
npm run smoke     # real Chrome + real extension, 83 end-to-end checks, screenshots in .tmp/smoke
npm run icons     # redraw icons/ from scripts/make-icons.mjs
```

`npm run smoke` needs a Chromium or Chrome for Testing binary; it looks in
`CHROME_PATH`, `/Applications`, and Playwright's browser cache. It covers: dormant
page, activation, cursor, hover label, card attributes, saving two annotations (one
anchored by `id`, one by `data-testid`), persistence, re-anchoring after a reload,
the prompt content, component names from a React fiber, `Esc` back to a normal page,
the frames that stay on annotated elements, `Enter` versus `Shift+Enter`, a modifier
click opening a client-rendered menu and the annotation of an item inside it (including
the `reveal` line in the prompt), the dark theme, the toolbar button itself through
`Extensions.triggerAction`, the whole MCP loop (the extension connects to a real bridge,
an `annotate` command reaches Chrome, the page is switched on, `Submit` arrives at the
bridge with its structured payload, and a page that is not open yet lands in the `Agent`
tab group), and the history page listing what was submitted.

## Not here yet

- An options page: today the bridge port and the off switch are two
  `chrome.storage.local` keys, set from the service worker's console.
- Speaking bopbop's relay as a second extension, so one MCP server could drive both.
- An origin blocklist (the `BBM_ALLOW` idea), so the mode cannot be switched on where it
  should not be.
- Annotations inside iframes and closed shadow roots; touch gestures.
- A screenshot with the markers attached to the prompt.
