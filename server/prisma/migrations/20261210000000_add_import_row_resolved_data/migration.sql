-- Add resolvedData column to import_rows
-- Stores FK UUIDs resolved during validation, separately from the original
-- Excel rawData.  Null until validation has been run and persisted.
ALTER TABLE "import_rows"
  ADD COLUMN "resolvedData" JSONB;
