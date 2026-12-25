CREATE TABLE "consult_profiles" (
	"code_id" uuid PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"base_year" integer NOT NULL,
	"profile" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "consult_profiles" ADD CONSTRAINT "consult_profiles_code_id_codes_id_fk" FOREIGN KEY ("code_id") REFERENCES "public"."codes"("id") ON DELETE cascade ON UPDATE no action;