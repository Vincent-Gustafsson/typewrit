import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(), // Keycloak sub
  name: text("name").notNull(),
  email: text("email"),
  tosVersion: integer("tos_version").notNull(),
  tosAcceptedAt: timestamp("tos_accepted_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
