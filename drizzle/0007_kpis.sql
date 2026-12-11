CREATE TABLE `kpi` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`unit` text,
	`direction` text DEFAULT 'up' NOT NULL,
	`target` real,
	`threshold` real,
	`frequency` text DEFAULT 'monthly' NOT NULL,
	`element_id` text,
	`is_engine` integer DEFAULT false NOT NULL,
	`archived_at` integer,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`element_id`) REFERENCES `strategy_element`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `kpi_owner_id_idx` ON `kpi` (`owner_id`);--> statement-breakpoint
CREATE TABLE `kpi_reading` (
	`id` text PRIMARY KEY NOT NULL,
	`kpi_id` text NOT NULL,
	`author_id` text NOT NULL,
	`read_on` text NOT NULL,
	`value` real NOT NULL,
	`note` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`kpi_id`) REFERENCES `kpi`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `kpi_reading_kpi_read_on_idx` ON `kpi_reading` (`kpi_id`,`read_on`);--> statement-breakpoint
ALTER TABLE `objective` ADD `kpi_id` text REFERENCES kpi(id) ON DELETE set null;