import { Server } from "@hocuspocus/server";
import { Database } from "@hocuspocus/extension-database";
import { eq, isNull, sql } from "drizzle-orm";
import * as Y from "yjs";
import { findUser, verifyToken, type User } from "./auth.ts";
import { db } from "./db/index.ts";
import { documents, presence, projects, type ProjectType } from "./db/schema.ts";
import { roleIn } from "./projects.ts";

const templates: Record<ProjectType, string> = {
  latex: String.raw`\documentclass{article}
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

type Context = { user: User; presenceId?: number };

export const collab = new Server<Context>({
  port: 3001,
  quiet: true,
  stopOnSignals: false,

  async onAuthenticate({ token, documentName }) {
    const user = await findUser((await verifyToken(token)).sub);
    if (!user || !(await roleIn(documentName, user.id))) throw new Error("not a member of this project");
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
    if (files.size) return;
    const [p] = await db.select().from(projects).where(eq(projects.id, documentName));
    if (p && !files.size) document.transact(() => files.set(p.mainFile, new Y.Text(templates[p.type])));
  },

  async connected({ context, documentName }) {
    const [row] = await db.insert(presence).values({ userId: context.user.id, projectId: documentName }).returning({ id: presence.id });
    context.presenceId = row.id;
  },

  async onDisconnect({ context }) {
    if (context.presenceId) await db.update(presence).set({ disconnectedAt: sql`now()` }).where(eq(presence.id, context.presenceId));
  },
});

// Connections that were open when the server last stopped
export const closeStalePresence = () => db.update(presence).set({ disconnectedAt: sql`now()` }).where(isNull(presence.disconnectedAt));

/** Tells everyone who has the project open, e.g. { type: "project" } after a rename */
export function tellProject(projectId: string, msg: { type: string }) {
  collab.hocuspocus.documents.get(projectId)?.broadcastStateless(JSON.stringify(msg));
}
