import type { Db } from './db.js';

// `doc` is an opaque JSON blob to the server at this stage (E3) — the internal schema of
// the layout document (phase/widget/cell) belongs to E4 and isn't validated here, only
// "is valid JSON and fits under the cap". The document is a DIFF from the default,
// so typically a few dozen entries — 256 KiB gives two orders of
// magnitude of headroom over that, without letting the table turn into a giant-blob dump.
export const MAX_DOC_BYTES = 256 * 1024;

const MAX_NAME_LEN = 100;

export interface ApiError { error: string; code: string }
export interface LayoutSummary { id: number; name: string; updatedAt: string }
export interface Layout { id: number; name: string; doc: unknown; updatedAt: string }

function docByteLength(doc: unknown): number {
  return Buffer.byteLength(JSON.stringify(doc), 'utf8');
}

/** Validates name/doc for create or update; returns {error, code} or null if valid. */
export function validateLayoutInput(b: { name: unknown; doc: unknown }): ApiError | null {
  if (typeof b.name !== 'string' || !b.name.trim()) return { error: 'name is required', code: 'name_required' };
  if (b.name.length > MAX_NAME_LEN) return { error: `name too long (max ${MAX_NAME_LEN})`, code: 'name_too_long' };
  if (b.doc === undefined) return { error: 'doc is required', code: 'doc_required' };
  if (docByteLength(b.doc) > MAX_DOC_BYTES) return { error: `doc too large (max ${MAX_DOC_BYTES} bytes)`, code: 'doc_too_large' };
  return null;
}

export function listLayouts(db: Db): LayoutSummary[] {
  return db.prepare('SELECT id, name, updated_at AS updatedAt FROM layouts ORDER BY updated_at DESC').all() as LayoutSummary[];
}

export function getLayout(db: Db, id: number): Layout | undefined {
  const row = db.prepare('SELECT id, name, doc, updated_at AS updatedAt FROM layouts WHERE id = ?').get(id) as
    | { id: number; name: string; doc: string; updatedAt: string }
    | undefined;
  if (!row) return undefined;
  let doc: unknown = null;
  try { doc = JSON.parse(row.doc); } catch { /* corrupted doc — return null instead of crashing the route */ }
  return { id: row.id, name: row.name, doc, updatedAt: row.updatedAt };
}

export function createLayout(db: Db, name: string, doc: unknown): Layout {
  const updatedAt = new Date().toISOString();
  const id = Number(
    db.prepare('INSERT INTO layouts (name, doc, updated_at) VALUES (?, ?, ?)').run(name, JSON.stringify(doc), updatedAt).lastInsertRowid,
  );
  return { id, name, doc, updatedAt };
}

export function updateLayout(db: Db, id: number, name: string, doc: unknown): void {
  db.prepare('UPDATE layouts SET name = ?, doc = ?, updated_at = ? WHERE id = ?').run(name, JSON.stringify(doc), new Date().toISOString(), id);
}

export function deleteLayout(db: Db, id: number): void {
  db.prepare('DELETE FROM layouts WHERE id = ?').run(id);
}
