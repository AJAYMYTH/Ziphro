import type { EncryptedBlob, IStorageProvider } from '@taskair/types';

// Helper to get environment variables safely
const getEnv = (key: string): string => {
  if (typeof process !== 'undefined' && process.env && process.env[key]) {
    return process.env[key] as string;
  }
  // @ts-ignore
  if (import.meta.env && import.meta.env[key]) {
    // @ts-ignore
    return import.meta.env[key] as string;
  }
  return '';
};

/**
 * Real Google Drive REST API v3 Provider.
 * Stores encrypted task bundles in the application-specific hidden folder (spaces=appDataFolder).
 * Users cannot view or accidentally delete TaskAir bundles from their standard Drive UI.
 */
export class GoogleDriveProvider implements IStorageProvider {
  readonly name = 'Google Drive (appDataFolder)';
  private accessToken?: string;

  constructor(accessToken?: string) {
    this.accessToken = accessToken || getEnv('GOOGLE_DRIVE_ACCESS_TOKEN');
  }

  async uploadTaskBundle(
    userId: string,
    encryptedBlob: EncryptedBlob,
    checksum: string,
    revision: number
  ): Promise<string> {
    const filename = `taskair-${userId}-rev${revision}.enc`;

    if (!this.accessToken) {
      console.warn(
        '[GoogleDriveProvider] GOOGLE_DRIVE_ACCESS_TOKEN is not set. Operating in offline stub mode.'
      );
      return `gdrive_appdata_stub_${Date.now()}`;
    }

    try {
      const metadata = {
        name: filename,
        parents: ['appDataFolder'],
        properties: {
          checksum,
          revision: revision.toString(),
          userId,
        },
      };

      const boundary = '-------TaskAirBoundary' + Math.random().toString(36).substring(2);
      const delimiter = `\r\n--${boundary}\r\n`;
      const closeDelimiter = `\r\n--${boundary}--`;

      const multipartRequestBody =
        delimiter +
        'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify(metadata) +
        delimiter +
        'Content-Type: application/octet-stream\r\n\r\n' +
        JSON.stringify(encryptedBlob) +
        closeDelimiter;

      const response = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: multipartRequestBody,
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Google Drive API error (${response.status}): ${errorText}`);
      }

      const fileJson = (await response.json()) as { id: string };
      console.log(`[GoogleDriveProvider] Successfully uploaded ${filename} as fileId ${fileJson.id}`);
      return fileJson.id;
    } catch (err) {
      console.error('[GoogleDriveProvider] Upload failed:', err);
      throw err;
    }
  }

  async downloadTaskBundle(userId: string, fileId: string): Promise<EncryptedBlob | null> {
    if (!this.accessToken) return null;

    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
      {
        headers: { Authorization: `Bearer ${this.accessToken}` },
      }
    );

    if (!response.ok) return null;
    return (await response.json()) as EncryptedBlob;
  }
}

/**
 * Cloudflare R2 / AWS S3 Compatible Storage Provider.
 */
export class S3StorageProvider implements IStorageProvider {
  readonly name = 'S3 / Cloudflare R2';
  private endpoint: string;
  private bucket: string;

  constructor() {
    this.endpoint = getEnv('STORAGE_S3_ENDPOINT') || getEnv('R2_ENDPOINT');
    this.bucket = getEnv('STORAGE_S3_BUCKET') || 'taskair-backups';
  }

  async uploadTaskBundle(
    userId: string,
    encryptedBlob: EncryptedBlob,
    checksum: string,
    revision: number
  ): Promise<string> {
    const key = `backups/${userId}/rev_${revision}_${checksum.slice(0, 8)}.enc`;

    if (!this.endpoint) {
      return `s3_stub_${Date.now()}`;
    }

    const res = await fetch(`${this.endpoint.replace(/\/$/, '')}/${this.bucket}/${key}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-amz-meta-checksum': checksum,
        'x-amz-meta-revision': revision.toString(),
      },
      body: JSON.stringify(encryptedBlob),
    });

    if (!res.ok) {
      throw new Error(`S3 upload failed with HTTP ${res.status}`);
    }

    return key;
  }
}

/**
 * Fallback Database Storage Provider (default).
 * Relies directly on Supabase PostgreSQL sync_logs table.
 */
export class DatabaseStorageProvider implements IStorageProvider {
  readonly name = 'Database Storage (Supabase sync_logs)';

  async uploadTaskBundle(
    userId: string,
    _encryptedBlob: EncryptedBlob,
    _checksum: string,
    _revision: number
  ): Promise<string> {
    return `supabase_sync_log_${userId}`;
  }
}

/**
 * Storage Provider Factory.
 */
export function getStorageProvider(): IStorageProvider {
  if (getEnv('GOOGLE_DRIVE_ACCESS_TOKEN')) {
    return new GoogleDriveProvider();
  }
  if (getEnv('STORAGE_S3_ENDPOINT') || getEnv('R2_ENDPOINT')) {
    return new S3StorageProvider();
  }
  return new DatabaseStorageProvider();
}

/**
 * Backwards-compatible DriveService adapter.
 */
export class DriveService {
  private provider: IStorageProvider;

  constructor() {
    this.provider = getStorageProvider();
  }

  async uploadTaskBundle(
    userId: string,
    encryptedBlob: unknown,
    checksum: string,
    revision: number = 1
  ): Promise<string> {
    return this.provider.uploadTaskBundle(
      userId,
      encryptedBlob as EncryptedBlob,
      checksum,
      revision
    );
  }
}
