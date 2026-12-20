import { asc, inArray, sql } from "drizzle-orm";
import type { dbTx } from "@/db";
import { builders } from "@/db/schema";

type Transaction = Parameters<Parameters<typeof dbTx.transaction>[0]>[0];

/**
 * Lock every affected wallet in the same order before writing ledger entries.
 * At READ COMMITTED a statement that waits on a lock keeps its old snapshot,
 * so read the balance in a separate statement after this one completes.
 */
export function lockBuilderBalances(tx: Transaction, builderIds: readonly string[]) {
  return tx
    .select({ id: builders.id })
    .from(builders)
    .where(inArray(builders.id, [...builderIds]))
    .orderBy(asc(builders.id))
    .for("update");
}

// Keep the outer table name explicit. Drizzle can strip it in a SELECT
// projection, which would bind both sides of the comparison to the ledger.
export const balanceFromLedger = sql`coalesce((
  select sum(ledger.delta) from credit_ledger ledger
  where ledger.builder_id = builders.id
), 0)`.mapWith(Number);
