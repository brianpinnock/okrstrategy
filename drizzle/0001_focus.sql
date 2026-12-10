CREATE TABLE `focus_override` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`objective_id` text NOT NULL,
	`kind` text NOT NULL,
	`limit` integer NOT NULL,
	`count` integer NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`objective_id`) REFERENCES `objective`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `focus_override_owner_id_idx` ON `focus_override` (`owner_id`);--> statement-breakpoint
ALTER TABLE `objective` ADD `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `objective` ADD `impact` integer;--> statement-breakpoint
ALTER TABLE `objective` ADD `confidence` integer;--> statement-breakpoint
ALTER TABLE `objective` ADD `effort` integer;--> statement-breakpoint
ALTER TABLE `objective` ADD `is_top_priority` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `objective` ADD `activated_at` integer;--> statement-breakpoint
ALTER TABLE `objective` ADD `parked_reason` text;--> statement-breakpoint
ALTER TABLE `objective` ADD `parked_at` integer;--> statement-breakpoint
ALTER TABLE `objective` ADD `replaces_objective_id` text REFERENCES objective(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `objective` ADD `added_reason` text;--> statement-breakpoint
CREATE INDEX `objective_owner_status_period_idx` ON `objective` (`owner_id`,`status`,`period`);--> statement-breakpoint
CREATE UNIQUE INDEX `objective_one_top_priority_idx` ON `objective` (`owner_id`,`period`) WHERE "is_top_priority" = 1;