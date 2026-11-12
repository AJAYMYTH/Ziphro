import type { SupabaseClient } from '@supabase/supabase-js';

export interface SyncLogRow {
  user_id?: string;
  device_id?: string | null;
  file_id?: string | null;
  encrypted_blob?: Record<string, any> | null;
  checksum?: string | null;
  revision?: number | string | null;
  updated_at?: string | null;
}

type OptionalSyncLogColumn = 'revision' | 'file_id';

interface DbErrorLike {
  code?: string;
  message?: string;
}

/**
 * Detects whether a Postgres (`42703`) or PostgREST (`PGRST204`) error is caused
 * by an optional migration column (`revision` or `file_id`) not yet existing on `sync_logs`.
 */
export function detectMissingSyncLogsColumn(error: DbErrorLike | null | undefined): OptionalSyncLogColumn | null {
  if (!error) return null;
  const code = error.code || '';
  const message = error.message || '';
  const isMissingCol =
    code === '42703' ||
    code === 'PGRST204' ||
    /column .* does not exist/i.test(message) ||
    /Could not find the ['"]?\w+['"]? column/i.test(message);

  if (!isMissingCol) return null;
  if (/\bfile_id\b/i.test(message) || /sync_logs\.file_id/i.test(message)) return 'file_id';
  if (/\brevision\b/i.test(message) || /sync_logs\.revision/i.test(message)) return 'revision';
  return null;
}

/**
 * Resolves the vault revision from the `sync_logs.revision` column when present,
 * falling back to `encrypted_blob.revision` when the schema migration has not been applied yet.
 */
export function resolveSyncRevision(row: SyncLogRow | null | undefined, fallback: number = 1): number {
  if (!row) return fallback;

  const colRev = row.revision !== undefined && row.revision !== null ? Number(row.revision) : NaN;
  if (Number.isFinite(colRev) && colRev > 0) {
    return colRev;
  }

  const blobRev =
    row.encrypted_blob && typeof row.encrypted_blob === 'object' && row.encrypted_blob.revision !== undefined
      ? Number(row.encrypted_blob.revision)
      : NaN;
  if (Number.isFinite(blobRev) && blobRev > 0) {
    return blobRev;
  }

  return fallback;
}

const DEFAULT_SELECT_COLUMNS = [
  'user_id',
  'device_id',
  'encrypted_blob',
  'checksum',
  'revision',
  'updated_at',
];

/**
 * Fetches a user's `sync_logs` row while transparently falling back when optional
 * migration columns (`revision`, `file_id`) do not yet exist in the database schema.
 */
export async function fetchUserSyncLog(
  databaseClient: SupabaseClient<any, any, any>,
  userId: string,
  columns: string[] = DEFAULT_SELECT_COLUMNS
): Promise<{ data: SyncLogRow | null; error: DbErrorLike | null }> {
  const activeCols = [...columns];

  for (let attempt = 0; attempt <= columns.length + 1; attempt++) {
    const { data, error } = await databaseClient
      .from('sync_logs')
      .select(activeCols.join(', '))
      .eq('user_id', userId)
      .maybeSingle();

    if (!error) {
      return { data: (data as SyncLogRow | null) ?? null, error: null };
    }

    const missingCol = detectMissingSyncLogsColumn(error);
    if (missingCol && activeCols.includes(missingCol)) {
      const idx = activeCols.indexOf(missingCol);
      activeCols.splice(idx, 1);
      // Ensure encrypted_blob is selected if `revision` column was dropped so revision remains readable.
      if (missingCol === 'revision' && !activeCols.includes('encrypted_blob')) {
        activeCols.push('encrypted_blob');
      }
      if (activeCols.length > 0) {
        continue;
      }
    }

    return { data: null, error };
  }

  return { data: null, error: { code: 'SCHEMA_FALLBACK_EXHAUSTED', message: 'Failed to query sync_logs cleanly.' } };
}

/**
 * Upserts a `sync_logs` record by `user_id`, transparently stripping optional migration
 * columns (`revision`, `file_id`) if the target schema has not yet run those migrations.
 */
export async function upsertUserSyncLog(
  databaseClient: SupabaseClient<any, any, any>,
  payload: Record<string, any>,
  options: { selectSingle?: boolean } = {}
): Promise<{ data: SyncLogRow | null; error: DbErrorLike | null }> {
  const activePayload: Record<string, any> = { ...payload };

  for (let attempt = 0; attempt < 4; attempt++) {
    const query = databaseClient
      .from('sync_logs')
      .upsert(activePayload, { onConflict: 'user_id' });

    const { data, error } = options.selectSingle
      ? await query.select().single()
      : await query;

    if (!error) {
      return { data: (data as SyncLogRow | null) ?? null, error: null };
    }

    const missingCol = detectMissingSyncLogsColumn(error);
    if (missingCol && Object.prototype.hasOwnProperty.call(activePayload, missingCol)) {
      delete activePayload[missingCol];
      continue;
    }

    return { data: null, error };
  }

  return { data: null, error: { code: 'SCHEMA_FALLBACK_EXHAUSTED', message: 'Failed to upsert sync_logs cleanly.' } };
}

