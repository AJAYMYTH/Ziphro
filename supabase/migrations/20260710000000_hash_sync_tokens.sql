-- Migration: Hash sync tokens at rest and add expiration
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS sync_token_hash TEXT UNIQUE;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

-- Backfill existing rows by generating SHA-256 hash of plaintext sync_token
UPDATE public.devices 
SET sync_token_hash = encode(sha256(sync_token::bytea), 'hex') 
WHERE sync_token_hash IS NULL AND sync_token IS NOT NULL;

-- Drop the plaintext sync_token column as it is no longer needed
ALTER TABLE public.devices DROP COLUMN IF EXISTS sync_token;
