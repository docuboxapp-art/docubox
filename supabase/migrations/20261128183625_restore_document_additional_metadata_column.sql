-- Restore the original document JSON column required by atomic draft saves.
-- Preserve the deployed metadata table, its access policies and its lock trigger.
ALTER TABLE public.documentos
  ADD COLUMN IF NOT EXISTS additional_metadata jsonb NOT NULL DEFAULT '[]'::jsonb;
