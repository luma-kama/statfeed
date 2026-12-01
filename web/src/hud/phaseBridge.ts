// web/src/hud/phaseBridge.ts
// The HUD tells the page that frames it which phase it is in, so the site's live-preview page can light the
// matching card — the site does NOT read the frame's DOM. Contract: `{ type: 'statfeed:phase', phase }`.
//
// Only the phase travels, and only to a parent of the SAME origin: on Pages the frame is same-origin
// (`/app/hud`), and a page of another origin that frames the HUD gets nothing. The target origin used to be `'*'`.
export function announcePhase(phase: string, win: Window = window): void {
  if (win.parent === win) return; // a top-level page (the OBS browser source, the portal): nobody to tell
  const ownOrigin = win.location.origin;
  // an opaque origin (a sandboxed frame) serializes as "null": not a valid target, and nobody else shares it
  if (ownOrigin === 'null') return;
  win.parent.postMessage({ type: 'statfeed:phase', phase }, ownOrigin);
}
