// @vitest-environment jsdom
// web/src/hud/frameShape.sweep.live.test.tsx — the `live` frame, with a goal on it (the biggest frame: see frameShape.sweepKit.tsx)
import { defineSweep } from './frameShape.sweepKit';

defineSweep('frame sweep: live frame with a goal', ['live (with goal)']);
