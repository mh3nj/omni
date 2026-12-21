// Real Google Drive sync via Google Identity Services (OAuth 2.0 implicit flow)
// + Drive API v3 with `drive.file` scope — the app can only see files it created.

const CLIENT_ID_KEY = 'omni_google_client_id';
const FOLDER_ID_KEY = 'omni_google_drive_folder_id';
const TOKEN_KEY = 'omni_google_access_token';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GSI_SRC = 'https://accounts.google.com/gsi/client';
const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
const APP_FOLDER_NAME = 'Omni Backups';

// ── Client ID helpers ──
export const getGoogleClientId = (): string => localStorage.getItem(CLIENT_ID_KEY) || '';
export const saveGoogleClientId = (id: string) => localStorage.setItem(CLIENT_ID_KEY, id.trim());

// ── Token helpers ──
export const getGoogleToken = (): string | null => sessionStorage.getItem(TOKEN_KEY);
export const clearGoogleToken = () => sessionStorage.removeItem(TOKEN_KEY);

// ── GSI loader (load once) ──
let gsiPromise: Promise<any> | null = null;

const loadGSI = (): Promise<any> => {
  if (gsiPromise) return gsiPromise;
  gsiPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('gsi-client');
    if (existing && (window as any).google?.accounts) {
      resolve((window as any).google);
      return;
    }
    const script = document.createElement('script');
    script.id = 'gsi-client';
    script.src = GSI_SRC;
    script.async = true;
    script.onload = () => {
      if ((window as any).google?.accounts) resolve((window as any).google);
      else reject(new Error('Google Identity Services failed to initialize'));
    };
    script.onerror = () => {
      gsiPromise = null;
      reject(new Error('Could not load Google Identity Services. Check your connection.'));
    };
    document.head.appendChild(script);
  });
  return gsiPromise;
};

let tokenClient: any = null;
let tokenCallback: ((token: string) => void) | null = null;
let tokenErrorCallback: ((err: Error) => void) | null = null;

/**
 * Opens the Google OAuth consent popup. Resolves with an access token.
 * The user must provide their own OAuth Client ID (Web application type).
 */
export const connectGoogle = (clientId: string): Promise<string> => {
  return new Promise(async (resolve, reject) => {
    try {
      if (!clientId) {
        reject(new Error('No Client ID provided'));
        return;
      }
      const google = await loadGSI();
      if (!tokenClient) {
        tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPE,
          callback: (resp: any) => {
            if (resp.access_token) {
              sessionStorage.setItem(TOKEN_KEY, resp.access_token);
              tokenCallback?.(resp.access_token);
            } else {
              const err = new Error(resp.error_description || resp.error || 'Google authorization failed');
              tokenErrorCallback?.(err);
            }
            tokenCallback = null;
            tokenErrorCallback = null;
          },
        });
      }
      tokenCallback = resolve;
      tokenErrorCallback = reject;
      tokenClient.requestAccessToken({ prompt: 'consent' });
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
};

// ── Drive API helpers ──
const driveFetch = async (url: string, init: RequestInit = {}, token?: string) => {
  const t = token || getGoogleToken();
  if (!t) throw new Error('Not connected to Google');
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${t}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearGoogleToken();
    throw new Error('Google session expired. Please reconnect.');
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Drive API error (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
};

// Find or create the "Omni Backups" folder
export const getOrCreateFolder = async (): Promise<string> => {
  const cached = localStorage.getItem(FOLDER_ID_KEY);
  if (cached) return cached;

  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    `name='${APP_FOLDER_NAME}' and mimeType='${DRIVE_FOLDER_MIME}' and trashed=false`
  )}&fields=files(id,name)`;
  const searchRes = await driveFetch(searchUrl);
  const searchData = await searchRes.json();

  if (searchData.files?.length > 0) {
    localStorage.setItem(FOLDER_ID_KEY, searchData.files[0].id);
    return searchData.files[0].id;
  }

  const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: APP_FOLDER_NAME,
      mimeType: DRIVE_FOLDER_MIME,
    }),
  });
  const created = await createRes.json();
  if (!created.id) throw new Error('Could not create backup folder');
  localStorage.setItem(FOLDER_ID_KEY, created.id);
  return created.id;
};

export interface DriveBackup {
  id: string;
  name: string;
  createdTime: string;
  size: string;
}

// Upload a backup file to Drive
export const uploadBackupToDrive = async (
  fileName: string,
  fileBlob: Blob,
  onProgress?: (pct: number) => void,
): Promise<DriveBackup> => {
  const folderId = await getOrCreateFolder();

  const form = new FormData();
  const metadata = new Blob(
    [JSON.stringify({ name: fileName, parents: [folderId] })],
    { type: 'application/json' },
  );
  form.append('metadata', metadata);
  form.append('file', fileBlob, fileName);

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,createdTime',
    { method: 'POST', body: form },
  );
  const data = await res.json();
  onProgress?.(100);
  return {
    id: data.id,
    name: data.name,
    createdTime: data.createdTime,
    size: data.size ? `${(parseInt(data.size) / 1024).toFixed(1)} KB` : '—',
  };
};

// List backups already in Drive
export const listDriveBackups = async (): Promise<DriveBackup[]> => {
  let folderId: string;
  try {
    folderId = await getOrCreateFolder();
  } catch {
    return [];
  }
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    `'${folderId}' in parents and trashed=false`
  )}&orderBy=createdTime desc&fields=files(id,name,createdTime,size)&pageSize=50`;
  const res = await driveFetch(url);
  const data = await res.json();
  return (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    createdTime: f.createdTime,
    size: f.size ? `${(parseInt(f.size) / 1024).toFixed(1)} KB` : '—',
  }));
};

// Download a backup from Drive
export const downloadDriveBackup = async (fileId: string): Promise<Blob> => {
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
  return res.blob();
};

// Delete a backup from Drive
export const deleteDriveBackup = async (fileId: string): Promise<void> => {
  await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, { method: 'DELETE' });
};

// Sign out of Google (revoke + clear local state)
export const disconnectGoogle = async () => {
  const token = getGoogleToken();
  try {
    if (token) {
      const google = await loadGSI().catch(() => null);
      if (google?.accounts?.oauth2?.revoke) {
        await new Promise<void>((resolve) => google.accounts.oauth2.revoke(token, resolve));
      }
    }
  } catch { /* ignore revoke errors */ }
  clearGoogleToken();
};
