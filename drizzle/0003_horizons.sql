ALTER TABLE "objective" ADD COLUMN "horizon" text;--> statement-breakpoint
ALTER TABLE "strategy" ADD COLUMN "horizon_core" integer;--> statement-breakpoint
ALTER TABLE "strategy" ADD COLUMN "horizon_emerging" integer;--> statement-breakpoint
ALTER TABLE "strategy" ADD COLUMN "horizon_options" integer;