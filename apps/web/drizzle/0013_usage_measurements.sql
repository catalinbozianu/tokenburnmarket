CREATE TYPE "public"."measurement" AS ENUM('legacy', 'runtime', 'provider');--> statement-breakpoint
CREATE TABLE "runtime_turns" (
	"hash" "bytea" PRIMARY KEY NOT NULL,
	"claim" "bytea" NOT NULL,
	"day" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "usage_days" ADD COLUMN "measurement" "measurement" DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
-- Give only existing rows the historical tier. Older deployments must fail
-- closed even if an authenticated client addresses their immutable URL.
ALTER TABLE "usage_days" ALTER COLUMN "measurement" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "usage_days" ADD COLUMN "price_version" text;--> statement-breakpoint
CREATE INDEX "runtime_turns_day_idx" ON "runtime_turns" USING btree ("day");
--> statement-breakpoint
ALTER TABLE "usage_days" ADD CONSTRAINT "usage_days_price_source" CHECK (("usage_days"."measurement" = 'legacy') = ("usage_days"."price_version" is null));--> statement-breakpoint
ALTER TABLE "usage_days" ADD CONSTRAINT "usage_days_final_invalidation" CHECK ("usage_days"."trust_level" = 'quarantined' or
      not ("usage_days"."quarantine_reasons" @> '[{"code":"confirmed_synthetic"}]'::jsonb));
