// web/src/hud/skins/registry.ts
// Central registry of HUD skins. Each skin is a visual-only package under
// skins/<id>/ (manifest.ts + tokens.css + skin.css), scoped via data-theme="<id>"
// on the root (see useSkin.ts). Adding a skin = create the folder, register the
// manifest here and import its tokens.css/skin.css in Hud.tsx.
import type { SkinManifest } from './types';
import { hasOwnKey } from '../maskNames';
import { manifest as reference } from './reference/manifest';
import { manifest as broadcast } from './broadcast/manifest';

export const SKINS: Record<string, SkinManifest> = {
  [reference.id]: reference,
  [broadcast.id]: broadcast,
};

// The default skin is Broadcast (the on-air one). reference stays as base/debug.
export const DEFAULT_SKIN = broadcast.id;

export function isSkin(id: string | null | undefined): boolean {
  return typeof id === 'string' && hasOwnKey(SKINS, id);
}
