CREATE TABLE "consultation_aggregates" (
	"month" date NOT NULL,
	"store_id" uuid NOT NULL,
	"final_profile" text NOT NULL,
	"concern" text NOT NULL,
	"basis" text NOT NULL,
	"consultations" integer NOT NULL,
	"purchases" integer NOT NULL,
	"basket_idr_sum" bigint NOT NULL,
	CONSTRAINT "consultation_aggregates_month_store_id_final_profile_concern_basis_pk" PRIMARY KEY("month","store_id","final_profile","concern","basis")
);
