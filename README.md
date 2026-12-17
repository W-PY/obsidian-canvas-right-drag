# Canvas Right-Click Drag

Right-click and drag to pan the Canvas on macOS, the same way Heptabase lets you drag a whiteboard with the right mouse button. A short right-click still opens the normal context menu.

## The problem

The Canvas already supports panning by dragging with the right mouse button, and on Windows and Linux that works. On macOS it does not: macOS sends the `contextmenu` event right after the right button is pressed, and the Canvas drag helper treats that event as a reason to cancel the drag. The result is that the context menu opens instead of the canvas moving.

The usual macOS alternatives are **Space + left-drag** or **middle-button drag**.

## What it does

- **Right-click and drag** on a canvas background, card, edge, or selection pans the canvas.
- **Short right-click** (press and release without moving) opens the normal context menu for whatever is under the pointer: the background, a node, an edge, or a multi-selection.
- The movement threshold is 5 px, the same threshold the Canvas itself uses.

## How it works

The plugin does not re-implement panning. While the right button is held down inside a canvas, it swallows the early macOS `contextmenu` event in the capture phase, so the Canvas's own right-drag keeps running with its native speed, zoom handling, and grabbing cursor.

When the right button is released:

- If the pointer moved at least 5 px, nothing else happens and no menu opens.
- If the pointer did not move, the plugin re-dispatches a `contextmenu` event on the original target, so the Canvas shows its normal menu.

If no right-button press is in progress inside a canvas, the plugin does nothing. Context menus opened from the keyboard, and the release-time menus on Windows and Linux, are left untouched. It also works in canvas tabs opened in popout windows, and removes all of its listeners when disabled.

## Installation

### Community plugins

Once listed, open **Settings → Community plugins → Browse**, search for **Canvas Right-Click Drag**, then install and enable it.

### BRAT

1. Install and enable the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin.
2. Add this repository in BRAT's settings.
3. Enable **Canvas Right-Click Drag** under **Settings → Community plugins**.

### Manual

1. Download `main.js` and `manifest.json` from the latest GitHub release.
2. Copy them into `<vault>/.obsidian/plugins/canvas-right-drag/`.
3. Reload Obsidian and enable **Canvas Right-Click Drag** under **Settings → Community plugins**.

## Compatibility

- Desktop only (`isDesktopOnly: true`). The behavior it fixes only matters on macOS, but it is harmless on Windows and Linux, where right-drag already works.
- Requires Obsidian 1.4.0 or later.
- Uses only public plugin APIs and standard DOM events. No settings are needed.

## Development

```bash
npm install
npm run dev      # watch build
npm run build    # type-check and production build
npm run lint     # eslint with eslint-plugin-obsidianmd
node test/test.cjs   # simulated Canvas event tests (39 checks)
```

## License

[MIT](LICENSE)
