// web/src/hud/skins/reference/manifest.ts
import type { SkinManifest } from '../types';

// The base skin: the HUD's current look. Its "tokens" are the defaults from
// skins/tokens.css's :root — no override (skin.css is deliberately empty).
// Serves as the contract's skeleton and a debug baseline.
export const manifest: SkinManifest = {
  id: 'reference',
  name: 'Reference',
  version: '1.0.0',
  description: 'A aparência atual do HUD — base do contrato e de debug.',
};
