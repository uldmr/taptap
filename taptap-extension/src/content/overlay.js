// Everything the user sees, inside one closed shadow root so a page's CSS cannot
// reach it and ours cannot leak out. Pointer events are off on the whole layer and
// switched on per panel, so the page below stays fully usable.
//
// Two colour families, on purpose:
//   --tt-mark*  the marks that sit on the page (viewport frame, hover, annotation
//               frames): one mid-tone cyan that reads on a white page and on a black
//               one, plus a dark hairline so it never melts into a dark background.
//   --tt-*      the panels: a full theme that follows the OS light/dark preference,
//               with a darker cyan for text on light surfaces.

const MARK = '#0EA5E9';

const CSS = `
:host {
  --tt-mark: ${MARK};
  --tt-mark-soft: rgba(14,165,233,.16);
  --tt-mark-line: rgba(2,10,16,.42);
  --tt-radius: 14px;
  --tt-radius-sm: 9px;
  --tt-bg: rgba(255,255,255,.95);
  --tt-surface: #F4F7F9;
  --tt-input: #FFFFFF;
  --tt-fg: #0E1620;
  --tt-mut: #5C6B78;
  --tt-line: rgba(14,22,32,.10);
  --tt-line-strong: rgba(14,22,32,.20);
  --tt-hover: rgba(14,22,32,.05);
  --tt-accent: #0284C7;
  --tt-accent-soft: rgba(2,132,199,.10);
  --tt-accent-ink: #FFFFFF;
  --tt-danger: #D92D20;
  --tt-ok: #067647;
  --tt-shadow: 0 22px 60px rgba(15,23,42,.18), 0 2px 8px rgba(15,23,42,.08);
  --tt-go: linear-gradient(180deg, #00F53D, #00C22E);
  --tt-go-hover: linear-gradient(180deg, #19FF53, #00D634);
  --tt-go-ink: #00280C;
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  :host {
    --tt-bg: rgba(16,19,23,.95);
    --tt-surface: #14181D;
    --tt-input: #0C1014;
    --tt-fg: #E8EDF1;
    --tt-mut: #93A1AD;
    --tt-line: rgba(255,255,255,.10);
    --tt-line-strong: rgba(255,255,255,.20);
    --tt-hover: rgba(255,255,255,.06);
    --tt-accent: #38BDF8;
    --tt-accent-soft: rgba(56,189,248,.14);
    --tt-accent-ink: #04222E;
    --tt-danger: #F97066;
    --tt-ok: #4ADE80;
    --tt-shadow: 0 22px 60px rgba(0,0,0,.55), 0 2px 8px rgba(0,0,0,.35);
  }
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
svg { display: block; }
.tt { position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; direction: ltr; text-align: left;
  font: 13px/1.45 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: var(--tt-fg); -webkit-font-smoothing: antialiased; }
.mono, kbd { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; }

/* ---------- viewport frame: border + a slow breath of light ---------------- */
.frame { position: absolute; inset: 0; pointer-events: none; }
.frame::before { content: ""; position: absolute; inset: 0; border: 2px solid var(--tt-mark);
  box-shadow: inset 0 0 0 1px var(--tt-mark-line); }
.frame::after { content: ""; position: absolute; inset: 0;
  box-shadow: inset 0 0 0 1px var(--tt-mark-soft), inset 0 0 120px 16px var(--tt-mark-soft);
  animation: tt-breathe 6s ease-in-out infinite; }
.frame .glow { position: absolute; inset: 0; pointer-events: none; opacity: .6;
  background:
    radial-gradient(120% 55% at 50% -10%, var(--tt-mark-soft), transparent 62%),
    radial-gradient(120% 55% at 50% 110%, var(--tt-mark-soft), transparent 62%);
  animation: tt-breathe 6s ease-in-out infinite; }
@keyframes tt-breathe { 0%, 100% { opacity: .45 } 50% { opacity: .95 } }
@media (prefers-reduced-motion: reduce) { .frame::after, .frame .glow { animation: none } }

.frame-tag { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); display: flex; align-items: center;
  gap: 8px; height: 28px; padding: 0 10px 0 9px; border-radius: 999px; background: var(--tt-bg);
  border: 1px solid var(--tt-line); box-shadow: var(--tt-shadow); font-size: 11px; line-height: 1;
  letter-spacing: .04em; text-transform: uppercase; white-space: nowrap; backdrop-filter: blur(14px); }
.frame-tag .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--tt-mark);
  box-shadow: 0 0 0 3px var(--tt-mark-soft); animation: tt-pulse 2s ease-in-out infinite; }
.frame-tag kbd { font-size: 10px; padding: 3px 5px; border-radius: 5px; background: var(--tt-surface);
  color: var(--tt-mut); text-transform: none; border: 1px solid var(--tt-line); }
.frame-tag .pass { display: none; align-items: center; gap: 5px; color: var(--tt-accent); }
.frame.pass .frame-tag .pass { display: flex; }
.frame.pass .frame-tag .mode { display: none; }
.frame.pass::before { border-style: dashed; }
@keyframes tt-pulse { 0%, 100% { opacity: 1 } 50% { opacity: .35 } }

/* ---------- hover --------------------------------------------------------- */
.hover { position: absolute; pointer-events: none; border: 1.5px solid var(--tt-mark); border-radius: 4px;
  background: var(--tt-mark-soft); box-shadow: 0 0 0 1px var(--tt-mark-line); }
.hover-label { position: absolute; left: -1px; bottom: 100%; margin-bottom: 4px; max-width: 360px; padding: 3px 7px;
  border-radius: 6px; background: var(--tt-mark); color: #00131C; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 2px 8px rgba(0,0,0,.25); }
.hover.below .hover-label { bottom: auto; top: 100%; margin: 4px 0 0; }
.hover.pass { border-style: dashed; }
.hover.pass .hover-label { background: var(--tt-accent); color: var(--tt-accent-ink); }

/* ---------- annotation frames: the element keeps its outline -------------- */
.marker { position: absolute; pointer-events: none; border: 2px solid var(--tt-mark); border-radius: 5px;
  box-shadow: 0 0 0 1px var(--tt-mark-line), inset 0 0 0 1px rgba(255,255,255,.22); }
.marker:has(.marker-badge:hover) { box-shadow: 0 0 0 1px var(--tt-mark-line), 0 0 0 4px var(--tt-mark-soft); }
.marker-badge { position: absolute; left: 0; top: 0; min-width: 19px; height: 19px; padding: 0 5px;
  border-radius: 0 0 7px 0; background: var(--tt-mark); color: #00131C;
  font: 700 10.5px/19px ui-monospace, SFMono-Regular, Menlo, monospace; text-align: center;
  pointer-events: auto; cursor: pointer; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
.marker-badge:hover { background: #7DD3FC; }
.marker.outside .marker-badge { top: -20px; border-radius: 6px; }
.marker:has(.marker-badge:hover) .marker-badge { background: #7DD3FC; }

/* ---------- buttons ------------------------------------------------------- */
.btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  border: 1px solid var(--tt-line-strong); background: var(--tt-surface); color: var(--tt-fg);
  height: 30px; padding: 0 11px; border-radius: 9px; font: 600 12px/1 inherit; cursor: pointer;
  transition: background .12s, border-color .12s, transform .06s; }
.btn:hover { background: var(--tt-hover); }
.btn:active { transform: translateY(.5px); }
.btn:disabled { opacity: .4; cursor: not-allowed; }
.btn:focus-visible { outline: 2px solid var(--tt-accent); outline-offset: 2px; }
.btn-primary { background: var(--tt-accent); border-color: transparent; color: var(--tt-accent-ink); }
.btn-primary:hover { filter: brightness(1.08); background: var(--tt-accent); }
.btn-submit { background: var(--tt-go); border-color: transparent; color: var(--tt-go-ink); }
.btn-submit:hover { background: var(--tt-go-hover); }
.btn-ghost { background: transparent; border-color: var(--tt-line); color: var(--tt-mut); }
.btn-ghost:hover { color: var(--tt-fg); background: var(--tt-hover); }
.btn-danger { background: transparent; border-color: transparent; color: var(--tt-danger); }
.btn-danger:hover { background: color-mix(in srgb, var(--tt-danger) 12%, transparent); }
.btn-icon { appearance: none; display: inline-flex; align-items: center; justify-content: center; flex: none;
  width: 28px; height: 28px; padding: 0; border: 0; border-radius: 8px; background: transparent;
  color: var(--tt-mut); cursor: pointer; transition: background .12s, color .12s; }
.btn-icon:hover { background: var(--tt-hover); color: var(--tt-fg); }
.btn-icon:focus-visible { outline: 2px solid var(--tt-accent); outline-offset: 1px; }
.btn-icon.danger:hover { color: var(--tt-danger); background: color-mix(in srgb, var(--tt-danger) 12%, transparent); }
kbd.vk { font-size: 9.5px; padding: 2px 4px; border-radius: 4px; border: 1px solid var(--tt-line-strong);
  background: var(--tt-surface); color: var(--tt-mut); }

/* ---------- tooltips ------------------------------------------------------ */
.tip { position: absolute; z-index: 3; max-width: 260px; padding: 4px 8px; border-radius: 7px;
  background: color-mix(in srgb, var(--tt-fg) 92%, transparent); color: var(--tt-bg);
  font-size: 11px; line-height: 1.4; box-shadow: 0 6px 18px rgba(0,0,0,.25); pointer-events: none;
  display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.tip kbd { font-size: 9.5px; padding: 2px 4px; border-radius: 4px; background: rgba(255,255,255,.18); }

/* ---------- annotation card ---------------------------------------------- */
.card { position: absolute; width: 356px; max-width: calc(100vw - 16px); pointer-events: auto;
  background: var(--tt-bg); backdrop-filter: blur(18px) saturate(1.25); border: 1px solid var(--tt-line-strong);
  border-radius: var(--tt-radius); box-shadow: var(--tt-shadow); overflow: visible; }
.card-head { display: flex; align-items: center; gap: 8px; padding: 10px 8px 10px 12px;
  border-bottom: 1px solid var(--tt-line); }
.chip { font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--tt-accent);
  background: var(--tt-accent-soft); padding: 4px 7px; border-radius: 7px; max-width: 170px; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.card-sub { flex: 1; min-width: 0; font-size: 11px; color: var(--tt-mut); overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.attrs { display: grid; gap: 1px; padding: 8px 12px 6px; max-height: 132px; overflow: auto; }
.attr { display: flex; gap: 8px; font-size: 11.5px; line-height: 1.55; }
.attr .k { width: 62px; flex: none; color: var(--tt-mut); }
.attr .v { min-width: 0; font: 11px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--tt-fg);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.attr .v.more { color: var(--tt-accent); cursor: pointer; }
.prompt { display: block; width: calc(100% - 24px); margin: 8px 12px 10px; min-height: 70px; max-height: 220px;
  resize: none; overflow: auto; padding: 9px 10px; border-radius: var(--tt-radius-sm);
  border: 1px solid var(--tt-line-strong); background: var(--tt-input); color: var(--tt-fg);
  font: 13px/1.5 inherit; transition: border-color .12s, box-shadow .12s; }
.prompt::placeholder { color: var(--tt-mut); }
.prompt:focus { outline: none; border-color: var(--tt-accent); box-shadow: 0 0 0 3px var(--tt-accent-soft); }
.card-foot { display: flex; align-items: center; gap: 6px; padding: 0 12px 12px; }
.hint { flex: 1; font-size: 10.5px; color: var(--tt-mut); display: flex; align-items: center; gap: 5px; }

/* ---------- hud ----------------------------------------------------------- */
.hud { position: absolute; width: 300px; max-width: calc(100vw - 16px); pointer-events: auto;
  background: var(--tt-bg); backdrop-filter: blur(18px) saturate(1.25); border: 1px solid var(--tt-line-strong);
  border-radius: var(--tt-radius); box-shadow: var(--tt-shadow); overflow: hidden; }
.hud-head { display: flex; align-items: center; gap: 8px; padding: 8px 6px 8px 12px; cursor: grab; user-select: none;
  border-bottom: 1px solid var(--tt-line); touch-action: none; }
.hud-head:active { cursor: grabbing; }
.brand { display: flex; align-items: center; gap: 7px; font: 700 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: .12em; text-transform: uppercase; }
.brand i { width: 8px; height: 8px; border-radius: 2px; background: var(--tt-mark); display: inline-block;
  box-shadow: 0 0 10px var(--tt-mark-soft); }
.agent { display: none; align-items: center; gap: 5px; height: 18px; padding: 0 7px; border-radius: 999px;
  background: var(--tt-accent-soft); color: var(--tt-accent); font: 600 9.5px/1 ui-monospace, monospace;
  letter-spacing: .08em; text-transform: uppercase; }
.agent.on { display: inline-flex; }
.agent i { width: 5px; height: 5px; border-radius: 50%; background: currentColor;
  animation: tt-pulse 2s ease-in-out infinite; }
.count { margin-left: auto; font: 600 11px/1 ui-monospace, monospace; color: var(--tt-accent);
  background: var(--tt-accent-soft); padding: 4px 8px; border-radius: 999px; }
.hud-list { max-height: 44vh; overflow: auto; padding: 4px; }
.item { display: flex; gap: 8px; padding: 7px 8px; border-radius: var(--tt-radius-sm); cursor: pointer;
  align-items: flex-start; }
.item:hover { background: var(--tt-hover); }
.item .n { flex: none; width: 19px; height: 19px; border-radius: 6px; background: var(--tt-accent-soft);
  color: var(--tt-accent); font: 700 10.5px/19px ui-monospace, monospace; text-align: center; }
.item .body { min-width: 0; flex: 1; }
.item .sel { font: 10.5px/1.45 ui-monospace, monospace; color: var(--tt-mut); overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.item .txt { font-size: 12px; color: var(--tt-fg); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2;
  -webkit-box-orient: vertical; }
.item.missing .sel { color: var(--tt-danger); }
.item .del { opacity: 0; transition: opacity .12s; }
.item:hover .del, .item:focus-within .del { opacity: 1; }
.hud-foot { display: flex; align-items: center; gap: 6px; padding: 8px; border-top: 1px solid var(--tt-line); }
.hud-foot .grow { flex: 1; }
.hud-empty { padding: 16px 12px; color: var(--tt-mut); font-size: 12px; line-height: 1.6; }
.hud.collapsed .hud-list, .hud.collapsed .hud-foot { display: none; }

/* ---------- prompt modal -------------------------------------------------- */
.modal { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(4,7,9,.45);
  backdrop-filter: blur(4px); pointer-events: auto; }
.modal-box { width: min(720px, calc(100vw - 32px)); max-height: calc(100vh - 64px); display: flex; flex-direction: column;
  background: var(--tt-bg); backdrop-filter: blur(20px); border: 1px solid var(--tt-line-strong);
  border-radius: var(--tt-radius); box-shadow: var(--tt-shadow); overflow: hidden; }
.modal-head { display: flex; align-items: center; gap: 10px; padding: 10px 8px 10px 14px; border-bottom: 1px solid var(--tt-line); }
.modal-title { font: 700 11px/1 ui-monospace, monospace; letter-spacing: .12em; text-transform: uppercase; }
.modal-sub { flex: 1; font-size: 11px; color: var(--tt-mut); }
.modal textarea { flex: 1; min-height: 240px; margin: 12px; padding: 12px; border-radius: var(--tt-radius-sm);
  border: 1px solid var(--tt-line-strong); background: var(--tt-input); color: var(--tt-fg);
  font: 12px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; resize: none; }
.modal textarea:focus { outline: none; border-color: var(--tt-accent); }
.modal-foot { display: flex; align-items: center; gap: 8px; padding: 0 12px 12px; }
.modal-foot .hint { flex: 1; }
.status { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--tt-mut); }
.status.ok { color: var(--tt-ok); }
.status.off { color: var(--tt-mut); }
.status.pending { color: var(--tt-mut); opacity: .8; }

/* ---------- toast --------------------------------------------------------- */
.toast { position: absolute; left: 50%; bottom: 30px; transform: translateX(-50%); background: var(--tt-bg);
  backdrop-filter: blur(14px); border: 1px solid var(--tt-line-strong); color: var(--tt-fg);
  padding: 9px 14px; border-radius: 12px; font-size: 12px; box-shadow: var(--tt-shadow); max-width: 70vw; }
`;

const MARGIN = 8;
const GAP = 12;
const SIDES = ['top', 'bottom', 'right', 'left'];
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** Icons are 24×24 strokes, so they take the colour and the size of their button. */
const ICONS = {
  close: '<path d="M7 7l10 10M17 7L7 17"/>',
  trash: '<path d="M4 7h16M10 7V4.6h4V7M6.5 7l1 12.4h9l1-12.4"/>',
  chevronDown: '<path d="M6 9.5l6 6 6-6"/>',
  chevronUp: '<path d="M6 14.5l6-6 6 6"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5h-9a2 2 0 0 0-2 2v9"/>',
  send: '<path d="M20 4L4 10.5l6.4 2.6L13 20l7-16z"/><path d="M10.4 13.1L20 4"/>',
  reset: '<path d="M4.5 10.5A7.8 7.8 0 1 1 6 17.2"/><path d="M4.5 4.5v6h6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 6.5"/>',
  pencil: '<path d="M4 20h4L19.5 8.5l-4-4L4 16v4z"/><path d="M14.5 5.5l4 4"/>',
  grip: '<path d="M9 6.5h.01M9 12h.01M9 17.5h.01M15 6.5h.01M15 12h.01M15 17.5h.01"/>',
  mouse: '<path d="M12 3.5a5 5 0 0 1 5 5v7a5 5 0 0 1-10 0v-7a5 5 0 0 1 5-5z"/><path d="M12 8v4"/>',
};

function icon(name, size = 16) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = ICONS[name] || '';
  return svg;
}

/** The modifier the user's OS actually uses, for every hint in the UI. */
export function modKey() {
  const ua = navigator.userAgentData?.platform || navigator.platform || '';
  const mac = /mac/i.test(ua) || /Mac OS X/i.test(navigator.userAgent);
  return { mac, mod: mac ? '⌘' : 'Ctrl', alt: mac ? '⌥' : 'Alt' };
}

/** A hint like `⌘↵` for a shortcut that differs per OS. */
export function shortcut({ mac, mod }, key) {
  return mac ? `${mod}${key}` : `${mod}+${key}`;
}

function el(tag, cls = '', text = '') {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

/** A button with an icon, an optional label and always a tooltip. */
function button({ name, label, tip, variant = '', size = 16, cls = '' }) {
  const node = el('button', ['btn', variant, cls].filter(Boolean).join(' '));
  node.type = 'button';
  if (name) node.append(icon(name, size));
  if (label) node.append(el('span', '', label));
  if (tip) {
    node.dataset.tip = tip;
    node.setAttribute('aria-label', tip);
  }
  return node;
}

function iconButton({ name, tip, variant = '' }) {
  const node = button({ name, tip, variant: `btn-icon ${variant}`.trim(), size: 17 });
  return node;
}

/**
 * Where a floating panel goes next to a rect: preferred side when it fits, else
 * the roomiest side. Pure, so the placement rules are unit-tested.
 */
export function place(rect, w, h, vw, vh, prefer = 'top') {
  const space = {
    top: rect.top,
    bottom: vh - rect.bottom,
    left: rect.left,
    right: vw - rect.right,
  };
  const fits = (side) =>
    side === 'top' || side === 'bottom' ? space[side] >= h + GAP : space[side] >= w + GAP;

  const side = [prefer, ...SIDES.filter((s) => s !== prefer)].find(fits) ||
    SIDES.slice().sort((a, b) => space[b] - space[a])[0];

  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let left = cx - w / 2;
  let top = cy - h / 2;
  if (side === 'top') top = rect.top - h - GAP;
  if (side === 'bottom') top = rect.bottom + GAP;
  if (side === 'left') left = rect.left - w - GAP;
  if (side === 'right') left = rect.right + GAP;

  left = clamp(left, MARGIN, vw - w - MARGIN);
  top = clamp(top, MARGIN, vh - h - MARGIN);

  const arrow =
    side === 'top' || side === 'bottom'
      ? { axis: 'x', at: clamp(cx - left, 14, w - 14) }
      : { axis: 'y', at: clamp(cy - top, 14, h - 14) };

  return { left, top, side, arrow };
}

const rectOf = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height, right: r.left + r.width, bottom: r.top + r.height });

export class UI {
  constructor({ onHudMove } = {}) {
    this.onHudMove = onHudMove || (() => {});
    this.keys = modKey();
    this.host = el('div');
    this.host.setAttribute('data-taptap-root', '');
    this.host.style.pointerEvents = 'none';
    this.shadow = this.host.attachShadow({ mode: 'closed' });

    const style = el('style');
    style.textContent = CSS;

    this.root = el('div', 'tt');

    this.frame = el('div', 'frame');
    this.frame.append(el('div', 'glow'));
    const tag = el('div', 'frame-tag');
    tag.append(el('span', 'dot'));
    tag.append(el('span', 'mode', 'Annotate'));
    const pass = el('span', 'pass');
    pass.append(icon('mouse', 13), el('span', '', `${this.keys.mod} click uses the page`));
    tag.append(pass);
    tag.append(el('kbd', '', 'Esc'));
    this.frame.append(tag);

    this.hover = el('div', 'hover');
    this.hoverLabel = el('div', 'hover-label');
    this.hover.append(this.hoverLabel);

    this.markers = el('div', 'markers');
    this.cards = el('div', 'cards');
    this.tips = el('div', 'tips');
    this.root.append(this.frame, this.hover, this.markers, this.cards, this.tips);
    this.shadow.append(style, this.root);

    this.cardState = null;
    this.hudEl = null;
    this.modalEl = null;
    this.toastEl = null;
    this.tipEl = null;
    this.hoverRect = null;
    this.agent = false;

    this.bindTips();
  }

  attach() {
    if (!this.host.isConnected) document.documentElement.append(this.host);
    this.frame.hidden = false;
  }

  detach() {
    // Every node goes: leaving the HUD in `root` would append a second one on the
    // next activation, and the first would answer every query from then on.
    this.host.remove();
    this.tips.replaceChildren();
    this.cards.replaceChildren();
    this.markers.replaceChildren();
    this.cardState = null;
    this.hudEl?.remove();
    this.hudEl = null;
    this.modalEl?.remove();
    this.modalEl = null;
    this.toastEl?.remove();
    this.toastEl = null;
    this.tipEl = null;
    this.hover.hidden = true;
    this.frame.hidden = true;
  }

  /** Whether a local MCP bridge is attached, so the HUD can say an agent is waiting. */
  setAgent(on) {
    this.agent = !!on;
    // Readable from the page's DevTools: the HUD state without opening the shadow root.
    this.host.dataset.taptapAgent = this.agent ? '1' : '0';
    const node = this.hudEl?.querySelector('.agent');
    if (node) node.classList.toggle('on', this.agent);
  }

  /** True while the user holds the OS modifier: a click then belongs to the page. */
  setPassThrough(on) {
    this.frame.classList.toggle('pass', !!on);
    this.hover.classList.toggle('pass', !!on);
  }

  // --- tooltips ------------------------------------------------------------

  bindTips() {
    const show = (event) => {
      const target = event.target?.closest?.('[data-tip]');
      if (!target) return;
      this.showTip(target);
    };
    const hide = (event) => {
      if (event.target?.closest?.('[data-tip]')) this.hideTip();
    };
    this.root.addEventListener('pointerover', show);
    this.root.addEventListener('pointerout', hide);
    this.root.addEventListener('focusin', show);
    this.root.addEventListener('focusout', hide);
    this.root.addEventListener('pointerdown', () => this.hideTip(), true);
  }

  showTip(target) {
    const text = target?.dataset?.tip;
    if (!text) return this.hideTip();
    this.hideTip();
    const tip = el('div', 'tip');
    // `Tip · ⌘↵` — the shortcut after a middot is drawn as a keycap.
    const [label, ...rest] = text.split(' · ');
    tip.append(el('span', '', label));
    for (const part of rest) tip.append(el('kbd', '', part));
    this.tips.append(tip);
    this.tipEl = tip;

    const box = target.getBoundingClientRect();
    const own = tip.getBoundingClientRect();
    const above = box.top - own.height - 8;
    const top = above >= MARGIN ? above : box.bottom + 8;
    const left = clamp(box.left + box.width / 2 - own.width / 2, MARGIN, window.innerWidth - own.width - MARGIN);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  hideTip() {
    this.tipEl?.remove();
    this.tipEl = null;
  }

  // --- hover ---------------------------------------------------------------

  setHover(rect, label) {
    if (!rect || rect.width <= 0 || rect.height <= 0) return this.clearHover();
    const r = rectOf(rect);
    this.hover.hidden = false;
    this.hover.style.left = `${r.left}px`;
    this.hover.style.top = `${r.top}px`;
    this.hover.style.width = `${r.width}px`;
    this.hover.style.height = `${r.height}px`;
    this.hover.classList.toggle('below', r.top < 26);
    if (this.hoverLabel.textContent !== label) this.hoverLabel.textContent = label;
  }

  clearHover() {
    this.hover.hidden = true;
  }

  // --- card ----------------------------------------------------------------

  /**
   * @param {object} opts {rect, meta, annotation, onSave(prompt), onDelete, onClose}
   */
  openCard({ rect, meta, annotation, onSave, onDelete, onClose }) {
    this.closeCard();
    const card = el('div', 'card');

    const head = el('div', 'card-head');
    const chip = el('span', 'chip', meta.tag);
    chip.dataset.tip = meta.selector || meta.tag;
    const sub = el('span', 'card-sub', [meta.id && '#' + meta.id, meta.role, meta.component].filter(Boolean).join(' · '));
    const close = iconButton({ name: 'close', tip: `Close · Esc` });
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      onClose?.();
    });
    head.append(chip, sub, close);

    const attrs = el('div', 'attrs');
    const rows = [];
    if (meta.id) rows.push(['id', meta.id]);
    if (meta.name) rows.push(['name', meta.name]);
    if (meta.type) rows.push(['type', meta.type]);
    if (meta.role) rows.push(['role', meta.role]);
    if (meta.testid) rows.push([meta.testidAttr || 'testid', meta.testid]);
    if (meta.accessibleName) rows.push(['label', meta.accessibleName]);
    if (meta.reveal) rows.push(['opened by', meta.reveal]);
    if (meta.classes?.length) {
      const shown = meta.classes.slice(0, 3).join(' ');
      const rest = meta.classCount - Math.min(3, meta.classes.length);
      rows.push(['classes', rest > 0 ? `${shown} +${rest}` : shown, meta.classes.join(' ')]);
    }
    if (meta.componentChain?.length) rows.push(['component', meta.componentChain.slice(0, 2).join(' ← ')]);

    for (const [k, v, full] of rows) {
      const row = el('div', 'attr');
      row.append(el('span', 'k', k));
      const value = el('span', 'v', v);
      value.title = full || v;
      if (full) {
        value.classList.add('more');
        value.addEventListener('click', () => {
          value.textContent = value.textContent === full ? v : full;
          this.repositionCard(rect);
        });
      }
      row.append(value);
      attrs.append(row);
    }

    const input = el('textarea', 'prompt');
    input.rows = 3;
    input.placeholder = 'What should change here?';
    input.value = annotation?.prompt || '';
    input.spellcheck = false;
    input.setAttribute('aria-label', 'What should change here');

    const foot = el('div', 'card-foot');
    const hint = el('div', 'hint');
    hint.append(el('span', '', 'Save'), el('kbd', 'vk', shortcut(this.keys, '↵')));
    const save = button({
      name: 'check',
      label: annotation ? 'Update' : 'Save',
      variant: 'btn-primary',
      tip: `${annotation ? 'Update' : 'Save'} · ${shortcut(this.keys, '↵')}`,
    });
    save.disabled = !input.value.trim();

    const remove = iconButton({ name: 'trash', tip: 'Delete this annotation', variant: 'danger' });
    remove.hidden = !annotation;

    const autosize = () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 220)}px`;
    };

    input.addEventListener('input', () => {
      save.disabled = !input.value.trim();
      save.querySelector('span').textContent = annotation ? 'Update' : 'Save';
      autosize();
    });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
        return;
      }
      // Enter submits, Shift+Enter is a line break — the other way round from the
      // default, which is what a one-line request field wants.
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!save.disabled) commit();
      }
    });

    const commit = () => {
      const text = input.value.trim();
      if (!text) return;
      onSave?.(text);
    };
    save.addEventListener('click', commit);
    remove.addEventListener('click', () => onDelete?.());

    foot.append(hint, remove, save);
    card.append(head, attrs, input, foot);
    this.cards.append(card);

    card.style.visibility = 'hidden';
    const box = card.getBoundingClientRect();
    this.cardState = { el: card, rect: rectOf(rect) };
    this.placeCard(box.width, box.height);
    card.style.visibility = 'visible';
    autosize();
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
    this.placeCard(box.width, card.getBoundingClientRect().height);
    return card;
  }

  placeCard(w, h) {
    const state = this.cardState;
    if (!state) return;
    const p = place(state.rect, w, h, window.innerWidth, window.innerHeight, 'top');
    state.el.style.left = `${p.left}px`;
    state.el.style.top = `${p.top}px`;
  }

  /** Called every frame while active: the card follows its element. */
  repositionCard(rect) {
    const state = this.cardState;
    if (!state) return;
    if (rect) state.rect = rectOf(rect);
    const box = state.el.getBoundingClientRect();
    this.placeCard(box.width, box.height);
  }

  closeCard() {
    this.hideTip();
    this.cardState?.el.remove();
    this.cardState = null;
  }

  cardInput() {
    return this.cardState?.el.querySelector('.prompt') || null;
  }

  hasCard() {
    return !!this.cardState;
  }

  // --- annotated elements: a frame that stays, with its number on it -------

  /** items: [{index, rect, title, onOpen}] — one per annotation on this page. */
  renderMarkers(items) {
    this.markers.replaceChildren();
    for (const item of items) {
      const frame = el('div', 'marker');
      const badge = el('button', 'marker-badge', String(item.index));
      badge.type = 'button';
      badge.dataset.tip = `Annotation ${item.index}`;
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        item.onOpen();
      });
      frame.append(badge);
      this.markers.append(frame);
      item.node = frame;
      this.positionMarker(item);
    }
  }

  positionMarker(item) {
    const node = item.node;
    if (!node) return;
    const r = item.rect;
    if (!r || r.width === 0 || r.height === 0) {
      node.hidden = true;
      return;
    }
    node.hidden = r.bottom < -2 || r.top > window.innerHeight + 2 || r.right < -2 || r.left > window.innerWidth + 2;
    if (node.hidden) return;
    node.style.left = `${r.left}px`;
    node.style.top = `${r.top}px`;
    node.style.width = `${r.width}px`;
    node.style.height = `${r.height}px`;
    node.classList.toggle('outside', r.height < 24 || r.width < 26);
  }

  // --- hud -----------------------------------------------------------------

  /** state: {annotations: [{index, selector, prompt, missing}], collapsed, confirmReset} */
  renderHud(state, handlers) {
    if (!this.hudEl) {
      this.hudEl = el('div', 'hud');
      this.root.append(this.hudEl);
      this.bindHudDrag();
    }
    const hud = this.hudEl;
    hud.classList.toggle('collapsed', !!state.collapsed);
    hud.replaceChildren();

    const head = el('div', 'hud-head');
    const brand = el('span', 'brand');
    brand.append(el('i'), el('span', '', 'taptap'));
    const agent = el('span', `agent${this.agent ? ' on' : ''}`);
    agent.dataset.tip = 'An agent is waiting for your Submit';
    agent.append(el('i'), el('span', '', 'agent'));
    const count = el('span', 'count', String(state.annotations.length));
    const fold = iconButton({
      name: state.collapsed ? 'chevronDown' : 'chevronUp',
      tip: state.collapsed ? 'Expand' : 'Collapse',
    });
    fold.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onToggle?.();
    });
    head.append(brand, agent, count, fold);

    const list = el('div', 'hud-list');
    if (!state.annotations.length) {
      const empty = el('div', 'hud-empty');
      empty.append(el('div', '', 'Tap an element on the page to annotate it.'));
      const note = el('div');
      note.style.marginTop = '6px';
      note.style.opacity = '.8';
      note.append(el('span', '', `${this.keys.mod} click uses the page, so a menu or a tab can be opened first.`));
      empty.append(note);
      list.append(empty);
    }
    for (const item of state.annotations) {
      const row = el('div', `item${item.missing ? ' missing' : ''}`);
      row.append(el('div', 'n', String(item.index)));
      const body = el('div', 'body');
      const sel = el('div', 'sel', item.missing ? `${item.selector || item.tag} — not on the page` : item.selector || item.tag || '');
      body.append(sel);
      body.append(el('div', 'txt', item.prompt));
      const del = iconButton({ name: 'trash', tip: 'Delete', variant: 'danger' });
      del.classList.add('del');
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        handlers.onDelete?.(item.index);
      });
      row.append(body, del);
      row.addEventListener('click', () => handlers.onOpen?.(item.index));
      list.append(row);
    }

    const foot = el('div', 'hud-foot');
    const reset = button({
      name: 'reset',
      tip: 'Remove every annotation on this page',
      variant: 'btn-ghost',
      label: state.confirmReset ? 'Sure?' : '',
    });
    if (!state.confirmReset) reset.setAttribute('aria-label', 'Reset');
    reset.disabled = !state.annotations.length;
    reset.addEventListener('click', () => handlers.onReset?.());
    const grow = el('div', 'grow');
    const submit = button({
      name: 'send',
      label: 'Submit',
      variant: 'btn-submit',
      tip: 'Build the prompt · copy it',
    });
    submit.disabled = !state.annotations.length;
    submit.addEventListener('click', () => handlers.onSubmit?.());
    foot.append(reset, grow, submit);

    hud.append(head, list, foot);

    if (!hud.style.left) {
      const width = hud.getBoundingClientRect().width || 300;
      hud.style.left = `${Math.max(MARGIN, window.innerWidth - width - 16)}px`;
      hud.style.top = '16px';
    }
    this.clampHud();
  }

  clampHud() {
    const hud = this.hudEl;
    if (!hud || !hud.isConnected) return;
    const box = hud.getBoundingClientRect();
    const left = clamp(parseFloat(hud.style.left || '0') || 0, MARGIN, window.innerWidth - box.width - MARGIN);
    const top = clamp(parseFloat(hud.style.top || '0') || 0, MARGIN, window.innerHeight - box.height - MARGIN);
    hud.style.left = `${left}px`;
    hud.style.top = `${top}px`;
  }

  setHudPos(pos) {
    if (!this.hudEl) return;
    this.hudEl.style.left = `${pos.x}px`;
    this.hudEl.style.top = `${pos.y}px`;
    this.clampHud();
  }

  hudPos() {
    if (!this.hudEl) return null;
    return { x: parseFloat(this.hudEl.style.left) || 0, y: parseFloat(this.hudEl.style.top) || 0 };
  }

  bindHudDrag() {
    let drag = null;
    const down = (e) => {
      if (e.target.closest('button')) return;
      const box = this.hudEl.getBoundingClientRect();
      drag = { dx: e.clientX - box.left, dy: e.clientY - box.top };
      e.preventDefault();
      e.stopPropagation();
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', up, true);
    };
    const move = (e) => {
      if (!drag) return;
      this.hudEl.style.left = `${e.clientX - drag.dx}px`;
      this.hudEl.style.top = `${e.clientY - drag.dy}px`;
    };
    const up = () => {
      if (!drag) return;
      drag = null;
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      this.clampHud();
      this.onHudMove(this.hudPos());
    };
    // The header element is rebuilt on every render, so listen on the panel itself.
    this.hudEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.hud-head')) down(e);
    });
  }

  // --- prompt modal --------------------------------------------------------

  showPrompt({ text, count, onCopy, onClose }) {
    this.hidePrompt();
    const modal = el('div', 'modal');
    const box = el('div', 'modal-box');

    const head = el('div', 'modal-head');
    head.append(el('span', 'modal-title', 'Prompt'));
    head.append(el('span', 'modal-sub', `${count} annotation${count === 1 ? '' : 's'} · paste into any agent session`));
    const close = iconButton({ name: 'close', tip: 'Close · Esc' });
    close.addEventListener('click', () => onClose?.());
    head.append(close);

    const area = el('textarea');
    area.readOnly = true;
    area.value = text;
    area.spellcheck = false;
    area.setAttribute('aria-label', 'The prompt');

    const foot = el('div', 'modal-foot');
    const hint = el('div', 'hint');
    const status = el('div', 'status pending');
    status.append(el('span', '', 'Sending to the agent…'));
    hint.append(status);
    const closeBtn = button({ label: 'Close', variant: 'btn-ghost' });
    const copyBtn = button({
      name: 'copy',
      label: 'Copy',
      variant: 'btn-submit',
      tip: `${shortcut(this.keys, 'C')} copies the selection`,
    });
    copyBtn.addEventListener('click', async () => {
      const ok = await onCopy?.(text);
      const label = copyBtn.querySelector('span');
      if (ok) {
        label.textContent = 'Copied';
        setTimeout(() => {
          if (copyBtn.isConnected) label.textContent = 'Copy';
        }, 1600);
      } else {
        area.focus();
        area.select();
        status.className = 'status off';
        status.textContent = `Press ${shortcut(this.keys, 'C')} to copy the selected text.`;
      }
    });
    closeBtn.addEventListener('click', () => onClose?.());
    foot.append(hint, closeBtn, copyBtn);

    box.append(head, area, foot);
    modal.append(box);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) onClose?.();
    });
    this.root.append(modal);
    this.modalEl = modal;
    area.focus();
    area.setSelectionRange(0, 0);
    area.scrollTop = 0;
  }

  /**
   * Did the submission reach an agent? The modal opens while the answer is still
   * in flight, so it can say "sending", then either "sent" or "copy it".
   */
  setDelivery(delivered) {
    const status = this.modalEl?.querySelector('.status');
    if (!status) return;
    status.className = `status ${delivered ? 'ok' : 'off'}`;
    status.replaceChildren(
      icon(delivered ? 'check' : 'copy', 13),
      el('span', '', delivered ? 'Sent to the agent' : 'No agent attached — copy it into a session'),
    );
  }

  hidePrompt() {
    this.modalEl?.remove();
    this.modalEl = null;
  }

  hasPrompt() {
    return !!this.modalEl;
  }

  toast(message, ms = 2600) {
    this.toastEl?.remove();
    const node = el('div', 'toast', message);
    this.root.append(node);
    this.toastEl = node;
    setTimeout(() => {
      if (this.toastEl === node) {
        node.remove();
        this.toastEl = null;
      }
    }, ms);
  }
}
