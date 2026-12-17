'use strict';
// Simulation test for canvas-right-drag.
// Mock DOM with capture/target/bubble propagation + a port of Obsidian 1.15.1's
// real Canvas right-drag / contextmenu code extracted from obsidian-1.15.1.asar.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let failures = 0, passes = 0;
function check(name, cond, detail) {
  if (cond) { passes++; console.log('  PASS', name); }
  else { failures++; console.log('  FAIL', name, detail !== undefined ? JSON.stringify(detail, (k, v) => (v instanceof Node || k === 'ownerDocument' || k === 'parentNode' || k === 'target') ? (v && v.tag) || '[node]' : v) : ''); }
}

// ---------------- mock DOM ----------------
class Ev {
  constructor(type, init = {}) {
    this.type = type;
    Object.assign(this, { bubbles: false, cancelable: false, button: 0, buttons: 0, clientX: 0, clientY: 0,
      screenX: 0, screenY: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      ctrlKey: false, altKey: false, metaKey: false, shiftKey: false }, init);
    this.defaultPrevented = false;
    this._stopped = false; this._stoppedImm = false;
    this.target = null;
  }
  preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
  stopPropagation() { this._stopped = true; }
  stopImmediatePropagation() { this._stopped = true; this._stoppedImm = true; }
}
class MouseEvent extends Ev {}

class Node {
  constructor(doc) { this.ownerDocument = doc; this.parentNode = null; this.children = []; this.listeners = []; this.nodeType = 1; this.isConnected = true; this.classes = new Set(); }
  get parentElement() { return this.parentNode; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  addEventListener(type, fn, opts) {
    const capture = opts === true || (opts && opts.capture);
    this.listeners.push({ type, fn, capture: !!capture });
  }
  removeEventListener(type, fn, opts) {
    const capture = opts === true || (opts && opts.capture);
    this.listeners = this.listeners.filter(l => !(l.type === type && l.fn === fn && l.capture === !!capture));
  }
  dispatchEvent(ev) {
    ev.target = this;
    const chain = [];
    for (let n = this; n; n = n.parentNode) chain.push(n);
    const invoke = (node, capture, isTarget) => {
      for (const l of node.listeners.slice()) {
        if (l.type !== ev.type) continue;
        if (!isTarget && l.capture !== capture) continue;
        if (isTarget && l.capture !== capture) continue;
        l.fn.call(node, ev);
        if (ev._stoppedImm) break;
      }
    };
    for (let i = chain.length - 1; i >= 1; i--) { if (ev._stopped) break; invoke(chain[i], true, false); }
    if (!ev._stopped) invoke(this, true, true);
    if (!ev._stopped) invoke(this, false, true);
    if (ev.bubbles) for (let i = 1; i < chain.length; i++) { if (ev._stopped) break; invoke(chain[i], false, false); }
    return !ev.defaultPrevented;
  }
  closest(sel) {
    for (let n = this; n; n = n.parentNode) if (n.nodeType === 1 && n.matches(sel)) return n;
    return null;
  }
  matches(sel) {
    return sel.split(',').map(s => s.trim()).some(s => {
      if (s.startsWith('.')) return this.classes.has(s.slice(1));
      return this.tag === s;
    });
  }
  hasClass(c) { return this.classes.has(c); }
  addClass(c) { this.classes.add(c); }
  toggleClass(c, v) { if (v) this.classes.add(c); else this.classes.delete(c); }
}

function makeWindow() {
  const win = new Node(null);
  win.tag = 'window';
  const doc = new Node(null);
  doc.tag = '#document'; doc.nodeType = 9; doc.defaultView = win; doc.ownerDocument = doc;
  win.appendChild(doc);
  win.setTimeout = setTimeout; win.clearTimeout = clearTimeout;
  win.document = doc;
  return { win, doc };
}

function el(doc, tag, classes, parent) {
  const n = new Node(doc); n.tag = tag; (classes || []).forEach(c => n.classes.add(c));
  if (parent) parent.appendChild(n);
  return n;
}

// ---------------- Obsidian 1.15.1 Canvas port ----------------
// Source (obsidian-1.15.1.asar app.js):
//  Zi drag helper, Tl suppress-next-event, canvas onPriorityPointerdown,
//  wrapper/node/edge/selection contextmenu handlers, panBy.
const FY = () => {};
function Ni(o) { return { x: o.clientX, y: o.clientY }; }
function or(o, t) { return Math.hypot(o.x - t.x, o.y - t.y); }
function Zi(o, t, e = 5) {
  if (!o.isPrimary) return FY;
  let i = null;
  if (e === 0 && (i = t(), !i)) return FY;
  let r = o.view, n = Ni(o),
    a = f => { if (f.pointerId === o.pointerId) { if (!i) { if (or(n, Ni(f)) < e) return; if (i = t(), !i) { p(); return; } } i && i.move && i.move(f); } },
    s = f => { f.button !== o.button || f.pointerId !== o.pointerId || (p(), i && i.end && i.end(f)); },
    l = f => { f.pointerId === o.pointerId && (p(), i && i.cancel && i.cancel()); },
    c = f => { p(); i && i.end && i.end(f); },
    d = () => { p(); i && i.cancel && i.cancel(); },
    h = f => { f.key === 'Escape' && (p(), i && i.cancel && i.cancel()); },
    u = f => {},
    p = () => {
      r.removeEventListener('pointermove', a); r.removeEventListener('pointerup', s);
      r.removeEventListener('pointercancel', l); r.removeEventListener('dragstart', c);
      r.removeEventListener('drop', c); r.removeEventListener('contextmenu', d);
      i && i.cleanup && i.cleanup();
    };
  r.addEventListener('pointermove', a); r.addEventListener('pointerup', s);
  r.addEventListener('pointercancel', l); r.addEventListener('dragstart', c);
  r.addEventListener('drop', c); r.addEventListener('contextmenu', d);
  return p;
}
function Tl(o, t) {
  let e = n => { n.preventDefault(); n.stopPropagation(); n.stopImmediatePropagation(); },
    i = () => { o.removeEventListener(t, e, { capture: true }); clearTimeout(r); },
    r = setTimeout(i, 0);
  o.addEventListener(t, e, { capture: true });
}

function makeCanvas(win, doc, parent, isMacOS, rect) {
  const canvas = { x: 0, y: 0, scale: 1, isDragging: false, readonly: false, selection: new Set(), menus: [], panCalls: 0 };
  const wrapper = el(doc, 'div', ['canvas-wrapper'], parent);

  canvas.wrapperEl = wrapper;
  canvas.canvasRect = rect; // {cx, cy}
  canvas.posFromEvt = t => ({ x: canvas.x + (t.clientX - rect.cx) / canvas.scale, y: canvas.y + (t.clientY - rect.cy) / canvas.scale });
  canvas.markViewportChanged = () => {};
  canvas.panBy = (t, e) => { canvas.panCalls++; canvas.x += t; canvas.y += e; canvas.tx = canvas.x; canvas.ty = canvas.y; canvas.markViewportChanged(); };
  canvas.setDragging = t => { if (canvas.isDragging !== t) { canvas.isDragging = t; wrapper.toggleClass('is-dragging', t); } };
  canvas.deselectAll = () => {};
  // verbatim logic:
  canvas.onPriorityPointerdown = t => {
    if (t.pointerType === 'mouse') {
      if (t.button === 1) {
        t.preventDefault();
        let e = canvas.posFromEvt(t);
        canvas.setDragging(true), Zi(t, () => ({ move: i => { let r = canvas.posFromEvt(i); canvas.panBy(e.x - r.x, e.y - r.y); }, end: i => { i.preventDefault(); }, cleanup: () => { canvas.setDragging(false); } }), 0);
      }
      if (t.button === 2 || isMacOS && t.button === 1 && t.ctrlKey) {
        t.preventDefault();
        let e = canvas.posFromEvt(t);
        Zi(t, () => (canvas.setDragging(true), { move: i => { let r = canvas.posFromEvt(i); canvas.panBy(e.x - r.x, e.y - r.y); }, cleanup: () => { Tl(canvas.wrapperEl, 'contextmenu'); canvas.setDragging(false); } }));
      }
    }
  };
  canvas.onContextMenu = t => {
    if (t.defaultPrevented || t.target !== canvas.wrapperEl || canvas.readonly) return;
    t.preventDefault(); canvas.menus.push({ kind: 'background', target: t.target, x: t.clientX, y: t.clientY });
  };
  wrapper.addEventListener('pointerdown', canvas.onPriorityPointerdown.bind(canvas), { capture: true });
  wrapper.addEventListener('contextmenu', canvas.onContextMenu.bind(canvas));

  const node = el(doc, 'div', ['canvas-node'], wrapper);
  const nodeInner = el(doc, 'div', ['canvas-node-content'], node);
  node.addEventListener('contextmenu', t => { if (t.defaultPrevented) return; canvas.menus.push({ kind: 'node', target: t.target, x: t.clientX, y: t.clientY }); });
  const edge = el(doc, 'g', ['canvas-edge'], wrapper);
  edge.addEventListener('contextmenu', t => { if (t.defaultPrevented) return; canvas.menus.push({ kind: 'edge', target: t.target, x: t.clientX, y: t.clientY }); t.preventDefault(); });
  const sel = el(doc, 'div', ['canvas-selection'], wrapper);
  sel.addEventListener('contextmenu', t => { canvas.menus.push({ kind: 'selection', target: t.target, x: t.clientX, y: t.clientY }); t.preventDefault(); });
  const bg = el(doc, 'svg', ['canvas-background'], wrapper);
  canvas.bg = bg; wrapper.bg = bg;
  canvas.node = node; canvas.nodeInner = nodeInner; canvas.edge = edge; canvas.sel = sel;
  return canvas;
}

// ---------------- load plugin ----------------
const pluginSrc = fs.readFileSync(path.resolve(process.argv[2] || path.join(__dirname, '..', 'main.js')), 'utf8');
function loadPlugin(env) {
  const handlers = {};
  // Mirrors Obsidian 1.15.1 Component: registerDomEvent adds the listener and
  // registers its removal; unload() runs registered cleanups, then onunload().
  class Plugin {
    constructor() { this.app = env.app; this._events = []; }
    registerEvent() {}
    registerDomEvent(el, type, fn, opts) {
      el.addEventListener(type, fn, opts);
      this._events.push(() => el.removeEventListener(type, fn, opts));
    }
    unload() {
      const evs = this._events; this._events = [];
      while (evs.length > 0) evs.pop()();
      this.onunload();
    }
  }
  const module = { exports: {} };
  const sandbox = {
    require: (m) => { if (m === 'obsidian') return { Plugin }; throw new Error('unexpected require ' + m); },
    module, exports: module.exports,
    document: env.doc, window: env.win, MouseEvent, WeakSet, Map, Math, setTimeout, clearTimeout, console,
  };
  vm.createContext(sandbox);
  vm.runInContext(pluginSrc, sandbox);
  const P = module.exports.default || module.exports; // esbuild default-export interop (Obsidian does the same)
  const p = new P();
  env.app.workspace.on = (name, cb) => { handlers[name] = cb; return {}; };
  return { plugin: p, handlers };
}

// ---------------- event helpers ----------------
function ptr(type, target, x, y, button, extra = {}) {
  const win = target.ownerDocument.defaultView;
  const buttons = type === 'pointerup' ? 0 : (button === 2 ? 2 : button === 1 ? 4 : 1);
  const e = new Ev(type, Object.assign({ bubbles: true, cancelable: true, clientX: x, clientY: y, screenX: x, screenY: y, button, buttons }, extra));
  e.view = win;
  target.dispatchEvent(e);
  return e;
}
function ctx(target, x, y) {
  const win = target.ownerDocument.defaultView;
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, screenX: x, screenY: y, button: 2 });
  e.view = win;
  target.dispatchEvent(e);
  return e;
}
const tick = () => new Promise(r => setTimeout(r, 5));

function setup(isMacOS, withPlugin) {
  const { win, doc } = makeWindow();
  const body = el(doc, 'body', [], doc);
  const app = { workspace: { on: () => ({}) } };
  const env = { win, doc, app };
  let loaded = null;
  if (withPlugin) { loaded = loadPlugin(env); }
  const canvas = makeCanvas(win, doc, body, isMacOS, { cx: 100, cy: 50 });
  canvas.scale = 0.5; // zoomed out: canvas delta = screen delta / 0.5
  const note = el(doc, 'div', ['markdown-view'], body);
  return { win, doc, body, canvas, note, loaded, env };
}

async function run() {
  console.log('Scenario A: macOS baseline WITHOUT plugin (documents the bug)');
  {
    const { canvas } = setup(true, false);
    ptr('pointerdown', canvas.wrapperEl, 300, 300, 2);
    ctx(canvas.wrapperEl, 300, 300);
    ptr('pointermove', canvas.wrapperEl, 340, 320, -1, { buttons: 2 });
    ptr('pointerup', canvas.wrapperEl, 340, 320, 2);
    check('macOS without plugin: right-drag does NOT pan', canvas.x === 0 && canvas.y === 0, { x: canvas.x, y: canvas.y });
    check('macOS without plugin: menu opens immediately on press', canvas.menus.length === 1, canvas.menus);
  }

  console.log('Scenario B: macOS drag WITH plugin');
  {
    const { canvas, loaded } = setup(true, true);
    await loaded.plugin.onload();
    ptr('pointerdown', canvas.nodeInner, 300, 300, 2);
    ctx(canvas.nodeInner, 300, 300);
    check('menu suppressed on press', canvas.menus.length === 0, canvas.menus);
    ptr('pointermove', canvas.nodeInner, 303, 302, -1, { buttons: 2 }); // < 5px
    check('below 5px threshold: no pan yet', canvas.panCalls === 0);
    ptr('pointermove', canvas.nodeInner, 320, 310, -1, { buttons: 2 });
    ptr('pointermove', canvas.nodeInner, 340, 330, -1, { buttons: 2 });
    check('grabbing cursor class while panning (Obsidian is-dragging)', canvas.wrapperEl.hasClass('is-dragging'));
    ptr('pointerup', canvas.nodeInner, 340, 330, 2);
    await tick();
    // expected: panBy(pos(prev) - pos(cur)) each move; total = -(340-300)/0.5, -(330-300)/0.5 (moves measured from previous position by Obsidian)
    check('canvas panned by exact Obsidian delta (-80, -60) at scale 0.5', Math.abs(canvas.x + 80) < 1e-9 && Math.abs(canvas.y + 60) < 1e-9, { x: canvas.x, y: canvas.y });
    check('panned exactly once per move (no double pan)', canvas.panCalls === 2, canvas.panCalls);
    check('no menu after drag', canvas.menus.length === 0, canvas.menus);
    check('dragging state cleared', !canvas.wrapperEl.hasClass('is-dragging'));
  }

  console.log('Scenario C: macOS short right-click WITH plugin, each target type');
  for (const [name, pick, kind] of [
    ['background', c => c.wrapperEl, 'background'],
    ['node', c => c.nodeInner, 'node'],
    ['edge', c => c.edge, 'edge'],
    ['selection', c => c.sel, 'selection'],
  ]) {
    const { canvas, loaded } = setup(true, true);
    await loaded.plugin.onload();
    const t = pick(canvas);
    ptr('pointerdown', t, 310, 305, 2);
    ctx(t, 310, 305);
    ptr('pointerup', t, 311, 305, 2); // 1px jitter
    await tick();
    check(name + ': exactly one menu', canvas.menus.length === 1, canvas.menus);
    check(name + ': menu kind = ' + kind, canvas.menus[0] && canvas.menus[0].kind === kind, canvas.menus);
    check(name + ': menu on original target at press position', canvas.menus[0] && canvas.menus[0].target === t && canvas.menus[0].x === 310 && canvas.menus[0].y === 305, canvas.menus);
    check(name + ': no pan', canvas.panCalls === 0);
  }

  console.log('Scenario D: Windows drag WITH plugin (Obsidian already pans; no double pan)');
  {
    const base = setup(false, false);
    ptr('pointerdown', base.canvas.wrapperEl, 300, 300, 2);
    ptr('pointermove', base.canvas.wrapperEl, 320, 310, -1, { buttons: 2 });
    ptr('pointermove', base.canvas.wrapperEl, 340, 330, -1, { buttons: 2 });
    ptr('pointerup', base.canvas.wrapperEl, 340, 330, 2);
    ctx(base.canvas.wrapperEl, 340, 330);
    await tick();

    const { canvas, loaded } = setup(false, true);
    await loaded.plugin.onload();
    ptr('pointerdown', canvas.wrapperEl, 300, 300, 2);
    ptr('pointermove', canvas.wrapperEl, 320, 310, -1, { buttons: 2 });
    ptr('pointermove', canvas.wrapperEl, 340, 330, -1, { buttons: 2 });
    ptr('pointerup', canvas.wrapperEl, 340, 330, 2);
    ctx(canvas.wrapperEl, 340, 330);
    await tick();
    check('Windows baseline pans', base.canvas.panCalls === 2, base.canvas.panCalls);
    check('Windows with plugin: same pan as without plugin (no double pan)', canvas.x === base.canvas.x && canvas.y === base.canvas.y && canvas.panCalls === base.canvas.panCalls, { with: [canvas.x, canvas.y, canvas.panCalls], without: [base.canvas.x, base.canvas.y, base.canvas.panCalls] });
    check('Windows with plugin: no menu after drag', canvas.menus.length === 0, canvas.menus);
  }

  console.log('Scenario E: Windows short right-click WITH plugin');
  for (const [name, pick, kind] of [['background', c => c.wrapperEl, 'background'], ['node', c => c.nodeInner, 'node']]) {
    const { canvas, loaded } = setup(false, true);
    await loaded.plugin.onload();
    const t = pick(canvas);
    ptr('pointerdown', t, 310, 305, 2);
    ptr('pointerup', t, 310, 305, 2);
    ctx(t, 310, 305);
    await tick();
    check('Windows ' + name + ': exactly one native menu, not duplicated', canvas.menus.length === 1 && canvas.menus[0].kind === kind, canvas.menus);
  }

  console.log('Scenario F: untouched inputs');
  {
    const { canvas, note, loaded } = setup(true, true);
    await loaded.plugin.onload();
    // left click drag on background
    ptr('pointerdown', canvas.wrapperEl, 300, 300, 0);
    ptr('pointermove', canvas.wrapperEl, 350, 350, -1, { buttons: 1 });
    ptr('pointerup', canvas.wrapperEl, 350, 350, 0);
    check('left button: no pan by right-drag logic', canvas.panCalls === 0);
    // middle click drag
    ptr('pointerdown', canvas.wrapperEl, 300, 300, 1);
    ptr('pointermove', canvas.wrapperEl, 320, 300, -1, { buttons: 4 });
    ptr('pointerup', canvas.wrapperEl, 320, 300, 1);
    check('middle button: Obsidian middle pan unchanged (-40 at scale .5)', canvas.panCalls === 1 && canvas.x === -40, { calls: canvas.panCalls, x: canvas.x });
    // contextmenu outside canvas (e.g. ctrl-click / keyboard menu in a note)
    const before = canvas.menus.length;
    const e = ctx(note, 10, 10);
    check('non-canvas contextmenu not prevented', !e.defaultPrevented);
    // right-click in note then release: nothing replayed
    ptr('pointerdown', note, 10, 10, 2);
    const e2 = ctx(note, 10, 10);
    ptr('pointerup', note, 10, 10, 2);
    check('non-canvas right press: contextmenu untouched', !e2.defaultPrevented);
    // keyboard context-menu key on canvas (no right button held)
    ctx(canvas.wrapperEl, 200, 200);
    check('canvas keyboard/menu key still opens background menu', canvas.menus.length === before + 1, canvas.menus);
  }

  console.log('Scenario G: popout window + unload');
  {
    const { loaded, env } = setup(true, true);
    await loaded.plugin.onload();
    const pop = makeWindow();
    const body = el(pop.doc, 'body', [], pop.doc);
    loaded.handlers['window-open']({}, pop.win);
    const c2 = makeCanvas(pop.win, pop.doc, body, true, { cx: 0, cy: 0 });
    ptr('pointerdown', c2.wrapperEl, 50, 50, 2);
    ctx(c2.wrapperEl, 50, 50);
    ptr('pointermove', c2.wrapperEl, 80, 50, -1, { buttons: 2 });
    ptr('pointerup', c2.wrapperEl, 80, 50, 2);
    await tick();
    check('popout canvas: right-drag pans (-30, 0)', c2.panCalls === 1 && c2.x === -30 && c2.menus.length === 0, { x: c2.x, menus: c2.menus });
    ptr('pointerdown', c2.wrapperEl, 50, 50, 2);
    ctx(c2.wrapperEl, 50, 50);
    ptr('pointerup', c2.wrapperEl, 50, 50, 2);
    check('popout canvas: short right-click opens menu', c2.menus.length === 1, c2.menus);

    loaded.plugin.unload(); // Obsidian calls Component.unload() when a plugin is disabled
    const c3 = c2;
    ptr('pointerdown', c3.wrapperEl, 50, 50, 2);
    ctx(c3.wrapperEl, 50, 50);
    ptr('pointermove', c3.wrapperEl, 90, 50, -1, { buttons: 2 });
    ptr('pointerup', c3.wrapperEl, 90, 50, 2);
    await tick();
    check('after unload: macOS behaviour back to baseline (no pan, menu on press)', c3.panCalls === 1 && c3.menus.length === 2, { calls: c3.panCalls, menus: c3.menus.length });
    const count = pop.win.listeners.length + pop.doc.listeners.length;
    check('after unload: plugin listeners removed from popout window', !pop.win.listeners.some(l => /onPointer|onContextMenu/.test(l.fn.name)), pop.win.listeners.map(l => l.type));
  }

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}
run();
