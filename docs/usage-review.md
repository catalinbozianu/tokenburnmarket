# Correcting a confirmed invalidation

Use a privileged database session only after reviewing the evidence and obtaining authorization for the exact rows. High spend, missing receipts or a failed sync alone cannot establish fabrication. Ordinary disputes go through the admin queue.

A final invalidation excludes the row, blocks the originating device and rejects matching receipt fingerprints. It preserves the counters, existing credits, ledger and trades. Reopening returns the row to ordinary review, still quarantined. The device remains blocked while any final invalidation remains on it.

## One row at a time

In `psql` set `builder_id`, `device_id`, `day`, `provider`, `model` and `checked_at` from the reviewed row, preserving timestamp precision. Set `reviewer_id` to the acting admin's builder UUID after verifying their handle against `ADMIN_HANDLES`. Set `case_ref` to a short, non-sensitive decision reference. Use `action` equal to `confirm` or `reopen`.

Run the SQL block as a file with `psql -X -f` so a missing or stale row stops execution. The transaction defaults to a rollback. Preview the exact change, one audit entry and one recomputed daily total. A zero-row or unexpected result calls for renewed review. For an authorized write repeat with `COMMIT` in place of `ROLLBACK`. If a serialization failure occurs, re-read the row first.

```sql
\set ON_ERROR_STOP on
\unset changed_builder_id
\unset changed_device_id
\unset changed_day
\unset changed_provider
\unset changed_model
BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL lock_timeout = '3s';

-- Match one reviewed version. The reason and the trust level must change together.
UPDATE usage_days AS u
SET trust_level = 'quarantined', checked_at = now(),
    quarantine_reasons = CASE WHEN :'action' = 'confirm' THEN
      u.quarantine_reasons || '[{"code":"confirmed_synthetic","message":"Invalidated after review."}]'::jsonb
    ELSE coalesce((SELECT jsonb_agg(r) FROM jsonb_array_elements(u.quarantine_reasons) r
                   WHERE r->>'code' IS DISTINCT FROM 'confirmed_synthetic'), '[]'::jsonb) END
WHERE u.builder_id = :'builder_id' AND u.device_id = :'device_id' AND u.day = :'day'
  AND u.provider = :'provider' AND u.model = :'model' AND u.checked_at = :'checked_at'
  AND :'action' IN ('confirm','reopen') AND length(trim(:'case_ref')) BETWEEN 1 AND 160
  AND (u.quarantine_reasons @> '[{"code":"confirmed_synthetic"}]'::jsonb) = (:'action' = 'reopen')
RETURNING u.builder_id, u.device_id, u.day, u.provider, u.model, u.trust_level, u.cost_usd
\gset changed_

-- Keep a reopened row on hold until an admin explicitly clears it.
INSERT INTO quarantine_reviews (device_id, day, provider, model, reviewer_id, decision, note)
VALUES (:'changed_device_id', :'changed_day', :'changed_provider', :'changed_model',
        :'reviewer_id', 'keep', :'action' || ' synthetic decision, case ' || :'case_ref')
RETURNING id, decision, note;

INSERT INTO builder_days AS b (builder_id, day, cost_usd, verified_cost_usd,
                               total_tokens, trust_level_min, updated_at)
SELECT :'changed_builder_id', :'changed_day', coalesce(sum(cost_usd), 0),
       coalesce(sum(cost_usd) FILTER (WHERE trust_level = 'verified'), 0),
       coalesce(sum(input_tokens + cached_input_tokens + cache_write_tokens + output_tokens + reasoning_tokens), 0),
       coalesce(max(trust_level), 'reported'::trust_level), now()
FROM usage_days
WHERE builder_id = :'changed_builder_id' AND day = :'changed_day'
  AND duplicate_of_device_id IS NULL
  AND NOT (quarantine_reasons @> '[{"code":"confirmed_synthetic"}]'::jsonb)
ON CONFLICT (builder_id, day) DO UPDATE SET
  cost_usd = excluded.cost_usd, verified_cost_usd = excluded.verified_cost_usd,
  total_tokens = excluded.total_tokens, trust_level_min = excluded.trust_level_min,
  updated_at = excluded.updated_at
RETURNING b.builder_id, b.day, b.cost_usd, b.verified_cost_usd, b.total_tokens, b.trust_level_min, b.credits_minted;
ROLLBACK;
```

After commit, verify the recorded review and rollup and invalidate the leaderboard cache. For a reopened row, check the device's other invalidations before using the admin queue to restore the appropriate trust level. The normal review and mint paths handle any additional credit. Verify the public profile and board after cache refresh.
