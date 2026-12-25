ALTER TYPE "public"."product" ADD VALUE 'consult';--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "consult_started_at" timestamp with time zone;