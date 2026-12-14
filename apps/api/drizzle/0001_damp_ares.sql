ALTER TABLE "transactions" DROP CONSTRAINT "transactions_user_id_fingerprint_unique";--> statement-breakpoint
ALTER TABLE "statements" ADD COLUMN "fingerprint" text;--> statement-breakpoint
-- Statements saved before this migration get their own id, so no two of them match.
UPDATE "statements" SET "fingerprint" = "id"::text;--> statement-breakpoint
ALTER TABLE "statements" ALTER COLUMN "fingerprint" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" DROP COLUMN "fingerprint";--> statement-breakpoint
ALTER TABLE "statements" ADD CONSTRAINT "statements_user_id_fingerprint_unique" UNIQUE("user_id","fingerprint");