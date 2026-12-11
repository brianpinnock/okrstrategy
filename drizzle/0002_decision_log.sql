CREATE TABLE "decision" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"context" text,
	"options" text,
	"choice" text,
	"consequences" text,
	"expected" text,
	"confidence" integer,
	"reversibility" text DEFAULT 'two_way' NOT NULL,
	"dissent" text,
	"status" text DEFAULT 'proposed' NOT NULL,
	"decider_id" text,
	"created_by_id" text,
	"objective_id" text,
	"supersedes_id" text,
	"decided_at" timestamp with time zone,
	"review_on" text,
	"reviewed_at" timestamp with time zone,
	"review_quality" text,
	"review_outcome" text,
	"review_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "decision" ADD CONSTRAINT "decision_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision" ADD CONSTRAINT "decision_decider_id_user_id_fk" FOREIGN KEY ("decider_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision" ADD CONSTRAINT "decision_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision" ADD CONSTRAINT "decision_objective_id_objective_id_fk" FOREIGN KEY ("objective_id") REFERENCES "public"."objective"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision" ADD CONSTRAINT "decision_supersedes_id_decision_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."decision"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "decision_workspace_number_idx" ON "decision" USING btree ("workspace_id","number");--> statement-breakpoint
CREATE INDEX "decision_objective_idx" ON "decision" USING btree ("objective_id");