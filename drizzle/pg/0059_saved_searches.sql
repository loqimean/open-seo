CREATE TABLE "saved_searches" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"type" text NOT NULL,
	"kind" text NOT NULL,
	"query" text NOT NULL,
	"scope" text,
	"location_code" integer,
	"language_code" text,
	"detail" text,
	"cache_key" text NOT NULL,
	"fetched_at" text NOT NULL,
	"expires_at" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "saved_searches" ADD CONSTRAINT "saved_searches_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "saved_searches_project_cache_key_idx" ON "saved_searches" USING btree ("project_id","cache_key");--> statement-breakpoint
CREATE INDEX "saved_searches_project_fetched_idx" ON "saved_searches" USING btree ("project_id","fetched_at","id");