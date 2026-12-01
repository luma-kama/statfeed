// @vitest-environment jsdom
// web/src/hud/frameShape.sweep.early.test.tsx — the first `live` frame (no goal yet) and the `goal` frame (see frameShape.sweepKit.tsx)
import { defineSweep } from './frameShape.sweepKit';

defineSweep('frame sweep: live frame before the first goal, goal frame', ['live (no goal yet)', 'goal']);
