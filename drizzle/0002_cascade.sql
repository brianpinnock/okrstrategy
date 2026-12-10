CREATE TABLE `core_value` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`behaviours` text,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `core_value_owner_id_idx` ON `core_value` (`owner_id`);--> statement-breakpoint
CREATE TABLE `identity` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`purpose` text,
	`long_term_goal` text,
	`long_term_year` integer,
	`vivid_description` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `objective` ADD `level` text DEFAULT 'quarterly' NOT NULL;--> statement-breakpoint
ALTER TABLE `objective` ADD `parent_id` text REFERENCES objective(id) ON DELETE set null;