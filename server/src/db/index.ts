import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as schema from "./schema.ts";

export const sql = postgres(process.env.DATABASE_URL ?? "", { max: 5, onnotice: () => {} });
export const db = drizzle(sql, { schema });

export const migrateDb = () => migrate(db, { migrationsFolder: new URL("./migrations", import.meta.url).pathname });
