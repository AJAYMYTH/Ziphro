-- Migration: Create mcp_events table for AI client activity logging
CREATE TABLE IF NOT EXISTS public.mcp_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id),
  agent_name  TEXT NOT NULL,
  tool_name   TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('success', 'error')),
  duration_ms INTEGER,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for querying user's events sorted by time
CREATE INDEX IF NOT EXISTS mcp_events_user_idx ON public.mcp_events(user_id, created_at DESC);

-- Enable RLS
ALTER TABLE public.mcp_events ENABLE ROW LEVEL SECURITY;

-- Row level security policy
DROP POLICY IF EXISTS mcp_events_own ON public.mcp_events;
CREATE POLICY mcp_events_own ON public.mcp_events FOR ALL TO authenticated USING (auth.uid() = user_id);

-- Explicit grants for REST Data API access
GRANT ALL ON public.mcp_events TO authenticated;
GRANT ALL ON public.mcp_events TO service_role;
