ALTER TABLE "check_in" DROP CONSTRAINT "check_in_author_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "kpi_reading" DROP CONSTRAINT "kpi_reading_author_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "check_in" ALTER COLUMN "author_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "kpi_reading" ALTER COLUMN "author_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "check_in" ADD CONSTRAINT "check_in_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kpi_reading" ADD CONSTRAINT "kpi_reading_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;