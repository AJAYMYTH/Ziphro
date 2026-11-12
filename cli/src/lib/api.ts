import type { AuthTokenResponse, ApiResponse, SyncMetadata } from './types.js';
import { CLI_VERSION } from './version.js';

// ─── HTTP Client ──────────────────────────────────────────────────────────────

async function request<T>(
  apiUrl: string,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
  } = {},
): Promise<ApiResponse<T>> {
  const url = `${apiUrl.replace(/\/$/, '')}${path}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': `ziphro-cli/${CLI_VERSION}`,
  };

  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  try {
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    const json = (await res.json()) as ApiResponse<T>;
    return json;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error';
    return {
      success: false,
      error: {
        code: 'NETWORK_ERROR',
        message: `Cannot reach API: ${message}`,
      },
    };
  }
}

// ─── Auth API ─────────────────────────────────────────────────────────────────

export async function apiLogin(
  apiUrl: string,
  email: string,
  password: string,
): Promise<ApiResponse<AuthTokenResponse>> {
  return request<AuthTokenResponse>(apiUrl, '/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

export async function apiRegister(
  apiUrl: string,
  email: string,
  password: string,
): Promise<ApiResponse<AuthTokenResponse>> {
  return request<AuthTokenResponse>(apiUrl, '/auth/register', {
    method: 'POST',
    body: { email, password },
  });
}

export async function apiRefreshToken(
  apiUrl: string,
  refreshToken: string,
): Promise<ApiResponse<AuthTokenResponse>> {
  return request<AuthTokenResponse>(apiUrl, '/auth/refresh', {
    method: 'POST',
    body: { refresh_token: refreshToken },
  });
}

export async function apiLogout(
  apiUrl: string,
  token: string,
): Promise<ApiResponse<{ success: boolean }>> {
  return request(apiUrl, '/auth/logout', {
    method: 'POST',
    token,
  });
}

export async function apiWhoami(
  apiUrl: string,
  token: string,
): Promise<ApiResponse<{ email: string; id: string }>> {
  return request(apiUrl, '/auth/me', { token });
}

export async function apiRegisterDevice(
  apiUrl: string,
  token: string,
  deviceName: string,
  platform: 'cli' | 'web' | 'mcp',
): Promise<ApiResponse<{ id: string; sync_token: string }>> {
  return request(apiUrl, '/auth/device', {
    method: 'POST',
    token,
    body: { device_name: deviceName, platform },
  });
}

// ─── Task Sync CRUD API (/api/v1/tasks) ──────────────────────────────────────

export async function apiUploadSync(
  apiUrl: string,
  token: string,
  encryptedBlob: unknown,
  chk: string,
  deviceId: string,
  expectedRevision?: number,
): Promise<ApiResponse<SyncMetadata>> {
  return request(apiUrl, '/api/v1/tasks', {
    method: 'POST',
    token,
    body: {
      encrypted_blob: encryptedBlob,
      checksum: chk,
      device_id: deviceId,
      expected_revision: expectedRevision,
    },
  });
}

export async function apiUpdateSync(
  apiUrl: string,
  token: string,
  encryptedBlob: unknown,
  chk: string,
  deviceId: string,
  expectedRevision?: number,
): Promise<ApiResponse<SyncMetadata>> {
  return request(apiUrl, '/api/v1/tasks', {
    method: 'PUT',
    token,
    body: {
      encrypted_blob: encryptedBlob,
      checksum: chk,
      device_id: deviceId,
      expected_revision: expectedRevision,
    },
  });
}

export async function apiPatchSync(
  apiUrl: string,
  token: string,
  encryptedBlob: unknown,
  chk: string,
  deviceId: string,
  expectedRevision?: number,
): Promise<ApiResponse<SyncMetadata>> {
  return request(apiUrl, '/api/v1/tasks', {
    method: 'PATCH',
    token,
    body: {
      encrypted_blob: encryptedBlob,
      checksum: chk,
      device_id: deviceId,
      expected_revision: expectedRevision,
    },
  });
}

export async function apiDownloadSync(
  apiUrl: string,
  token: string,
  revision?: number,
): Promise<ApiResponse<{ encrypted_blob: unknown; checksum: string; revision?: number; updated_at: string; userId?: string }>> {
  const path = revision !== undefined ? `/api/v1/tasks?revision=${revision}` : '/api/v1/tasks';
  return request(apiUrl, path, { token });
}

export async function apiDeleteTasks(
  apiUrl: string,
  token: string,
): Promise<ApiResponse<{ deleted: boolean; reset: boolean }>> {
  return request(apiUrl, '/api/v1/tasks', {
    method: 'DELETE',
    token,
  });
}

export async function apiSyncStatus(
  apiUrl: string,
  token: string,
): Promise<ApiResponse<SyncMetadata>> {
  return request(apiUrl, '/sync/status', { token });
}
