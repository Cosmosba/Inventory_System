-- F-6: durable, user-visible per-row execution notes for import rows.
--
-- Successful import rows need somewhere to record what execution did with a
-- supplied value that it could not use verbatim — currently the supplied
-- Asset Tag: { supplied, assigned, outcome PRESERVED|REPLACED, reason }.
-- errorMessage is reserved for failures, and rawData must stay exactly as
-- uploaded, so neither is suitable.
--
-- Purely additive: nullable, no default, no backfill. Existing rows keep NULL.
ALTER TABLE "import_rows" ADD COLUMN "executionNotes" JSONB;
