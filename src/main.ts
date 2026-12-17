import { Plugin } from 'obsidian';

/*
 * Canvas Right-Click Drag
 *
 * Canvas already pans on right-button drag (capture-phase "pointerdown",
 * button === 2, on .canvas-wrapper). Its drag helper, however, listens for
 * "contextmenu" on the window and aborts the drag when that event arrives.
 * On Windows/Linux "contextmenu" fires on mouse release, so the drag works.
 * On macOS "contextmenu" fires right after the right-button press, so the drag
 * is cancelled immediately and the menu opens.
 *
 * This plugin does NOT pan by itself. While the right button is held down inside
 * a canvas, it swallows "contextmenu" events in the capture phase on the window,
 * so Canvas's own right-drag keeps running (same deltas, same 5px threshold,
 * same grabbing cursor). On release:
 *   - pointer moved >= 5px (Canvas's own threshold): nothing else; no menu.
 *   - pointer did not move: re-dispatch a "contextmenu" MouseEvent on the
 *     original target, so Canvas shows its normal menu for the background,
 *     a node, an edge or a multi-selection.
 *
 * TypeScript port of the verified 1.0.0 build; behavior is unchanged. The only
 * structural difference is that listeners are registered with
 * this.registerDomEvent(), so they are removed automatically when the plugin
 * unloads.
 */

const DRAG_THRESHOLD = 5; // px, same as the Canvas drag helper default
const IGNORE_SELECTOR = '.menu, .modal-container, .suggestion-container, .prompt';
const CAPTURE: AddEventListenerOptions = { capture: true };

interface RightDragSession {
	wrapper: Element;
	target: EventTarget | null;
	pointerId: number | undefined;
	x: number;
	y: number;
	screenX: number;
	screenY: number;
	ctrlKey: boolean;
	altKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	moved: boolean;
	suppressed: boolean;
}

/** Returns the target if it supports Element.closest(), like the original JS check. */
function closestCapable(target: EventTarget | null): Element | null {
	if (target && typeof (target as Partial<Element>).closest === 'function') {
		return target as Element;
	}
	return null;
}

export default class CanvasRightDragPlugin extends Plugin {
	private sessions = new Map<Window, RightDragSession>(); // window -> session
	private attachedWindows = new Set<Window>();
	private replayEvents = new WeakSet<Event>();

	onload(): void {
		this.attachWindow(window);
		this.registerEvent(
			this.app.workspace.on('window-open', (_win, win) => {
				if (win && win.document) this.attachWindow(win);
			}),
		);
		this.registerEvent(
			this.app.workspace.on('window-close', (_win, win) => {
				if (win && win.document) this.detachWindow(win);
			}),
		);
	}

	onunload(): void {
		this.attachedWindows.clear();
		this.sessions.clear();
	}

	private attachWindow(win: Window): void {
		if (!win || this.attachedWindows.has(win)) return;
		this.attachedWindows.add(win);
		this.registerDomEvent(win, 'pointerdown', (e) => this.onPointerDown(win, e), CAPTURE);
		this.registerDomEvent(win, 'pointermove', (e) => this.onPointerMove(win, e), CAPTURE);
		this.registerDomEvent(win, 'pointerup', (e) => this.onPointerUp(win, e), CAPTURE);
		this.registerDomEvent(win, 'pointercancel', (e) => this.onPointerCancel(win, e), CAPTURE);
		this.registerDomEvent(win, 'contextmenu', (e) => this.onContextMenu(win, e), CAPTURE);
		this.registerDomEvent(win, 'blur', () => {
			this.sessions.delete(win);
		});
	}

	private detachWindow(win: Window): void {
		// Listeners themselves are owned by registerDomEvent and removed on unload;
		// a closed popout window takes its listeners with it.
		this.attachedWindows.delete(win);
		this.sessions.delete(win);
	}

	private onPointerDown(win: Window, e: PointerEvent): void {
		if (e.pointerType && e.pointerType !== 'mouse') return;
		if (e.button !== 2 || e.isPrimary === false) return;
		const target = closestCapable(e.target);
		if (!target) return;
		if (target.closest(IGNORE_SELECTOR)) return;
		const wrapper = target.closest('.canvas-wrapper');
		if (!wrapper) return;
		this.sessions.set(win, {
			wrapper,
			target: e.target,
			pointerId: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			screenX: e.screenX,
			screenY: e.screenY,
			ctrlKey: e.ctrlKey,
			altKey: e.altKey,
			metaKey: e.metaKey,
			shiftKey: e.shiftKey,
			moved: false,
			suppressed: false,
		});
	}

	private onPointerMove(win: Window, e: PointerEvent): void {
		const s = this.sessions.get(win);
		if (!s || s.moved) return;
		if (e.pointerId !== undefined && s.pointerId !== undefined && e.pointerId !== s.pointerId) return;
		if (Math.hypot(e.clientX - s.x, e.clientY - s.y) >= DRAG_THRESHOLD) s.moved = true;
	}

	private onPointerUp(win: Window, e: PointerEvent): void {
		const s = this.sessions.get(win);
		if (!s || e.button !== 2) return;
		this.sessions.delete(win);
		if (!s.suppressed || s.moved) return;
		if (Math.hypot(e.clientX - s.x, e.clientY - s.y) >= DRAG_THRESHOLD) return;
		// Short right-click on macOS: the menu event was swallowed on press; replay it now.
		this.replayContextMenu(win, s);
	}

	private onPointerCancel(win: Window, e: PointerEvent): void {
		const s = this.sessions.get(win);
		if (!s) return;
		if (e.pointerId === undefined || s.pointerId === undefined || e.pointerId === s.pointerId) {
			this.sessions.delete(win);
		}
	}

	private onContextMenu(win: Window, e: MouseEvent): void {
		if (this.replayEvents.has(e)) return;
		const s = this.sessions.get(win);
		if (!s) return; // Right button not held: Windows/Linux release-time menu, keyboard menu, etc.
		const target = closestCapable(e.target);
		if (target && target.closest(IGNORE_SELECTOR)) return;
		// macOS fires this right after the right-button press. Hide it from the
		// Canvas drag helper (which would abort the right-drag) and from the menu handlers.
		e.preventDefault();
		e.stopPropagation();
		e.stopImmediatePropagation();
		s.suppressed = true;
	}

	private replayContextMenu(win: Window, s: RightDragSession): void {
		let target: EventTarget | null = s.target;
		if (target && (target as Node).nodeType === 3) target = (target as Node).parentElement; // text node
		if (!target || !(target as Node).isConnected) target = s.wrapper;
		const ev = new MouseEvent('contextmenu', {
			bubbles: true,
			cancelable: true,
			composed: true,
			view: win,
			detail: 0,
			button: 2,
			buttons: 0,
			clientX: s.x,
			clientY: s.y,
			screenX: s.screenX,
			screenY: s.screenY,
			ctrlKey: s.ctrlKey,
			altKey: s.altKey,
			metaKey: s.metaKey,
			shiftKey: s.shiftKey,
		});
		this.replayEvents.add(ev);
		target.dispatchEvent(ev);
	}
}
