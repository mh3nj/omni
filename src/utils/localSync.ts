import i18n from '../i18n';
import {
  applySyncMerge,
  previewSyncMerge,
  type OmniVaultBundle,
} from './syncEngine';
import { getAllLocalDataMap } from './omniStore';

const HTTP_PORT = 40410;
const SYNC_TIMEOUT_MS = 25000;

export interface LocalSyncSummary {
  keys: number;
  added: number;
  updated: number;
  conflicts: number;
}

type CodedError = Error & { code: string };

function lanError(code: string, params?: Record<string, unknown>): CodedError {
  const key = `sync.error_${code}`;
  let message = String(i18n.t(key as any, params as any));
  if (message === key) message = String(i18n.t('sync.error_host_error' as any));
  const err = new Error(message) as CodedError;
  err.code = code;
  return err;
}

function errorFromResponse(body: string, status: number): CodedError {
  try {
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed.error === 'string') {
      return lanError(parsed.error);
    }
  } catch {}
  return lanError('http_status', { status });
}

export function normalizeHost(input: string): string {
  let value = input.trim();
  if (!value) throw lanError('enter_host');
  if (value.includes('://')) value = value.slice(value.indexOf('://') + 3);
  value = value.split('/')[0].trim();
  if (!value) throw lanError('enter_host');
  if (!/^[0-9a-zA-Z.\-]+(:\d+)?$/.test(value)) throw lanError('invalid_host');
  if (!value.includes(':')) value = `${value}:${HTTP_PORT}`;
  const [host, portText] = value.split(':');
  const port = Number(portText);
  if (!host || !Number.isFinite(port) || port <= 0 || port > 65535) throw lanError('invalid_host');
  return `${host}:${port}`;
}

function extractPayload(bundle: unknown): Record<string, unknown> {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    throw lanError('invalid_bundle');
  }
  const data = bundle as Record<string, unknown>;
  if (data.encrypted === true) throw lanError('encrypted_not_supported');
  const merged = data.merged && typeof data.merged === 'object' && !Array.isArray(data.merged)
    ? (data.merged as Record<string, unknown>)
    : null;
  let payload: unknown = data.payload ?? merged?.payload ?? merged ?? data.data;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      throw lanError('invalid_bundle');
    }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw lanError('invalid_bundle');
  }
  return payload as Record<string, unknown>;
}

function buildBundle(map: Record<string, unknown>): OmniVaultBundle {
  return {
    format: 'omni-vault',
    version: 1,
    deviceId: 'omni_web',
    deviceLabel: 'Omni Web',
    exportedAt: new Date().toISOString(),
    encrypted: false,
    checksum: 'lan',
    payload: JSON.stringify(map),
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw lanError('host_timeout');
    throw lanError('host_unreachable');
  } finally {
    window.clearTimeout(timer);
  }
}

/** Full two-way sync with a desktop or mobile host on the local network. */
export async function syncWithLanHost(hostInput: string): Promise<LocalSyncSummary> {
  const host = normalizeHost(hostInput);
  const localMap = getAllLocalDataMap();
  const bundle = buildBundle(localMap);
  const response = await fetchWithTimeout(
    `http://${host}/sync`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bundle),
    },
    SYNC_TIMEOUT_MS
  );
  const text = await response.text();
  if (!response.ok) throw errorFromResponse(text, response.status);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw lanError('invalid_bundle');
  }
  const remoteMap = extractPayload(parsed);
  if (Object.keys(remoteMap).length === 0 && Object.keys(localMap).length > 0) {
    throw lanError('empty_payload');
  }
  const preview = previewSyncMerge(localMap, remoteMap);
  applySyncMerge(preview.merged);
  return {
    keys: Object.keys(preview.merged).length,
    added: preview.summary.totalAdded,
    updated: preview.summary.totalUpdated,
    conflicts: preview.summary.totalConflicts,
  };
}
