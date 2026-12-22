-- Add @catalinbozianu's Claude Code usage for 21 December 2026. The new scoring
-- rules had just gone live and nothing on that machine recorded responses yet,
-- so Sync refused the day. The totals are added up from the local transcripts.
-- They are stored as `legacy`, not `runtime`, because no live record exists.
CREATE TEMP TABLE backfill ON COMMIT DROP AS
SELECT b.id AS builder_id, d.id AS device_id, v.*
FROM builders b
JOIN LATERAL (SELECT device_id AS id FROM usage_days WHERE builder_id = b.id ORDER BY checked_at DESC LIMIT 1) d ON true
CROSS JOIN (VALUES
  ('2026-12-21'::date, 'claude', 'claude-haiku-5-5', 104::bigint, 1344958::bigint, 1545843::bigint, 66705::bigint, 0.240043::numeric, 52),
  ('2026-12-21'::date, 'claude', 'claude-opus-5-5', 26976::bigint, 3347021984::bigint, 111018517::bigint, 10637528::bigint, 1437.355446::numeric, 13383),
  ('2026-12-21'::date, 'claude', 'claude-opus-5-6', 14::bigint, 676466::bigint, 135297::bigint, 4394::bigint, 0.899714::numeric, 7),
  ('2026-12-21'::date, 'claude', 'claude-sonnet-5-5', 2702::bigint, 94986811::bigint, 13197848::bigint, 354159::bigint, 46.040295::numeric, 1338),
  ('2026-12-21'::date, 'claude', 'claude-sonnet-5-6', 168::bigint, 4494396::bigint, 1131617::bigint, 33975::bigint, 3.618568::numeric, 84)
) AS v(day, provider, model, input_tokens, cached_input_tokens, cache_write_tokens, output_tokens, cost_usd, receipt_count)
WHERE b.handle = 'catalinbozianu';
--> statement-breakpoint
INSERT INTO usage_days AS u (device_id, builder_id, day, provider, model, input_tokens, cached_input_tokens,
  cache_write_tokens, output_tokens, cost_usd, measurement, trust_level, receipt_count)
SELECT device_id, builder_id, day, provider, model, input_tokens, cached_input_tokens,
  cache_write_tokens, output_tokens, cost_usd, 'legacy', 'reported', receipt_count
FROM backfill
ON CONFLICT (device_id, day, provider, model) DO UPDATE SET
  input_tokens = excluded.input_tokens, cached_input_tokens = excluded.cached_input_tokens,
  cache_write_tokens = excluded.cache_write_tokens, output_tokens = excluded.output_tokens, reasoning_tokens = 0,
  cost_usd = excluded.cost_usd, measurement = 'legacy', price_version = NULL, receipt_count = excluded.receipt_count, checked_at = now()
WHERE u.measurement <> 'provider' AND u.trust_level <> 'quarantined' AND u.cost_usd < excluded.cost_usd;
--> statement-breakpoint
INSERT INTO builder_days AS b (builder_id, day, cost_usd, verified_cost_usd, total_tokens, trust_level_min, updated_at)
SELECT builder_id, day, coalesce(sum(cost_usd), 0), coalesce(sum(cost_usd) FILTER (WHERE trust_level = 'verified'), 0),
  coalesce(sum(input_tokens + cached_input_tokens + cache_write_tokens + output_tokens + reasoning_tokens), 0), max(trust_level), now()
FROM usage_days
WHERE (builder_id, day) IN (SELECT builder_id, day FROM backfill) AND duplicate_of_device_id IS NULL
  AND NOT (quarantine_reasons @> '[{"code":"confirmed_synthetic"}]'::jsonb)
GROUP BY builder_id, day
ON CONFLICT (builder_id, day) DO UPDATE SET cost_usd = excluded.cost_usd, verified_cost_usd = excluded.verified_cost_usd,
  total_tokens = excluded.total_tokens, trust_level_min = excluded.trust_level_min, updated_at = excluded.updated_at;
