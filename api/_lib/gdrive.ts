import { getEnv } from '../_config/env.js';
import { SignJWT, importPKCS8 } from 'jose';

// Google Drive API using fetch (no heavy SDK)
let accessToken: string | null = null;
let tokenExpiry = 0;

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
}

// Check if Google Drive is properly configured
function requireGDriveConfig(): { serviceAccountJson: string; folderId: string } {
  const env = getEnv();

  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    throw new Error('Google Drive not configured: GOOGLE_SERVICE_ACCOUNT_JSON is missing');
  }

  if (!env.GOOGLE_DRIVE_FOLDER_ID) {
    throw new Error('Google Drive not configured: GOOGLE_DRIVE_FOLDER_ID is missing');
  }

  return {
    serviceAccountJson: env.GOOGLE_SERVICE_ACCOUNT_JSON,
    folderId: env.GOOGLE_DRIVE_FOLDER_ID,
  };
}

async function getAccessToken(): Promise<string> {
  // Return cached token if still valid
  if (accessToken && Date.now() < tokenExpiry - 60000) {
    return accessToken;
  }

  const config = requireGDriveConfig();
  const credentials: ServiceAccountCredentials = JSON.parse(
    Buffer.from(config.serviceAccountJson, 'base64').toString()
  );

  // Create JWT for service account
  const privateKey = await importPKCS8(credentials.private_key, 'RS256');
  const now = Math.floor(Date.now() / 1000);

  const jwt = await new SignJWT({
    scope: 'https://www.googleapis.com/auth/drive.file',
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(credentials.client_email)
    .setSubject(credentials.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);

  // Exchange JWT for access token
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to get access token: ${response.status} - ${errorText}`);
  }

  let data: { access_token: string; expires_in: number };
  try {
    data = await response.json() as { access_token: string; expires_in: number };
  } catch {
    throw new Error('Invalid JSON response from Google OAuth');
  }

  accessToken = data.access_token;
  tokenExpiry = Date.now() + data.expires_in * 1000;

  return accessToken;
}

// Create a folder for a restaurant's photos
export async function createPhotoFolder(
  restaurantName: string,
  date: string
): Promise<string> {
  const config = requireGDriveConfig();
  const token = await getAccessToken();
  const folderName = `${date}-${restaurantName.replace(/[/\\]/g, '-')}`;

  const response = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [config.folderId],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to create folder: ${response.status} - ${errorText}`);
  }

  let data: { id: string; webViewLink: string };
  try {
    data = await response.json() as { id: string; webViewLink: string };
  } catch {
    throw new Error('Invalid JSON response from Google Drive API');
  }

  return data.webViewLink || data.id || '';
}

// Upload a photo to a specific folder
export async function uploadPhotoToFolder(
  photoBuffer: Buffer,
  filename: string,
  folderId: string
): Promise<string> {
  const token = await getAccessToken();

  // Use multipart upload for binary content
  const boundary = '-------314159265358979323846';
  const metadata = JSON.stringify({
    name: filename,
    parents: [folderId],
  });

  // Build multipart body
  const metadataPart = Buffer.from(
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    metadata + '\r\n'
  );

  const imagePart = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`),
    photoBuffer,
    Buffer.from('\r\n'),
  ]);

  const endPart = Buffer.from(`--${boundary}--`);

  const body = Buffer.concat([metadataPart, imagePart, endPart]);

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to upload photo: ${response.status} - ${errorText}`);
  }

  let data: { id: string; webViewLink: string };
  try {
    data = await response.json() as { id: string; webViewLink: string };
  } catch {
    throw new Error('Invalid JSON response from Google Drive API');
  }

  return data.webViewLink || data.id || '';
}

// Create folder and return its ID (not just webViewLink)
export async function createPhotoFolderWithId(
  restaurantName: string,
  date: string
): Promise<{ folderId: string; folderUrl: string }> {
  const config = requireGDriveConfig();
  const token = await getAccessToken();
  const folderName = `${date}-${restaurantName.replace(/[/\\]/g, '-')}`;

  const response = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [config.folderId],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to create folder: ${response.status} - ${errorText}`);
  }

  let data: { id: string; webViewLink: string };
  try {
    data = await response.json() as { id: string; webViewLink: string };
  } catch {
    throw new Error('Invalid JSON response from Google Drive API');
  }

  return {
    folderId: data.id,
    folderUrl: data.webViewLink || `https://drive.google.com/drive/folders/${data.id}`,
  };
}

// Upload export file
export async function uploadExportFile(
  content: string,
  filename: string
): Promise<string> {
  const config = requireGDriveConfig();
  const token = await getAccessToken();

  // Simple upload using multipart
  const boundary = '-------314159265358979323846';
  const metadata = JSON.stringify({
    name: filename,
    parents: [config.folderId],
  });

  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    metadata + '\r\n' +
    `--${boundary}\r\n` +
    'Content-Type: application/json\r\n\r\n' +
    content + '\r\n' +
    `--${boundary}--`;

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to upload export file: ${response.status} - ${errorText}`);
  }

  let data: { id: string; webViewLink: string };
  try {
    data = await response.json() as { id: string; webViewLink: string };
  } catch {
    throw new Error('Invalid JSON response from Google Drive API');
  }

  return data.webViewLink || '';
}
