-- Migration: Add monotonic revision counter to sync_logs for replay & rollback protection (SEC-05)
ALTER TABLE public.sync_logs ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 1;

-- Add index to support monotonic revision check
CREATE INDEX IF NOT EXISTS sync_logs_user_revision_idx ON public.sync_logs(user_id, revision);
