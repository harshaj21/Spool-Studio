import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function openLocalDb(filename) {
  const conn = new DatabaseSync(filename);
  conn.exec(
    "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE",
  );
  try {
    if (
      !conn
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='transcripts'",
        )
        .get()
    ) {
      conn.exec(
        readFileSync(
          new URL("../drizzle/0001_create_transcripts.sql", import.meta.url),
          "utf8",
        ),
      );
    }
    conn.exec("COMMIT");
  } catch (e) {
    conn.exec("ROLLBACK");
    throw e;
  }
  return {
    close: () => conn.close(),
    prepare(sql) {
      const statement = conn.prepare(sql);
      return {
        bind: (...args) => ({
          all: () => ({ results: statement.all(...args) }),
          first: () => statement.get(...args) || null,
          run: () => ({
            meta: { changes: Number(statement.run(...args).changes) },
          }),
        }),
      };
    },
  };
}
