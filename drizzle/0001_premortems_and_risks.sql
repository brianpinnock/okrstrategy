CREATE TABLE "premortem" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"objective_id" text NOT NULL,
	"created_by_id" text,
	"participants" text,
	"changes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"objective_id" text,
	"premortem_id" text,
	"owner_id" text,
	"title" text NOT NULL,
	"detail" text,
	"likelihood" integer,
	"impact" integer,
	"response" text,
	"mitigation" text,
	"review_on" text,
	"status" text DEFAULT 'open' NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "premortem" ADD CONSTRAINT "premortem_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "premortem" ADD CONSTRAINT "premortem_objective_id_objective_id_fk" FOREIGN KEY ("objective_id") REFERENCES "public"."objective"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "premortem" ADD CONSTRAINT "premortem_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk" ADD CONSTRAINT "risk_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk" ADD CONSTRAINT "risk_objective_id_objective_id_fk" FOREIGN KEY ("objective_id") REFERENCES "public"."objective"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk" ADD CONSTRAINT "risk_premortem_id_premortem_id_fk" FOREIGN KEY ("premortem_id") REFERENCES "public"."premortem"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk" ADD CONSTRAINT "risk_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "premortem_objective_idx" ON "premortem" USING btree ("objective_id");--> statement-breakpoint
CREATE INDEX "risk_workspace_status_idx" ON "risk" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "risk_objective_idx" ON "risk" USING btree ("objective_id");