CREATE TABLE "ai_usage" (
	"id" uuid PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"consultation_id" uuid,
	"angle" text,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"thinking_tokens" integer DEFAULT 0 NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"estimated_cost_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	CONSTRAINT "ai_usage_status_chk" CHECK (status IN ('ok', 'invalid_json', 'timeout', 'error', 'unusable', 'blocked'))
);
--> statement-breakpoint
CREATE TABLE "answers" (
	"consultation_id" uuid NOT NULL,
	"question_key" text NOT NULL,
	"option_index" smallint NOT NULL,
	"score" smallint,
	"concern" text,
	CONSTRAINT "answers_consultation_id_question_key_pk" PRIMARY KEY("consultation_id","question_key"),
	CONSTRAINT "answers_option_chk" CHECK (option_index BETWEEN 0 AND 3)
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consent_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"consultation_id" uuid NOT NULL,
	"consent_version_id" uuid NOT NULL,
	"consent_a" boolean NOT NULL,
	"consent_b" boolean NOT NULL,
	"given_at" timestamp with time zone DEFAULT now() NOT NULL,
	"b_given_at" timestamp with time zone,
	"store_id" uuid,
	"da_id" uuid,
	"user_agent_hash" text,
	"withdrawn_at" timestamp with time zone,
	CONSTRAINT "consent_records_a_chk" CHECK (consent_a = true)
);
--> statement-breakpoint
CREATE TABLE "consent_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"language" text DEFAULT 'id' NOT NULL,
	"full_text" text NOT NULL,
	"sha256" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"effective_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consent_versions_status_chk" CHECK (status IN ('draft', 'approved'))
);
--> statement-breakpoint
CREATE TABLE "consultations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"store_id" uuid NOT NULL,
	"da_id" uuid NOT NULL,
	"age_range" text NOT NULL,
	"status" text DEFAULT 'started' NOT NULL,
	"offline" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"scoring_version" text,
	"deletion_code_hash" text,
	"photo_attempts" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "consultations_age_chk" CHECK (age_range IN ('18-24', '25-34', '35-44', '45-54', '55+')),
	CONSTRAINT "consultations_status_chk" CHECK (status IN ('started', 'answered', 'completed'))
);
--> statement-breakpoint
CREATE TABLE "outcomes" (
	"consultation_id" uuid PRIMARY KEY NOT NULL,
	"purchase" boolean NOT NULL,
	"sku_count" smallint NOT NULL,
	"basket_idr" integer NOT NULL,
	"reward" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"idempotency_key" text NOT NULL,
	CONSTRAINT "outcomes_sku_chk" CHECK (sku_count BETWEEN 0 AND 50),
	CONSTRAINT "outcomes_basket_chk" CHECK (basket_idr BETWEEN 0 AND 100000000)
);
--> statement-breakpoint
CREATE TABLE "photo_analyses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"consultation_id" uuid NOT NULL,
	"angle" text NOT NULL,
	"observation" jsonb NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"quality_usable" boolean NOT NULL,
	"client_quality_passed" boolean NOT NULL,
	"sanitize_report" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photo_analyses_angle_chk" CHECK (angle IN ('front', 'left', 'right'))
);
--> statement-breakpoint
CREATE TABLE "products" (
	"key" text PRIMARY KEY NOT NULL,
	"sku_code" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"description_id" text NOT NULL,
	"image" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "results" (
	"consultation_id" uuid PRIMARY KEY NOT NULL,
	"questionnaire_score" smallint NOT NULL,
	"questionnaire_profile" text NOT NULL,
	"photo_signal" jsonb NOT NULL,
	"final_profile" text NOT NULL,
	"basis" text NOT NULL,
	"concern" text NOT NULL,
	"finding" text,
	"variant" text NOT NULL,
	"recommended_skus" text[] NOT NULL,
	"doctor_suggested" boolean DEFAULT false NOT NULL,
	"scoring_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "results_q_profile_chk" CHECK (questionnaire_profile IN ('stable', 'stressed', 'fragile')),
	CONSTRAINT "results_final_profile_chk" CHECK (final_profile IN ('stable', 'stressed', 'fragile')),
	CONSTRAINT "results_basis_chk" CHECK (basis IN ('questionnaire', 'questionnaire_and_photo')),
	CONSTRAINT "results_concern_chk" CHECK (concern IN ('barrier', 'blemish', 'darkspot', 'dry')),
	CONSTRAINT "results_score_chk" CHECK (questionnaire_score BETWEEN 0 AND 15)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"store_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stores" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"guardian_name" text NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_stores" (
	"user_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	CONSTRAINT "user_stores_user_id_store_id_pk" PRIMARY KEY("user_id","store_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"display_name" text NOT NULL,
	"role" text NOT NULL,
	"password_hash" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_role_chk" CHECK (role IN ('admin', 'da'))
);
--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_consent_version_id_consent_versions_id_fk" FOREIGN KEY ("consent_version_id") REFERENCES "public"."consent_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_da_id_users_id_fk" FOREIGN KEY ("da_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_da_id_users_id_fk" FOREIGN KEY ("da_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outcomes" ADD CONSTRAINT "outcomes_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outcomes" ADD CONSTRAINT "outcomes_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_analyses" ADD CONSTRAINT "photo_analyses_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "results" ADD CONSTRAINT "results_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_stores" ADD CONSTRAINT "user_stores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_stores" ADD CONSTRAINT "user_stores_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_at_idx" ON "ai_usage" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_action_idx" ON "audit_log" USING btree ("action");--> statement-breakpoint
CREATE UNIQUE INDEX "consent_records_consultation_key" ON "consent_records" USING btree ("consultation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "consent_versions_version_lang_key" ON "consent_versions" USING btree ("version","language");--> statement-breakpoint
CREATE INDEX "consultations_store_started_idx" ON "consultations" USING btree ("store_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "consultations_da_started_idx" ON "consultations" USING btree ("da_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "consultations_started_idx" ON "consultations" USING btree ("started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "consultations_deletion_code_key" ON "consultations" USING btree ("deletion_code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "outcomes_idempotency_key" ON "outcomes" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "outcomes_recorded_idx" ON "outcomes" USING btree ("recorded_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "photo_analyses_consultation_idx" ON "photo_analyses" USING btree ("consultation_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "results_final_profile_idx" ON "results" USING btree ("final_profile");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expiry_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stores_name_key" ON "stores" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_key" ON "users" USING btree (lower("username"));