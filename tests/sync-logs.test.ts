import { describe, it, expect, vi } from 'vitest';
import {
  detectMissingSyncLogsColumn,
  resolveSyncDeviceId,
  resolveSyncRevision,
  fetchUserSyncLog,
  upsertUserSyncLog,
} from '../src/lib/syncLogs';

function createMockSupabase(options: {
  missingCols?: Set<string>;
  row?: Record<string, any> | null;
  selectError?: { code: string; message: string } | null;
  upsertError?: { code: string; message: string } | null;
}) {
  const missingCols = options.missingCols ?? new Set<string>();
  const selectHistory: string[] = [];
  const upsertHistory: Record<string, any>[] = [];

  const client = {
    from: vi.fn((_table: string) => ({
      select: vi.fn((cols: string) => {
        selectHistory.push(cols);
        const requested = cols.split(',').map((c) => c.trim());
        const queryChain = {
          eq: vi.fn(() => queryChain),
          maybeSingle: vi.fn(async () => {
            if (options.selectError) {
              return { data: null, error: options.selectError };
            }
            for (const col of requested) {
              if (missingCols.has(col)) {
                return {
                  data: null,
                  error: { code: '42703', message: `column sync_logs.${col} does not exist` },
                };
              }
            }
            return { data: options.row ?? null, error: null };
          }),
        };
        return queryChain;
      }),
      upsert: vi.fn((payload: Record<string, any>) => {
        upsertHistory.push({ ...payload });
        const checkMissing = () => {
          if (options.upsertError) {
            return options.upsertError;
          }
          for (const key of Object.keys(payload)) {
            if (missingCols.has(key)) {
              return {
                code: 'PGRST204',
                message: `Could not find the '${key}' column of 'sync_logs' in the schema cache`,
              };
            }
          }
          return null;
        };

        const result = async () => {
          const err = checkMissing();
          if (err) return { data: null, error: err };
          return { data: payload, error: null };
        };

        return {
          then: (onFulfilled: any, onRejected: any) => result().then(onFulfilled, onRejected),
          select: vi.fn(() => ({
            single: result,
          })),
        };
      }),
    })),
  };

  return { client: client as any, selectHistory, upsertHistory };
}

describe('sync_logs schema fallback and revision helpers', () => {
  it('detects missing revision or file_id columns from Postgres and PostgREST errors', () => {
    expect(
      detectMissingSyncLogsColumn({ code: '42703', message: 'column sync_logs.revision does not exist' })
    ).toBe('revision');
    expect(
      detectMissingSyncLogsColumn({
        code: 'PGRST204',
        message: "Could not find the 'file_id' column of 'sync_logs' in the schema cache",
      })
    ).toBe('file_id');
    expect(
      detectMissingSyncLogsColumn({ code: '42501', message: 'new row violates row-level security policy' })
    ).toBeNull();
  });

  it('resolves revision from DB column first, then encrypted_blob fallback', () => {
    expect(resolveSyncRevision({ revision: 7, encrypted_blob: { revision: 3 } }, 1)).toBe(7);
    expect(resolveSyncRevision({ encrypted_blob: { revision: 4 } }, 1)).toBe(4);
    expect(resolveSyncRevision({ encrypted_blob: {} }, 1)).toBe(1);
    expect(resolveSyncRevision(null, 0)).toBe(0);
  });

  it('fetchUserSyncLog retries cleanly without missing revision/file_id columns and preserves encrypted_blob', async () => {
    const storedRow = {
      user_id: 'usr_123',
      device_id: 'dev_123',
      checksum: 'abcd'.repeat(16),
      encrypted_blob: { version: '2', revision: 5, ciphertext: 'Zm9v' },
      updated_at: '2026-11-11T00:00:00Z',
    };
    const { client, selectHistory } = createMockSupabase({
      missingCols: new Set(['file_id', 'revision']),
      row: storedRow,
    });

    const res = await fetchUserSyncLog(client, 'usr_123', [
      'checksum',
      'file_id',
      'revision',
    ]);

    expect(res.error).toBeNull();
    expect(res.data).toEqual(storedRow);
    expect(resolveSyncRevision(res.data, 1)).toBe(5);
    expect(selectHistory).toEqual([
      'checksum, file_id, revision',
      'checksum, revision',
      'checksum, encrypted_blob',
    ]);
  });

  it('fetchUserSyncLog surfaces non-schema database errors immediately', async () => {
    const { client, selectHistory } = createMockSupabase({
      selectError: { code: '42501', message: 'permission denied for table sync_logs' },
    });

    const res = await fetchUserSyncLog(client, 'usr_123', ['user_id', 'revision']);
    expect(res.data).toBeNull();
    expect(res.error?.code).toBe('42501');
    expect(selectHistory).toHaveLength(1);
  });

  it('upsertUserSyncLog strips missing optional columns on PGRST204 and retries cleanly', async () => {
    const { client, upsertHistory } = createMockSupabase({
      missingCols: new Set(['file_id', 'revision']),
    });

    const res = await upsertUserSyncLog(
      client,
      {
        user_id: 'usr_123',
        device_id: 'dev_123',
        file_id: 'supabase_sync_log_usr_123',
        checksum: 'abcd'.repeat(16),
        encrypted_blob: { version: '2', revision: 2, ciphertext: 'Zm9v' },
        revision: 2,
        updated_at: '2026-11-11T00:00:00Z',
      },
      { selectSingle: true }
    );

    expect(res.error).toBeNull();
    expect(res.data?.encrypted_blob?.revision).toBe(2);
    expect(upsertHistory).toHaveLength(3);
    expect(upsertHistory[2]).not.toHaveProperty('file_id');
    expect(upsertHistory[2]).not.toHaveProperty('revision');
  });

  it('resolveSyncDeviceId returns existing UUID or provisions a zp_live_ fallback device for non-UUID device ids', async () => {
    const validUuid = '11111111-2222-3333-4444-555555555555';
    const provisionedUuid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const insertedPayloads: Record<string, any>[] = [];

    const mockDevicesClient: any = {
      from: vi.fn(() => ({
        select: vi.fn(() => {
          const filters: Record<string, any> = {};
          const chain: any = {
            eq: vi.fn((k: string, v: any) => {
              filters[k] = v;
              return chain;
            }),
            maybeSingle: vi.fn(async () => {
              if (filters.id === validUuid) {
                return { data: { id: validUuid }, error: null };
              }
              return { data: null, error: null };
            }),
            limit: vi.fn(async () => ({ data: [], error: null })),
          };
          return chain;
        }),
        insert: vi.fn((payload: Record<string, any>) => {
          insertedPayloads.push(payload);
          return {
            select: vi.fn(() => ({
              single: vi.fn(async () => ({ data: { id: provisionedUuid }, error: null })),
            })),
          };
        }),
      })),
    };

    const existingId = await resolveSyncDeviceId(mockDevicesClient, 'usr_1', validUuid, 'Bearer jwt.part.sig');
    expect(existingId).toBe(validUuid);
    expect(insertedPayloads).toHaveLength(0);

    const mcpResolvedId = await resolveSyncDeviceId(mockDevicesClient, 'usr_1', 'mcp', 'Bearer jwt.part.sig');
    expect(mcpResolvedId).toBe(provisionedUuid);
    expect(insertedPayloads).toHaveLength(1);
    expect(insertedPayloads[0].platform).toBe('mcp');
    expect(insertedPayloads[0].device_name).toBe('Ziphro MCP Client');
    expect(insertedPayloads[0].sync_token_hash).toMatch(/^[a-f0-9]{64}$/);
  });
});

