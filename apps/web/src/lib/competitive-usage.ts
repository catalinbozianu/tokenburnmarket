import { sql } from "drizzle-orm";

/**
 * Count a receipt set once across accounts, before filtering to a team or a
 * race. The device creation time is stable across replays. A server-fetched
 * provider report can stand on its own without local receipts.
 */
export function competitiveUsage(start: string, end: string) {
  return sql`
    select distinct on (evidence) builder_id, day, model, cost_usd, tokens
    from (
      select u.builder_id, u.day, u.model, u.cost_usd,
        u.input_tokens + u.cached_input_tokens + u.cache_write_tokens
          + u.output_tokens + u.reasoning_tokens as tokens,
        case when u.receipt_fingerprint is null then
          concat_ws('/', u.device_id, u.day, u.provider, u.model)
          else encode(u.receipt_fingerprint, 'hex') end as evidence,
        d.created_at, u.device_id, u.provider
      from usage_days u
      join devices d on d.id = u.device_id and d.builder_id = u.builder_id
      join builder_days b on b.builder_id = u.builder_id and b.day = u.day
      where u.day between ${start}::date and ${end}::date
        and u.trust_level = 'verified' and b.trust_level_min <> 'quarantined'
        and b.total_tokens > 0
        and u.duplicate_of_device_id is null
        and not (u.quarantine_reasons @> '[{"code":"confirmed_synthetic"}]'::jsonb)
        and ((u.receipt_fingerprint is not null and u.receipt_count > 0)
          or u.measurement = 'provider')
    ) as eligible
    where tokens > 0
    order by evidence, day, created_at, device_id, provider, model
  `;
}

/** Final exclusions cannot score or postpone settlement. */
export function pendingUsageReviews(start: string, end: string) {
  return sql`
    select u.builder_id, u.model
    from usage_days u
    where u.day between ${start}::date and ${end}::date
      and u.trust_level = 'quarantined'
      and u.duplicate_of_device_id is null
      and not (u.quarantine_reasons @> '[{"code":"confirmed_synthetic"}]'::jsonb)
      and (
        select q.decision from quarantine_reviews q
        where q.device_id = u.device_id and q.day = u.day
          and q.provider = u.provider and q.model = u.model
        order by q.created_at desc, q.id desc limit 1
      ) is distinct from 'keep'
  `;
}
