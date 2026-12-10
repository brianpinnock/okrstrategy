CREATE TABLE `action` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`week` text NOT NULL,
	`text` text NOT NULL,
	`key_result_id` text,
	`done` integer DEFAULT false NOT NULL,
	`done_at` integer,
	`carried_over` integer DEFAULT 0 NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`key_result_id`) REFERENCES `key_result`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `action_owner_week_idx` ON `action` (`owner_id`,`week`);--> statement-breakpoint
CREATE TABLE `week_review` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`week` text NOT NULL,
	`wins` text,
	`learned` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `week_review_owner_week_idx` ON `week_review` (`owner_id`,`week`);