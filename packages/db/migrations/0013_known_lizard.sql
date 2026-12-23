CREATE TABLE `upload` (
	`key` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`store` text NOT NULL,
	`used_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `upload_project_created_idx` ON `upload` (`project_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `upload_unused_idx` ON `upload` (`used_at`,`created_at`);