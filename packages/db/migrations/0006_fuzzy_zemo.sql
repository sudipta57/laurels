CREATE TABLE `daily_count` (
	`project_id` text NOT NULL,
	`day` text NOT NULL,
	`kind` text NOT NULL,
	`target` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`project_id`, `day`, `kind`, `target`),
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade
);
