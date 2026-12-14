DROP INDEX "llm_keys_one_active_per_user_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "llm_keys_user_provider_idx" ON "llm_keys" USING btree ("user_id","provider");