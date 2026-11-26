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
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" text NOT NULL,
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
CREATE TABLE "consultation_aggregates" (
	"month" date NOT NULL,
	"store_name" text NOT NULL,
	"final_profile" text NOT NULL,
	"concern" text NOT NULL,
	"basis" text NOT NULL,
	"consultations" integer NOT NULL,
	"purchases" integer NOT NULL,
	"basket_idr_sum" bigint NOT NULL,
	CONSTRAINT "consultation_aggregates_month_store_name_final_profile_concern_basis_pk" PRIMARY KEY("month","store_name","final_profile","concern","basis")
);
--> statement-breakpoint
CREATE TABLE "consultations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"age_range" text NOT NULL,
	"status" text DEFAULT 'started' NOT NULL,
	"offline" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"scoring_version" text,
	"photo_attempts" smallint DEFAULT 0 NOT NULL,
	"email_sends" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "consultations_age_chk" CHECK (age_range IN ('18-24', '25-34', '35-44', '45-54', '55+')),
	CONSTRAINT "consultations_status_chk" CHECK (status IN ('started', 'answered', 'completed'))
);
--> statement-breakpoint
CREATE TABLE "outcomes" (
	"consultation_id" uuid PRIMARY KEY NOT NULL,
	"store_name" text NOT NULL,
	"da_name" text NOT NULL,
	"purchase" boolean NOT NULL,
	"sku_count" smallint NOT NULL,
	"basket_idr" integer NOT NULL,
	"reward" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"idempotency_key" text NOT NULL,
	CONSTRAINT "outcomes_store_chk" CHECK (store_name IN ('GUARD AEON MALL BSD 2', 'GUARD AEON MALL SENTUL CITY', 'GUARD AEON TANJUNG BARAT', 'GUARD BINTARO LIFE STYLE', 'GUARD EMPORIUM PLUIT MALL', 'GUARD GANDARIA CITY MALL 2', 'GUARD GRAND INDONESIA 2', 'GUARD HERO PURI INDAH MALL', 'GUARD KOTA KASABLANKA', 'GUARD KUNINGAN CITY', 'GUARD LIPPO KARAWACI', 'GUARD LIPPO MALL PURI', 'GUARD LIVING WORLD', 'GUARD LIVING WORLD GRAND WISAT', 'GUARD LIVING WORLD KOTA WISATA', 'GUARD LOTTE SHOPPING AVENUE', 'GUARD MALL ARTHA GADING 2', 'GUARD MALL CENTRAL PARK', 'GUARD MALL KELAPA GADING 2', 'GUARD MALL PLUIT', 'GUARD PACIFIC PLACE MALL', 'GUARD PANTAI INDAH KAPUK', 'GUARD PD INDAH MALL', 'GUARD PLAZA BUARAN', 'GUARD PLAZA INDONESIA 2', 'GUARD PLAZA SENAYAN', 'GUARD PONDOK INDAH MALL 3', 'GUARD PURI INDAH MALL 2', 'GUARD RUKO SABANG', 'GUARD SUMMARECON DUA', 'GUARD TAMAN ANGREK 2', 'GUARD TANGERANG CITY MALL', 'GUARDIAN MARGO CITY DEPOK 2', 'GUARDIAN SUMMARECON MALL BEKAS')),
	CONSTRAINT "outcomes_da_chk" CHECK (da_name IN ('NINO', 'BOBI', 'SYAFIKA', 'DESI', 'SEKTI')),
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
ALTER TABLE "answers" ADD CONSTRAINT "answers_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_consent_version_id_consent_versions_id_fk" FOREIGN KEY ("consent_version_id") REFERENCES "public"."consent_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outcomes" ADD CONSTRAINT "outcomes_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_analyses" ADD CONSTRAINT "photo_analyses_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "results" ADD CONSTRAINT "results_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_at_idx" ON "ai_usage" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_action_idx" ON "audit_log" USING btree ("action");--> statement-breakpoint
CREATE UNIQUE INDEX "consent_records_consultation_key" ON "consent_records" USING btree ("consultation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "consent_versions_version_lang_key" ON "consent_versions" USING btree ("version","language");--> statement-breakpoint
CREATE INDEX "consultations_started_idx" ON "consultations" USING btree ("started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "outcomes_idempotency_key" ON "outcomes" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "outcomes_recorded_idx" ON "outcomes" USING btree ("recorded_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "outcomes_store_idx" ON "outcomes" USING btree ("store_name");--> statement-breakpoint
CREATE INDEX "photo_analyses_consultation_idx" ON "photo_analyses" USING btree ("consultation_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "results_final_profile_idx" ON "results" USING btree ("final_profile");