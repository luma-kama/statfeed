// @vitest-environment jsdom
// web/src/hud/frameShape.sweep.events.test.tsx — every other message type the reducer handles (see frameShape.sweepKit.tsx)
import { defineSweep } from './frameShape.sweepKit';

defineSweep('frame sweep: feed, reencontro, phase, match-ended, session-ended, status, tournament-advance, sfs-ledger', [
  'feed (Goal)',
  'feed (Shot)',
  'reencontro',
  'phase',
  'match-ended',
  'session-ended',
  'status',
  'tournament-advance',
  'sfs-ledger',
]);
