CREATE TABLE `strategy` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`diagnosis` text,
	`crux` text,
	`guiding_policy` text,
	`aspiration` text,
	`economic_engine` text,
	`economic_engine_why` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `strategy_element` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`kind` text NOT NULL,
	`text` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strategy_element_owner_kind_idx` ON `strategy_element` (`owner_id`,`kind`);--> statement-breakpoint
ALTER TABLE `objective` ADD `choice_id` text REFERENCES strategy_element(id) ON DELETE set null;