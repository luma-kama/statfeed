// web/src/hud/goalMoment.ts
// Re-export only: the rule (taxonomy, LEVERAGE_GATE, types) moved to
// shared/goal-moment.ts so the server's career
// count and the HUD's live chip run the SAME function — never duplicate this taxonomy
// here again. GoalReplay.tsx keeps importing from './goalMoment' unchanged.
export * from '../../../shared/goal-moment.js';
