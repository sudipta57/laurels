CREATE TABLE `email_optout` (
	`project_id` text NOT NULL,
	`email` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_optout_uq` ON `email_optout` (`project_id`,`email`);--> statement-breakpoint
CREATE TABLE `scheduled_email` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`kind` text NOT NULL,
	`to_email` text NOT NULL,
	`to_name` text,
	`send_at` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`note` text,
	`sent_at` integer,
	`via_instance` integer DEFAULT false NOT NULL,
	`source_event_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `scheduled_email_due_idx` ON `scheduled_email` (`status`,`send_at`);--> statement-breakpoint
CREATE INDEX `scheduled_email_project_idx` ON `scheduled_email` (`project_id`,`to_email`);--> statement-breakpoint
CREATE UNIQUE INDEX `scheduled_email_event_uq` ON `scheduled_email` (`project_id`,`source_event_id`,`kind`);--> statement-breakpoint
ALTER TABLE `project` ADD `stripe_webhook_secret` text;--> statement-breakpoint
ALTER TABLE `project` ADD `resend_api_key` text;--> statement-breakpoint
ALTER TABLE `project` ADD `email_from` text;