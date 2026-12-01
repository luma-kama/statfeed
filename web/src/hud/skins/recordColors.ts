// web/src/hud/skins/recordColors.ts
// Compatibility re-export — the record id → color/icon/translation-key mapping
// moved to web/src/records.ts: the portal also needs it (Bests.tsx, Manchete.tsx)
// and importing hud/ from inside the portal would cross apps. Mechanical change —
// every consumer here (Hud.tsx, Dashboard.tsx, goals.ts, recordColors.test.ts)
// stays the same, with no import to edit.
export * from '../../records';
