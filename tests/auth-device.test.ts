import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockedClients: Array<{ authHeader?: string; upsertCalls: unknown[] }> = [];

let mockGetUserResult: { data: { user: { id: string; email: string } | null }; error: Error | null } = {
  data: { user: null },
  error: null,
};
let mockSignInResult: {
  data: { user: { id: string; email: string } | null; session: { access_token: string } | null };
  error: Error | null;
} = {
  data: { user: null, session: null },
  error: null,
};
let mockUpsertError: { message: string } | null = null;

vi.mock('../src/lib/supabase', async (importOriginal) => {
  process.env.PUBLIC_SUPABASE_URL = process.env.PUBLIC_SUPABASE_URL || 'https://mock-project.supabase.co';
  process.env.PUBLIC_SUPABASE_ANON_KEY = process.env.PUBLIC_SUPABASE_ANON_KEY || 'mock-anon-key';
  const actual = await importOriginal<typeof import('../src/lib/supabase')>();

  return {
    ...actual,
    getSupabaseClient: vi.fn((authHeader?: string) => {
      const record = { authHeader, upsertCalls: [] as unknown[] };
      mockedClients.push(record);
      const token = actual.extractBearerToken(authHeader);

      return {
        auth: {
          getUser: vi.fn(async () => {
            if (!token) {
              return { data: { user: null }, error: new Error('Missing token') };
            }
            return mockGetUserResult;
          }),
          signInWithPassword: vi.fn(async () => mockSignInResult),
        },
        from: vi.fn((table: string) => ({
          upsert: vi.fn(async (payload: unknown) => {
            record.upsertCalls.push({ table, payload });
            // Simulate Supabase RLS enforcement: only authenticated tokens succeed
            if (!token) {
              return { error: { message: 'new row violates row-level security policy for table "devices"' } };
            }
            return { error: mockUpsertError };
          }),
          delete: vi.fn(() => {
            const chain: any = {
              eq: vi.fn(() => chain),
              then: (resolve: (val: any) => void) =>
                Promise.resolve(
                  token
                    ? { error: null }
                    : { error: { message: 'Unauthorized' } }
                ).then(resolve),
            };
            return chain;
          }),
        })),
      };
    }),
  };
});

import { POST as postDevice, DELETE as deleteDevice } from '../src/pages/auth/device';
import { extractBearerToken } from '../src/lib/supabase';

describe('POST /auth/device Bearer auth propagation', () => {
  let reqSeq = 1;
  const nextIp = () => `198.51.100.${reqSeq++}`;

  beforeEach(() => {
    mockedClients.length = 0;
    mockUpsertError = null;
    mockGetUserResult = { data: { user: null }, error: null };
    mockSignInResult = { data: { user: null, session: null }, error: null };
  });

  it('normalizes case-insensitive Bearer prefixes cleanly', () => {
    expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(extractBearerToken('bearer   abc.def.ghi  ')).toBe('abc.def.ghi');
    expect(extractBearerToken('Bearer   ')).toBe('');
    expect(extractBearerToken(undefined)).toBe('');
  });

  it('forwards the incoming Bearer JWT to the devices upsert client', async () => {
    mockGetUserResult = {
      data: { user: { id: 'user-bearer-1', email: 'tester@ziphro.dev' } },
      error: null,
    };

    const req = new Request('http://localhost:4321/auth/device', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer jwt-access-token-123',
        'x-vercel-forwarded-for': nextIp(),
      },
      body: JSON.stringify({ device_name: 'CLI Test', platform: 'cli' }),
    });

    // @ts-ignore Astro APIContext subset
    const res = await postDevice({ request: req });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.success).toBe(true);
    expect(json.data.sync_token).toMatch(/^zp_live_[a-f0-9]{64}$/);
    expect(mockedClients).toHaveLength(1);
    expect(mockedClients[0].authHeader).toBe('Bearer jwt-access-token-123');
    expect(mockedClients[0].upsertCalls).toHaveLength(1);
  });

  it('propagates session access_token after email + authKey sign-in', async () => {
    mockSignInResult = {
      data: {
        user: { id: 'user-login-2', email: 'tester@ziphro.dev' },
        session: { access_token: 'session-jwt-456' },
      },
      error: null,
    };

    const req = new Request('http://localhost:4321/auth/device', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vercel-forwarded-for': nextIp(),
      },
      body: JSON.stringify({
        email: 'tester@ziphro.dev',
        authKey: 'derived-auth-key',
        deviceName: 'MCP Agent',
        clientType: 'mcp',
      }),
    });

    // @ts-ignore Astro APIContext subset
    const res = await postDevice({ request: req });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.success).toBe(true);
    expect(mockedClients).toHaveLength(2);
    expect(mockedClients[0].authHeader).toBeUndefined();
    expect(mockedClients[0].upsertCalls).toHaveLength(0);
    expect(mockedClients[1].authHeader).toBe('Bearer session-jwt-456');
    expect(mockedClients[1].upsertCalls).toHaveLength(1);
  });

  it('returns 401 UNAUTHENTICATED when neither valid Bearer token nor credentials are sent', async () => {
    const req = new Request('http://localhost:4321/auth/device', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vercel-forwarded-for': nextIp(),
      },
      body: JSON.stringify({ device_name: 'Unauthed' }),
    });

    // @ts-ignore Astro APIContext subset
    const res = await postDevice({ request: req });
    const json = await res.json();

    expect(res.status).toBe(401);
    expect(json.success).toBe(false);
    expect(json.error.code).toBe('UNAUTHENTICATED');
  });

  it('returns 401 INVALID_AUTH_KEY when password sign-in fails', async () => {
    mockSignInResult = {
      data: { user: null, session: null },
      error: new Error('Invalid login credentials'),
    };

    const req = new Request('http://localhost:4321/auth/device', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vercel-forwarded-for': nextIp(),
      },
      body: JSON.stringify({ email: 'tester@ziphro.dev', authKey: 'wrong-key' }),
    });

    // @ts-ignore Astro APIContext subset
    const res = await postDevice({ request: req });
    const json = await res.json();

    expect(res.status).toBe(401);
    expect(json.success).toBe(false);
    expect(json.error.code).toBe('INVALID_AUTH_KEY');
  });

  it('rejects disallowed device platform and malformed deviceId in DELETE /auth/device', async () => {
    mockGetUserResult = {
      data: { user: { id: 'user-val-1', email: 'tester@ziphro.dev' } },
      error: null,
    };

    const badPostReq = new Request('http://localhost:4321/auth/device', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer jwt-val-token',
        'x-vercel-forwarded-for': nextIp(),
      },
      body: JSON.stringify({ device_name: 'BadAgent', platform: 'evil_platform' }),
    });
    // @ts-ignore Astro APIContext subset
    const badPostRes = await postDevice({ request: badPostReq });
    expect(badPostRes.status).toBe(400);

    const badDelReq = new Request('http://localhost:4321/auth/device?id=bad;DROP TABLE', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer jwt-val-token' },
    });
    // @ts-ignore Astro APIContext subset
    const badDelRes = await deleteDevice({ request: badDelReq });
    expect(badDelRes.status).toBe(400);

    const validDelAllReq = new Request('http://localhost:4321/auth/device?all=true', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer jwt-val-token' },
    });
    // @ts-ignore Astro APIContext subset
    const validDelAllRes = await deleteDevice({ request: validDelAllReq });
    expect(validDelAllRes.status).toBe(200);
  });
});

