// Comments live in their own Yjs document (name "<project id>:comments", see server collab.ts), so viewers can
// write to it while the project's text stays read-only for them. One entry per comment in the map "comments";
// the text it is about is pinned with Yjs relative positions into the file's Y.Text, so it follows edits.
import * as Y from 'yjs';

export type Reply = { id: string; authorId: string; authorName: string; at: number; text: string };
export type CommentItem = {
  id: string; file: string; from: unknown; to: unknown; quote: string;
  authorId: string; authorName: string; at: number; text: string; resolved: boolean; replies: Reply[];
};

export const DRAFT = '__draft';

const map = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('comments');

export function readComments(doc: Y.Doc): CommentItem[] {
  const out: CommentItem[] = [];
  for (const [id, m] of map(doc)) {
    out.push({
      id, file: m.get('file') as string, from: m.get('from'), to: m.get('to'), quote: (m.get('quote') as string) ?? '',
      authorId: m.get('authorId') as string, authorName: m.get('authorName') as string, at: (m.get('at') as number) ?? 0,
      text: (m.get('text') as string) ?? '', resolved: !!m.get('resolved'),
      replies: (m.get('replies') as Y.Array<Reply> | undefined)?.toArray() ?? [],
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function addComment(doc: Y.Doc, c: Pick<CommentItem, 'file' | 'from' | 'to' | 'quote' | 'authorId' | 'authorName' | 'text'>) {
  const id = crypto.randomUUID();
  doc.transact(() => {
    const m = new Y.Map<unknown>();
    map(doc).set(id, m);
    for (const [k, v] of Object.entries({ ...c, at: Date.now(), resolved: false })) m.set(k, v);
    m.set('replies', new Y.Array<Reply>());
  });
  return id;
}

const entry = (doc: Y.Doc, id: string) => map(doc).get(id);

export function addReply(doc: Y.Doc, id: string, r: Pick<Reply, 'authorId' | 'authorName' | 'text'>) {
  (entry(doc, id)?.get('replies') as Y.Array<Reply> | undefined)?.push([{ id: crypto.randomUUID(), at: Date.now(), ...r }]);
}
export const setResolved = (doc: Y.Doc, id: string, resolved: boolean) => entry(doc, id)?.set('resolved', resolved);
/** A renamed file: the comment follows its text into the new Y.Text */
export function moveComment(doc: Y.Doc, id: string, file: string, pinned?: { from: unknown; to: unknown }) {
  doc.transact(() => {
    const m = entry(doc, id);
    m?.set('file', file);
    if (pinned) { m?.set('from', pinned.from); m?.set('to', pinned.to); }
  });
}
export const deleteComment = (doc: Y.Doc, id: string) => map(doc).delete(id);

/** The text between two offsets of a file, as positions that follow edits */
export function pin(text: Y.Text, from: number, to: number) {
  return {
    from: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, from, 0)),
    to: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, to, -1)),
  };
}

/** Where a comment is now: offsets into the file's text, or undefined if its text is gone (file deleted or replaced) */
export function placeOf(c: Pick<CommentItem, 'from' | 'to'>, text: Y.Text): [number, number] | undefined {
  const doc = text.doc;
  if (!doc) return;
  // A comment written by a broken or hostile client must never break the editor
  const at = (p: unknown) => {
    try {
      const a = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(p), doc);
      return a && a.type === text ? a.index : undefined;
    } catch {
      return undefined;
    }
  };
  const a = at(c.from);
  const b = at(c.to);
  return a === undefined || b === undefined ? undefined : [Math.min(a, b), Math.max(a, b)];
}

export function ago(at: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
