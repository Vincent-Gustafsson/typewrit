import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Server } from "@hocuspocus/server";
import { Database } from "@hocuspocus/extension-database";
import { eq, isNull, sql } from "drizzle-orm";
import * as Y from "yjs";
import { findUser, identityFromHeaders, type User } from "./auth.ts";
import { db } from "./db/index.ts";
import { documents, presence, projects, type ProjectType } from "./db/schema.ts";
import { roleIn } from "./projects.ts";
import { touch } from "./metrics.ts";
import { blobPath } from "./files.ts";
import { compileNow, isCompiling, lastBuild, scheduleCompile, type CompileMessage } from "./compile.ts";

// The file a new project starts with
export const FIRST_FILE: Record<ProjectType, string> = { latex: "main.tex", typst: "main.typ", markdown: "main.md" };

const templates: Record<ProjectType, string> = {
  latex: String.raw`\documentclass[a4paper]{article}
\usepackage[T1]{fontenc}

\title{My report}
\author{}
\date{\today}

\begin{document}
\maketitle

\section{Introduction}
Writing reports can be fun. Start typing, and the preview follows.

\end{document}
`,
  typst: `#set document(title: "My report")
#set page(numbering: "1")
#set heading(numbering: "1.")
#set math.equation(numbering: "(1)")

#align(center, text(17pt)[*My report*])

= Introduction
Writing reports can be fun. Start typing, and the preview follows.
`,
  markdown: `# My report

## Introduction

Writing reports can be fun. Start typing, and the preview follows.
`,
};

// A user's first project starts as a small sample report instead
const SAMPLE_DIR = new URL("./samples/", import.meta.url);
const SAMPLE_FILES: Record<ProjectType, string[]> = { latex: ["main.tex", "refs.bib"], typst: ["main.typ", "refs.bib"], markdown: ["main.md"] };

/** Stores text files (a guest's demo document) as a new project's document */
export async function storeFiles(projectId: string, texts: Record<string, string>) {
  const doc = new Y.Doc();
  const files = doc.getMap<Y.Text>("files");
  for (const [path, text] of Object.entries(texts)) files.set(path, new Y.Text(text));
  await db.insert(documents).values({ projectId, state: Y.encodeStateAsUpdate(doc) });
}

/** Stores an imported zip's files as a new project's document: text as Yjs text, the rest as uploads */
export async function storeImported(projectId: string, files: { path: string; data: Buffer; text?: string }[]) {
  const doc = new Y.Doc();
  const map = doc.getMap<Y.Text | { blob: string; size: number }>("files");
  for (const f of files) {
    if (f.text !== undefined) {
      map.set(f.path, new Y.Text(f.text));
      continue;
    }
    const blob = createHash("sha256").update(f.data).digest("hex");
    await mkdir(dirname(blobPath(projectId, blob)), { recursive: true });
    await writeFile(blobPath(projectId, blob), f.data);
    map.set(f.path, { blob, size: f.data.length });
  }
  await db.insert(documents).values({ projectId, state: Y.encodeStateAsUpdate(doc) });
}

/** Adds an imported zip's files to an open or closed project, under `folder`; live editors see them appear */
export async function addFiles(
  projectId: string,
  user: User,
  files: { path: string; data: Buffer; text?: string }[],
  folder: string,
  onExisting?: "skip" | "replace",
): Promise<{ conflicts: string[] } | { added: number; replaced: number; left: string[] }> {
  const named = files.map((f) => ({ ...f, path: folder ? `${folder}/${f.path}` : f.path }));
  const existing = new Set((await projectFiles(projectId)).map(([k]) => k));
  // A name that is a file here but a folder there (or the other way round) can never be added
  const blocked = (p: string) => [...existing].some((e) => p.startsWith(`${e}/`) || e.startsWith(`${p}/`));
  const left = named.filter((f) => blocked(f.path)).map((f) => f.path);
  const todo = named.filter((f) => !blocked(f.path));
  const conflicts = todo.filter((f) => existing.has(f.path)).map((f) => f.path);
  if (conflicts.length && !onExisting) return { conflicts };
  const blobs = new Map<string, { blob: string; size: number }>();
  for (const f of todo) {
    if (f.text !== undefined || (existing.has(f.path) && onExisting === "skip")) continue;
    const blob = createHash("sha256").update(f.data).digest("hex");
    await mkdir(dirname(blobPath(projectId, blob)), { recursive: true });
    await writeFile(blobPath(projectId, blob), f.data);
    blobs.set(f.path, { blob, size: f.data.length });
  }
  let added = 0;
  let replaced = 0;
  const connection = await collab.hocuspocus.openDirectConnection(projectId, { user });
  try {
    await connection.transact((doc) => {
      const map = doc.getMap<Y.Text | { blob: string; size: number }>("files");
      for (const f of todo) {
        const cur = map.get(f.path);
        if (cur && onExisting === "skip") continue;
        if (cur instanceof Y.Text && f.text !== undefined) {
          cur.delete(0, cur.length); // in place, so open cursors survive
          cur.insert(0, f.text);
        } else map.set(f.path, f.text !== undefined ? new Y.Text(f.text) : blobs.get(f.path)!);
        if (cur) replaced++;
        else added++;
      }
    });
  } finally {
    await connection.disconnect();
  }
  return { added, replaced, left };
}

/** Stores the sample report as a new project's document */
export async function storeSample(projectId: string, type: ProjectType) {
  const doc = new Y.Doc();
  const files = doc.getMap<Y.Text | { blob: string; size: number }>("files");
  for (const name of SAMPLE_FILES[type]) files.set(name, new Y.Text(await readFile(new URL(name, SAMPLE_DIR), "utf8")));
  const png = await readFile(new URL("plot.png", SAMPLE_DIR));
  const blob = createHash("sha256").update(png).digest("hex");
  await mkdir(dirname(blobPath(projectId, blob)), { recursive: true });
  await writeFile(blobPath(projectId, blob), png);
  files.set("plot.png", { blob, size: png.length });
  await db.insert(documents).values({ projectId, state: Y.encodeStateAsUpdate(doc) });
}

type Context = { user: User; presenceId?: number };
const latexDocs = new Set<string>(); // open LaTeX documents

export const collab = new Server<Context>({
  port: 3001,
  quiet: true,
  stopOnSignals: false,

  async onAuthenticate({ requestHeaders, documentName, connectionConfig }) {
    const identity = await identityFromHeaders(requestHeaders);
    const user = identity && (await findUser(identity.sub));
    const role = user && (await roleIn(documentName, user.id));
    if (!role || user.blockedAt) throw new Error("not a member of this project");
    connectionConfig.readOnly = role === "viewer";
    return { user };
  },

  extensions: [
    new Database({
      async fetch({ documentName }) {
        const [row] = await db.select({ state: documents.state }).from(documents).where(eq(documents.projectId, documentName));
        return row?.state ?? null;
      },
      async store({ documentName, state }) {
        await db
          .insert(documents)
          .values({ projectId: documentName, state })
          .onConflictDoUpdate({ target: documents.projectId, set: { state, updatedAt: sql`now()` } });
        await db.update(projects).set({ updatedAt: sql`now()` }).where(eq(projects.id, documentName));
      },
    }),
  ],

  async afterLoadDocument({ document, documentName }) {
    const files = document.getMap<Y.Text>("files");
    const [p] = await db.select().from(projects).where(eq(projects.id, documentName));
    if (!p) return;
    if (!files.size) document.transact(() => files.set(FIRST_FILE[p.type], new Y.Text(templates[p.type])));
    if (p.type !== "latex") return;
    latexDocs.add(documentName);
    if (!lastBuild(documentName)) compileNow(documentName, document, notifyAll(document), "open");
  },

  async afterUnloadDocument({ documentName }) {
    latexDocs.delete(documentName);
  },

  async connected({ context, documentName, connection }) {
    const [row] = await db.insert(presence).values({ userId: context.user.id, projectId: documentName }).returning({ id: presence.id });
    context.presenceId = row.id;
    touch(context.user.id);
    const send = (msg: CompileMessage) => connection.sendStateless(JSON.stringify(msg));
    const last = lastBuild(documentName);
    if (last) send({ type: "compiled", ...last });
    if (isCompiling(documentName)) send({ type: "compiling" });
  },

  async onChange({ document, documentName, context }) {
    if ((context as Context | undefined)?.user) touch((context as Context).user.id);
    if (latexDocs.has(documentName)) scheduleCompile(documentName, document, notifyAll(document), (context as Context | undefined)?.user?.id);
  },

  async onStateless({ payload, document, documentName, connection }) {
    const msg = (() => { try { return JSON.parse(payload); } catch { return null; } })();
    if (msg?.type === "compile" && latexDocs.has(documentName))
      compileNow(documentName, document, notifyAll(document), "recompile", (connection.context as Context).user.id);
  },

  async onDisconnect({ context }) {
    if (context.presenceId) await db.update(presence).set({ disconnectedAt: sql`now()` }).where(eq(presence.id, context.presenceId));
  },
});

const notifyAll = (document: { broadcastStateless(msg: string): void }) => (msg: CompileMessage) =>
  document.broadcastStateless(JSON.stringify(msg));

// Presence rows left open by the previous process
export const closeStalePresence = () => db.update(presence).set({ disconnectedAt: sql`now()` }).where(isNull(presence.disconnectedAt));

/** The project's files: from the open document, else from the database */
export async function projectFiles(projectId: string) {
  let doc: Y.Doc | undefined = collab.hocuspocus.documents.get(projectId);
  if (!doc) {
    const [row] = await db.select({ state: documents.state }).from(documents).where(eq(documents.projectId, projectId));
    doc = new Y.Doc();
    if (row) Y.applyUpdate(doc, row.state);
    else {
      const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
      if (p) doc.getMap("files").set(FIRST_FILE[p.type], new Y.Text(templates[p.type])); // never opened yet
    }
  }
  return [...doc.getMap<Y.Text | { blob: string; size: number }>("files").entries()];
}

/** Applies a role change to open connections, or closes them if the member was removed */
export function memberChanged(projectId: string, userId: string, role: string | null) {
  for (const connection of collab.hocuspocus.documents.get(projectId)?.getConnections() ?? []) {
    if ((connection.context as Context).user.id !== userId) continue;
    if (role) {
      connection.readOnly = role === "viewer";
      connection.sendStateless(JSON.stringify({ type: "project" }));
    } else {
      connection.sendStateless(JSON.stringify({ type: "removed" }));
      connection.close();
    }
  }
}

/** Closes the matching editor connections, telling the browser it was removed */
export function closeConnections(match: (projectId: string, userId: string) => boolean) {
  for (const [projectId, doc] of collab.hocuspocus.documents) {
    for (const connection of doc.getConnections()) {
      if (!match(projectId, (connection.context as Context).user.id)) continue;
      connection.sendStateless(JSON.stringify({ type: "removed" }));
      connection.close();
    }
  }
}

/** Ids of the people with an editor open right now */
export function onlineUsers() {
  const people = new Set<string>();
  for (const doc of collab.hocuspocus.documents.values()) for (const c of doc.getConnections()) people.add((c.context as Context).user.id);
  return people;
}

/** Open editors right now: connections, people, projects */
export function onlineNow() {
  const people = new Set<string>();
  let connections = 0;
  let projects = 0;
  for (const doc of collab.hocuspocus.documents.values()) {
    const list = doc.getConnections();
    if (list.length) projects++;
    connections += list.length;
    for (const c of list) people.add((c.context as Context).user.id);
  }
  return { connections, people: people.size, projects };
}

/** Sends a stateless message to everyone in the project */
export function tellProject(projectId: string, msg: { type: string }) {
  collab.hocuspocus.documents.get(projectId)?.broadcastStateless(JSON.stringify(msg));
}
