CREATE TABLE `invite` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`token` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`note` text,
	`created_by_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`accepted_by_id` text,
	`accepted_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`accepted_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invite_token_unique` ON `invite` (`token`);--> statement-breakpoint
CREATE INDEX `invite_workspace_id_idx` ON `invite` (`workspace_id`);--> statement-breakpoint
CREATE TABLE `member` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `member_workspace_user_idx` ON `member` (`workspace_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `member_user_id_idx` ON `member` (`user_id`);--> statement-breakpoint
CREATE TABLE `workspace` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
-- Every existing user gets a personal workspace with the same id as the user,
-- so existing records move into it by copying owner_id.
INSERT INTO `workspace` (`id`, `name`) SELECT `id`, `name` || '’s workspace' FROM `user`;--> statement-breakpoint
INSERT INTO `member` (`id`, `workspace_id`, `user_id`, `role`) SELECT lower(hex(randomblob(16))), `id`, `id`, 'owner' FROM `user`;--> statement-breakpoint
CREATE TABLE `__new_identity` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`purpose` text,
	`long_term_goal` text,
	`long_term_year` integer,
	`vivid_description` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_identity`("workspace_id", "purpose", "long_term_goal", "long_term_year", "vivid_description", "created_at", "updated_at") SELECT "owner_id", "purpose", "long_term_goal", "long_term_year", "vivid_description", "created_at", "updated_at" FROM `identity`;--> statement-breakpoint
DROP TABLE `identity`;--> statement-breakpoint
ALTER TABLE `__new_identity` RENAME TO `identity`;--> statement-breakpoint
CREATE TABLE `__new_strategy` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`diagnosis` text,
	`crux` text,
	`guiding_policy` text,
	`aspiration` text,
	`economic_engine` text,
	`economic_engine_why` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_strategy`("workspace_id", "diagnosis", "crux", "guiding_policy", "aspiration", "economic_engine", "economic_engine_why", "created_at", "updated_at") SELECT "owner_id", "diagnosis", "crux", "guiding_policy", "aspiration", "economic_engine", "economic_engine_why", "created_at", "updated_at" FROM `strategy`;--> statement-breakpoint
DROP TABLE `strategy`;--> statement-breakpoint
ALTER TABLE `__new_strategy` RENAME TO `strategy`;--> statement-breakpoint
-- Added columns cannot be NOT NULL in SQLite without rebuilding the table, and
-- rebuilding tables that others reference risks cascading deletes. So
-- workspace_id is added as a nullable column, filled in here, and always set
-- by the app (the schema declares it not null).
DROP INDEX `action_owner_week_idx`;--> statement-breakpoint
ALTER TABLE `action` ADD `workspace_id` text REFERENCES workspace(id) ON DELETE cascade;--> statement-breakpoint
UPDATE `action` SET `workspace_id` = `owner_id`;--> statement-breakpoint
CREATE INDEX `action_workspace_owner_week_idx` ON `action` (`workspace_id`,`owner_id`,`week`);--> statement-breakpoint
DROP INDEX `core_value_owner_id_idx`;--> statement-breakpoint
ALTER TABLE `core_value` ADD `workspace_id` text REFERENCES workspace(id) ON DELETE cascade;--> statement-breakpoint
UPDATE `core_value` SET `workspace_id` = `owner_id`;--> statement-breakpoint
CREATE INDEX `core_value_workspace_id_idx` ON `core_value` (`workspace_id`);--> statement-breakpoint
DROP INDEX `focus_override_owner_id_idx`;--> statement-breakpoint
ALTER TABLE `focus_override` ADD `workspace_id` text REFERENCES workspace(id) ON DELETE cascade;--> statement-breakpoint
UPDATE `focus_override` SET `workspace_id` = `owner_id`;--> statement-breakpoint
CREATE INDEX `focus_override_workspace_id_idx` ON `focus_override` (`workspace_id`);--> statement-breakpoint
DROP INDEX `kpi_owner_id_idx`;--> statement-breakpoint
ALTER TABLE `kpi` ADD `workspace_id` text REFERENCES workspace(id) ON DELETE cascade;--> statement-breakpoint
UPDATE `kpi` SET `workspace_id` = `owner_id`;--> statement-breakpoint
CREATE INDEX `kpi_workspace_id_idx` ON `kpi` (`workspace_id`);--> statement-breakpoint
DROP INDEX `objective_owner_status_period_idx`;--> statement-breakpoint
DROP INDEX `objective_one_top_priority_idx`;--> statement-breakpoint
ALTER TABLE `objective` ADD `workspace_id` text REFERENCES workspace(id) ON DELETE cascade;--> statement-breakpoint
UPDATE `objective` SET `workspace_id` = `owner_id`;--> statement-breakpoint
CREATE INDEX `objective_workspace_status_period_idx` ON `objective` (`workspace_id`,`status`,`period`);--> statement-breakpoint
CREATE UNIQUE INDEX `objective_one_top_priority_idx` ON `objective` (`workspace_id`,`period`) WHERE "objective"."is_top_priority" = 1;--> statement-breakpoint
DROP INDEX `strategy_element_owner_kind_idx`;--> statement-breakpoint
ALTER TABLE `strategy_element` ADD `workspace_id` text REFERENCES workspace(id) ON DELETE cascade;--> statement-breakpoint
UPDATE `strategy_element` SET `workspace_id` = `owner_id`;--> statement-breakpoint
CREATE INDEX `strategy_element_workspace_kind_idx` ON `strategy_element` (`workspace_id`,`kind`);--> statement-breakpoint
DROP INDEX `week_review_owner_week_idx`;--> statement-breakpoint
ALTER TABLE `week_review` ADD `workspace_id` text REFERENCES workspace(id) ON DELETE cascade;--> statement-breakpoint
UPDATE `week_review` SET `workspace_id` = `owner_id`;--> statement-breakpoint
CREATE UNIQUE INDEX `week_review_workspace_owner_week_idx` ON `week_review` (`workspace_id`,`owner_id`,`week`);