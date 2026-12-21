import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeCompactSyncCode,
  encodeCompactSyncCode,
  exportSyncBundle,
  parseSyncBundle,
  previewSyncMerge,
} from './syncEngine';

test('exportSyncBundle & parseSyncBundle round-trip with encryption & SHA-256 verification', async () => {
  const bundle = await exportSyncBundle({
    passphrase: 'sync-secret-password',
    deviceId: 'laptop_1',
    deviceLabel: 'Work Laptop',
    dataMap: {
      omni_water: [{ id: 'w1', amount: 500, date: '2026-12-18', updatedAt: '2026-12-18T10:00:00Z' }],
      omni_unknown_junk: ['should-be-filtered'],
    },
  });

  assert.equal(bundle.format, 'omni-vault');
  assert.equal(bundle.encrypted, true);

  const code = encodeCompactSyncCode(bundle);
  assert.ok(code.startsWith('OMNI1:'));

  const decodedJson = decodeCompactSyncCode(code);
  const parsed = await parseSyncBundle(decodedJson, 'sync-secret-password');
  assert.equal(parsed.verified, true);
  assert.ok(Array.isArray(parsed.dataMap.omni_water));
  assert.equal('omni_unknown_junk' in parsed.dataMap, false);
});

test('parseSyncBundle detects missing passphrase and tampered checksum', async () => {
  const encryptedBundle = await exportSyncBundle({
    passphrase: 'abc',
    deviceId: 'd1',
    dataMap: { omni_water: [{ id: 'w1', amount: 300, date: '2026-12-18' }] },
  });
  await assert.rejects(() => parseSyncBundle(JSON.stringify(encryptedBundle)), /PASSPHRASE_REQUIRED/);

  const plainBundle = await exportSyncBundle({
    deviceId: 'd1',
    dataMap: { omni_water: [{ id: 'w1', amount: 300, date: '2026-12-18' }] },
  });
  plainBundle.checksum = '0'.repeat(64);
  await assert.rejects(() => parseSyncBundle(JSON.stringify(plainBundle)), /checksum mismatch/i);
});

test('previewSyncMerge merges deterministically by id and latest updatedAt wins', () => {
  const local = {
    omni_glucose: [
      { id: 'g1', value: 100, updatedAt: '2026-12-18T08:00:00Z' },
      { id: 'g2', value: 112, updatedAt: '2026-12-18T09:00:00Z' },
    ],
  };
  const incoming = {
    omni_glucose: [
      { id: 'g1', value: 105, updatedAt: '2026-12-18T11:00:00Z' }, // newer -> replaces
      { id: 'g2', value: 99, updatedAt: '2026-12-18T07:00:00Z' }, // older -> ignored
      { id: 'g3', value: 94, updatedAt: '2026-12-18T12:00:00Z' }, // new -> added
    ],
  };
  const preview = previewSyncMerge(local, incoming);
  assert.equal(preview.summary.totalAdded, 1);
  assert.equal(preview.summary.totalConflicts, 2);
  assert.equal(preview.summary.totalUpdated, 1);

  const list = preview.merged.omni_glucose as { id: string; value: number }[];
  const byId = Object.fromEntries(list.map((r) => [r.id, r.value]));
  assert.deepEqual(byId, { g1: 105, g2: 112, g3: 94 });
});
