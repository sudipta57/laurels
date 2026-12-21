ALTER TABLE `testimonial` ADD `kind` text DEFAULT 'testimonial' NOT NULL;--> statement-breakpoint
ALTER TABLE `testimonial` ADD `answers` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `testimonial` ADD `anonymous` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `testimonial` ADD `author_website` text;--> statement-breakpoint
ALTER TABLE `testimonial` ADD `author_x` text;--> statement-breakpoint
ALTER TABLE `testimonial` ADD `author_linkedin` text;