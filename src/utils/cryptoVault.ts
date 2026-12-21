/**
 * Zero-Knowledge Local AES-GCM-256 Vault (v3)
 *
 * - Per-ciphertext random 16-byte salt + random 12-byte IV (header: ENC:v3:<saltB64>:<ivB64>:<cipherB64>)
 * - PBKDF2-SHA256 (120,000 iterations) -> AES-GCM-256
 * - Optional user-supplied passphrase kept strictly in memory (never written to localStorage)
 * - Backward-compatible decryption for legacy ENC:v2: and unencrypted records
 * - SHA-256 integrity hashing helper for .omnivault cross-device sync bundles
 */

const LEGACY_VAULT_SALT = 'omni_secure_device_salt_2026';
const VAULT_PASS_STORAGE_KEY = 'omni_vault_device_seal';
const PBKDF2_ITERATIONS = 120000;
const LEGACY_ITERATIONS = 100000;

// Strictly in-memory session passphrase (cleared on reload / lock)
let memorySessionPassphrase: string | null = null;

export function setSessionPassphrase(passphrase: string | null): void {
  const cleaned = passphrase ? passphrase.trim() : null;
  memorySessionPassphrase = cleaned && cleaned.length > 0 ? cleaned : null;
}

export function hasSessionPassphrase(): boolean {
  return memorySessionPassphrase !== null;
}

export function clearSessionPassphrase(): void {
  memorySessionPassphrase = null;
}

function getCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API is unavailable in this environment.');
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getDevicePassphrase(): string {
  if (memorySessionPassphrase) return memorySessionPassphrase;
  if (typeof localStorage === 'undefined') {
    throw new Error('No passphrase provided and localStorage is unavailable.');
  }
  let pass = localStorage.getItem(VAULT_PASS_STORAGE_KEY);
  if (!pass) {
    const randomArray = new Uint8Array(32);
    getCrypto().getRandomValues(randomArray);
    pass = Array.from(randomArray, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(VAULT_PASS_STORAGE_KEY, pass);
  }
  return pass;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const subtle = getCrypto().subtle;
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function sha256Hex(input: string): Promise<string> {
  const subtle = getCrypto().subtle;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isEncryptedPayload(value: string | null | undefined): boolean {
  if (!value) return false;
  return value.startsWith('ENC:v3:') || value.startsWith('ENC:v2:');
}

export async function encryptData(
  plainText: string,
  customPassphrase?: string
): Promise<string> {
  const c = getCrypto();
  const enc = new TextEncoder();
  const pass = customPassphrase ?? getDevicePassphrase();
  const salt = c.getRandomValues(new Uint8Array(16));
  const iv = c.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pass, salt, PBKDF2_ITERATIONS);

  const cipherBuffer = await c.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(plainText)
  );

  const saltB64 = bytesToBase64(salt);
  const ivB64 = bytesToBase64(iv);
  const cipherB64 = bytesToBase64(new Uint8Array(cipherBuffer));
  return `ENC:v3:${saltB64}:${ivB64}:${cipherB64}`;
}

export async function decryptData(
  cipherText: string,
  customPassphrase?: string
): Promise<string> {
  if (!cipherText) return '';

  // v3 format: ENC:v3:<saltB64>:<ivB64>:<cipherB64>
  if (cipherText.startsWith('ENC:v3:')) {
    const parts = cipherText.split(':');
    if (parts.length !== 5) {
      throw new Error('Corrupted v3 encrypted payload header.');
    }
    const salt = base64ToBytes(parts[2]);
    const iv = base64ToBytes(parts[3]);
    const data = base64ToBytes(parts[4]);
    const pass = customPassphrase ?? getDevicePassphrase();
    const key = await deriveKey(pass, salt, PBKDF2_ITERATIONS);
    try {
      const decrypted = await getCrypto().subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        data as BufferSource
      );
      return new TextDecoder().decode(decrypted);
    } catch {
      throw new Error('Failed to decrypt health record. Invalid passphrase or corrupted data.');
    }
  }

  // Legacy v2 format: ENC:v2:<iv+cipherB64>
  if (cipherText.startsWith('ENC:v2:')) {
    const rawB64 = cipherText.slice('ENC:v2:'.length);
    const bytes = base64ToBytes(rawB64);
    const iv = bytes.slice(0, 12);
    const data = bytes.slice(12);
    const pass = customPassphrase ?? getDevicePassphrase();
    const salt = new TextEncoder().encode(LEGACY_VAULT_SALT);
    const key = await deriveKey(pass, salt, LEGACY_ITERATIONS);
    try {
      const decrypted = await getCrypto().subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        data as BufferSource
      );
      return new TextDecoder().decode(decrypted);
    } catch {
      throw new Error('Failed to decrypt legacy v2 record. Invalid key or corrupted data.');
    }
  }

  // Plaintext legacy data
  return cipherText;
}
