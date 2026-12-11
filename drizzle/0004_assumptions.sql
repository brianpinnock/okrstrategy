CREATE TABLE "assumption" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"statement" text NOT NULL,
	"why" text,
	"element_id" text,
	"objective_id" text,
	"owner_id" text,
	"test_plan" text,
	"confidence" text DEFAULT 'untested' NOT NULL,
	"review_on" text,
	"kpi_id" text,
	"tripwire_value" double precision,
	"tripwire_when" text,
	"status" text DEFAULT 'open' NOT NULL,
	"resolution_note" text,
	"resolved_at" timestamp with time zone,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assumption" ADD CONSTRAINT "assumption_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assumption" ADD CONSTRAINT "assumption_element_id_strategy_element_id_fk" FOREIGN KEY ("element_id") REFERENCES "public"."strategy_element"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assumption" ADD CONSTRAINT "assumption_objective_id_objective_id_fk" FOREIGN KEY ("objective_id") REFERENCES "public"."objective"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assumption" ADD CONSTRAINT "assumption_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assumption" ADD CONSTRAINT "assumption_kpi_id_kpi_id_fk" FOREIGN KEY ("kpi_id") REFERENCES "public"."kpi"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assumption" ADD CONSTRAINT "assumption_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assumption_workspace_status_idx" ON "assumption" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "assumption_kpi_idx" ON "assumption" USING btree ("kpi_id");