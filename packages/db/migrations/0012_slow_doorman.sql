CREATE TABLE `connection` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`kind` text NOT NULL,
	`provider` text NOT NULL,
	`details` text NOT NULL,
	`secret` text NOT NULL,
	`checked_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `connection_project_kind_uq` ON `connection` (`project_id`,`kind`);--> statement-breakpoint
-- Projects' own Resend keys move here (the sealed value is the API key itself).
INSERT INTO `connection` (`id`, `project_id`, `kind`, `provider`, `details`, `secret`)
SELECT lower(hex(randomblob(16))), `id`, 'email', 'resend', json_object('from', `email_from`), `resend_api_key`
FROM `project` WHERE `resend_api_key` IS NOT NULL AND `email_from` IS NOT NULL AND `email_from` != '';--> statement-breakpoint
ALTER TABLE `project` DROP COLUMN `resend_api_key`;--> statement-breakpoint
ALTER TABLE `project` DROP COLUMN `email_from`;