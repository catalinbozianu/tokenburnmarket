import { existsSync } from "node:fs";
import type { DatabaseSync, SQLInputValue, StatementSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

/** Include committed records from a live WAL. SQLite can create sidecars
 * even in read-only mode, so use immutable mode for a closed database. */
export function openTurnDatabase(path: string): DatabaseSync {
  const wal = existsSync(path + "-wal");
  if (wal !== existsSync(path + "-shm") || existsSync(path + "-journal")) throw new Error("Busy turn database");
  const source = wal ? path : pathToFileURL(path).href + "?mode=ro&immutable=1";
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  return new DatabaseSync(source, { readOnly: true });
}

// Node 22.15 can finalize a statement while its native SQLite iterator is
// still in use. Keep it alive until the scan finishes, including early exits.
const scanning = new Set<StatementSync>();

export function* readRows(statement: StatementSync, ...values: SQLInputValue[]) {
  scanning.add(statement);
  try {
    yield* statement.iterate(...values);
  } finally {
    scanning.delete(statement);
  }
}
