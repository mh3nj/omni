import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  clearSessionPassphrase,
  hasSessionPassphrase,
  setSessionPassphrase,
} from '../utils/cryptoVault';
import {
  isTauriEnvironment,
  listDesktopSnapshots,
  restoreDesktopSnapshot,
  DesktopSnapshotInfo,
} from '../utils/desktopStorage';
import {
  createLocalSnapshot,
  deleteLocalSnapshot,
  getAllLocalDataMap,
  getUserPrefs,
  listLocalSnapshots,
  LocalSnapshotMeta,
  OmniUserPrefs,
  restoreLocalSnapshot,
  saveUserPrefs,
  subscribeOmniData,
} from '../utils/omniStore';
import {
  applySyncMerge,
  decodeCompactSyncCode,
  downloadSyncBundle,
  encodeCompactSyncCode,
  exportSyncBundle,
  OmniVaultBundle,
  parseSyncBundle,
  previewSyncMerge,
  SyncMergePreview,
} from '../utils/syncEngine';

export const SyncVaultCenter: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';

  const [prefs, setPrefs] = useState<OmniUserPrefs>(() => getUserPrefs());
  const [syncPassphrase, setSyncPassphrase] = useState('');
  const [importPassphrase, setImportPassphrase] = useState('');
  const [sessionLockedPass, setSessionLockedPass] = useState('');
  const [hasMemPass, setHasMemPass] = useState(() => hasSessionPassphrase());
  const [syncCode, setSyncCode] = useState('');
  const [pasteCode, setPasteCode] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [pendingBundle, setPendingBundle] = useState<{
    bundle: OmniVaultBundle;
    preview: SyncMergePreview;
    rawText: string;
  } | null>(null);
  const [needsPassphraseForRaw, setNeedsPassphraseForRaw] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<LocalSnapshotMeta[]>(() => listLocalSnapshots());
  const [desktopSnaps, setDesktopSnaps] = useState<DesktopSnapshotInfo[]>([]);

  useEffect(() => {
    const refresh = () => {
      setSnapshots(listLocalSnapshots());
      setPrefs(getUserPrefs());
    };
    const unsub = subscribeOmniData(refresh);
    if (isTauriEnvironment()) {
      listDesktopSnapshots().then(setDesktopSnaps).catch(() => {});
    }
    return unsub;
  }, []);

  const flash = (type: 'ok' | 'err' | 'info', text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 5000);
  };

  const updatePref = <K extends keyof OmniUserPrefs>(key: K, value: OmniUserPrefs[K]) => {
    const next = saveUserPrefs({ [key]: value });
    setPrefs(next);
  };

  const handleExportFile = async () => {
    try {
      const bundle = await exportSyncBundle({
        passphrase: syncPassphrase || undefined,
        deviceLabel: prefs.deviceLabel,
      });
      downloadSyncBundle(bundle);
      flash('ok', t('sync.exported_file', { defaultValue: 'Encrypted .omnivault sync bundle exported.' }));
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleGenerateCode = async () => {
    try {
      const bundle = await exportSyncBundle({
        passphrase: syncPassphrase || undefined,
        deviceLabel: prefs.deviceLabel,
      });
      const code = encodeCompactSyncCode(bundle);
      setSyncCode(code);
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(code).catch(() => {});
      }
      flash('ok', t('sync.code_ready', { defaultValue: 'Sync code generated & copied. Paste it on your other device.' }));
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed generating sync code.');
    }
  };

  const processIncomingText = async (rawText: string, passphrase?: string) => {
    try {
      const decoded = decodeCompactSyncCode(rawText);
      const { bundle, dataMap } = await parseSyncBundle(decoded, passphrase);
      const localMap = getAllLocalDataMap();
      const preview = previewSyncMerge(localMap, dataMap);
      setPendingBundle({ bundle, preview, rawText: decoded });
      setNeedsPassphraseForRaw(null);
      flash('info', t('sync.preview_ready', { defaultValue: 'Bundle verified (SHA-256). Review merge diff below.' }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid sync bundle.';
      if (msg === 'PASSPHRASE_REQUIRED') {
        setNeedsPassphraseForRaw(rawText);
        flash('info', t('sync.enter_passphrase', { defaultValue: 'This bundle is encrypted. Enter its passphrase to unlock preview.' }));
      } else {
        flash('err', msg);
      }
    }
  };

  const handleFileImport = (file: File) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      processIncomingText(text, importPassphrase || undefined);
    };
    reader.readAsText(file);
  };

  const handleApplyMerge = () => {
    if (!pendingBundle) return;
    applySyncMerge(pendingBundle.preview.merged);
    setPendingBundle(null);
    setPasteCode('');
    setImportPassphrase('');
    setSnapshots(listLocalSnapshots());
    flash('ok', t('sync.merge_applied', { defaultValue: 'Sync merge applied safely. A rollback snapshot was saved.' }));
  };

  const handleCreateSnapshot = () => {
    const snap = createLocalSnapshot(`Manual Backup (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`);
    if (snap) {
      setSnapshots(listLocalSnapshots());
      flash('ok', t('sync.snapshot_created', { defaultValue: 'Manual recovery snapshot created.' }));
    }
  };

  const handleRestoreSnapshot = (id: string) => {
    if (restoreLocalSnapshot(id)) {
      setSnapshots(listLocalSnapshots());
      flash('ok', t('sync.snapshot_restored', { defaultValue: 'Snapshot restored successfully.' }));
    } else {
      flash('err', t('sync.snapshot_failed', { defaultValue: 'Failed to restore snapshot.' }));
    }
  };

  const handleRestoreDesktopSnapshot = async (fileName: string) => {
    const res = await restoreDesktopSnapshot(fileName);
    if (res) {
      flash('ok', t('sync.snapshot_restored', { defaultValue: 'Desktop vault snapshot restored.' }));
    } else {
      flash('err', t('sync.snapshot_failed', { defaultValue: 'Failed to restore desktop snapshot.' }));
    }
  };

  const handleSetSessionPass = () => {
    if (!sessionLockedPass.trim()) {
      clearSessionPassphrase();
      setHasMemPass(false);
      flash('info', t('sync.pass_cleared', { defaultValue: 'Memory passphrase cleared.' }));
      return;
    }
    setSessionPassphrase(sessionLockedPass.trim());
    setHasMemPass(true);
    setSessionLockedPass('');
    flash('ok', t('sync.pass_active', { defaultValue: 'Session passphrase active (held in RAM only).' }));
  };

  return (
    <div className="space-y-5" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Status Toast Inline */}
      {statusMsg && (
        <div
          className="px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border"
          style={{
            background:
              statusMsg.type === 'ok'
                ? 'var(--status-good-bg)'
                : statusMsg.type === 'err'
                ? 'var(--status-bad-bg)'
                : 'var(--accent-soft)',
            color:
              statusMsg.type === 'ok'
                ? 'var(--status-good-text)'
                : statusMsg.type === 'err'
                ? 'var(--status-bad-text)'
                : 'var(--accent)',
            borderColor: 'var(--border-medium)',
          }}
        >
          <i
            className={`fas ${
              statusMsg.type === 'ok'
                ? 'fa-circle-check'
                : statusMsg.type === 'err'
                ? 'fa-circle-exclamation'
                : 'fa-shield-halved'
            }`}
          />
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* 1. Units & Pharmacokinetic Preferences */}
      <section className="rounded-xl p-4 border space-y-3" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
        <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
          <i className="fas fa-sliders" style={{ color: 'var(--accent)' }} />
          {t('sync.preferences_title', { defaultValue: 'Units & Physiology Calibration' })}
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t('sync.glucose_unit', { defaultValue: 'Glucose Unit' })}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(['mg/dL', 'mmol/L'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => updatePref('glucoseUnit', u)}
                  className="py-1.5 rounded-lg font-semibold border transition"
                  style={{
                    background: prefs.glucoseUnit === u ? 'var(--accent)' : 'var(--surface)',
                    color: prefs.glucoseUnit === u ? 'var(--accent-text)' : 'var(--text-secondary)',
                    borderColor: prefs.glucoseUnit === u ? 'var(--accent)' : 'var(--border-medium)',
                  }}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t('sync.unit_system', { defaultValue: 'Weight & Volume Units' })}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { id: 'metric', label: 'kg / ml' },
                { id: 'imperial', label: 'lbs / fl oz' },
              ] as const).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => updatePref('unitSystem', s.id)}
                  className="py-1.5 rounded-lg font-semibold border transition"
                  style={{
                    background: prefs.unitSystem === s.id ? 'var(--accent)' : 'var(--surface)',
                    color: prefs.unitSystem === s.id ? 'var(--accent-text)' : 'var(--text-secondary)',
                    borderColor: prefs.unitSystem === s.id ? 'var(--accent)' : 'var(--border-medium)',
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t('sync.bedtime_hour', { defaultValue: 'Target Bedtime Hour' })} ({String(prefs.bedtimeHour).padStart(2, '0')}:00)
            </label>
            <input
              type="range"
              min={19}
              max={23}
              step={1}
              value={prefs.bedtimeHour}
              onChange={(e) => updatePref('bedtimeHour', Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t('sync.caffeine_halflife', { defaultValue: 'Caffeine Half-Life' })} ({prefs.caffeineHalfLifeHours.toFixed(1)}h)
            </label>
            <input
              type="range"
              min={3}
              max={9}
              step={0.1}
              value={prefs.caffeineHalfLifeHours}
              onChange={(e) => updatePref('caffeineHalfLifeHours', Number(e.target.value))}
              className="w-full"
            />
          </div>
        </div>
      </section>

      {/* 2. Cross-Device Zero-Knowledge Sync (.omnivault) */}
      <section className="rounded-xl p-4 border space-y-3" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
            <i className="fas fa-arrows-rotate" style={{ color: 'var(--accent)' }} />
            {t('sync.title', { defaultValue: 'Cross-Device Encrypted Sync (.omnivault)' })}
          </h4>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            Web · Desktop · APK
          </span>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {t('sync.subtitle', {
            defaultValue:
              'Sync records offline between Web, Rust Desktop, and Flutter Android using AES-GCM-256 encrypted bundles with SHA-256 verification and smart record-level merge.',
          })}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={prefs.deviceLabel}
            onChange={(e) => updatePref('deviceLabel', e.target.value)}
            placeholder={t('sync.device_name', { defaultValue: 'Device name (e.g. Laptop, Phone)' })}
            className="px-3 py-2 text-xs rounded-lg"
          />
          <input
            type="password"
            value={syncPassphrase}
            onChange={(e) => setSyncPassphrase(e.target.value)}
            placeholder={t('sync.export_passphrase', { defaultValue: 'Sync passphrase (recommended)' })}
            className="px-3 py-2 text-xs rounded-lg"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportFile}
            className="px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition hover:opacity-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            <i className="fas fa-file-shield" />
            {t('sync.export_bundle', { defaultValue: 'Export .omnivault' })}
          </button>
          <button
            type="button"
            onClick={handleGenerateCode}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold border flex items-center gap-2 transition"
            style={{ background: 'var(--surface)', color: 'var(--text-primary)', borderColor: 'var(--border-medium)' }}
          >
            <i className="fas fa-qrcode" />
            {t('sync.generate_code', { defaultValue: 'Copy Sync Code' })}
          </button>
          <label
            className="px-3.5 py-2 rounded-lg text-xs font-semibold border flex items-center gap-2 cursor-pointer transition"
            style={{ background: 'var(--surface)', color: 'var(--text-primary)', borderColor: 'var(--border-medium)' }}
          >
            <i className="fas fa-file-import" />
            {t('sync.import_bundle', { defaultValue: 'Import .omnivault' })}
            <input
              type="file"
              accept=".omnivault,.json"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleFileImport(e.target.files[0])}
            />
          </label>
        </div>

        {syncCode && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {t('sync.generated_code_label', { defaultValue: 'Compact Sync Code (copy to another device):' })}
            </div>
            <textarea
              readOnly
              value={syncCode}
              rows={2}
              dir="ltr"
              className="w-full p-2 text-[11px] font-mono rounded-lg"
            />
          </div>
        )}

        <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-light)' }}>
          <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {t('sync.paste_code_label', { defaultValue: 'Paste Sync Code or .omnivault JSON from another device:' })}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              dir="ltr"
              value={pasteCode}
              onChange={(e) => setPasteCode(e.target.value)}
              placeholder={t('sync.vault_placeholder')}
              className="flex-1 px-3 py-2 text-xs font-mono rounded-lg"
            />
            <button
              type="button"
              disabled={!pasteCode.trim()}
              onClick={() => processIncomingText(pasteCode, importPassphrase || undefined)}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold border disabled:opacity-40"
              style={{ background: 'var(--surface)', color: 'var(--text-primary)', borderColor: 'var(--border-medium)' }}
            >
              {t('sync.preview_merge', { defaultValue: 'Preview Merge' })}
            </button>
          </div>
          {needsPassphraseForRaw && (
            <div className="flex gap-2 items-center">
              <input
                type="password"
                value={importPassphrase}
                onChange={(e) => setImportPassphrase(e.target.value)}
                placeholder={t('sync.unlock_passphrase', { defaultValue: 'Passphrase to unlock bundle' })}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg"
              />
              <button
                type="button"
                onClick={() => processIncomingText(needsPassphraseForRaw, importPassphrase)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                {t('sync.unlock', { defaultValue: 'Unlock' })}
              </button>
            </div>
          )}
        </div>

        {/* Merge Diff Preview Card */}
        {pendingBundle && (
          <div className="p-3.5 rounded-xl border space-y-2.5" style={{ background: 'var(--surface)', borderColor: 'var(--accent)' }}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                {t('sync.diff_title', { defaultValue: 'Verified Sync Diff Preview' })}
              </span>
              <span className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                {pendingBundle.bundle.deviceLabel} · {new Date(pendingBundle.bundle.exportedAt).toLocaleString()}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
              <div className="p-2 rounded-lg" style={{ background: 'var(--status-good-bg)', color: 'var(--status-good-text)' }}>
                <div className="font-bold text-sm">+{pendingBundle.preview.summary.totalAdded}</div>
                <div className="text-[10px]">{t('sync.added', { defaultValue: 'Added' })}</div>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                <div className="font-bold text-sm">{pendingBundle.preview.summary.totalUpdated}</div>
                <div className="text-[10px]">{t('sync.updated', { defaultValue: 'Updated' })}</div>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--status-warn-bg)', color: 'var(--status-warn-text)' }}>
                <div className="font-bold text-sm">{pendingBundle.preview.summary.totalConflicts}</div>
                <div className="text-[10px]">{t('sync.conflicts', { defaultValue: 'Resolved' })}</div>
              </div>
              <div className="p-2 rounded-lg" style={{ background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}>
                <div className="font-bold text-sm">{pendingBundle.preview.summary.totalUnchanged}</div>
                <div className="text-[10px]">{t('sync.unchanged', { defaultValue: 'Same' })}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleApplyMerge}
                className="flex-1 py-2 rounded-lg text-xs font-bold"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                {t('sync.apply_merge', { defaultValue: 'Apply Safe Merge' })}
              </button>
              <button
                type="button"
                onClick={() => setPendingBundle(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold border"
                style={{ borderColor: 'var(--border-medium)', color: 'var(--text-secondary)' }}
              >
                {t('common.cancel', { defaultValue: 'Cancel' })}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Memory-Only Vault Passphrase Lock */}
      <section className="rounded-xl p-4 border space-y-2.5" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
            <i className="fas fa-lock" style={{ color: 'var(--accent)' }} />
            {t('sync.vault_lock_title', { defaultValue: 'Session Vault Passphrase (RAM-Only)' })}
          </h4>
          {hasMemPass && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: 'var(--status-good-bg)', color: 'var(--status-good-text)' }}>
              {t('sync.active', { defaultValue: 'Active' })}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <input
            type="password"
            value={sessionLockedPass}
            onChange={(e) => setSessionLockedPass(e.target.value)}
            placeholder={t('sync.session_pass_placeholder', { defaultValue: 'Optional passphrase (never saved to disk)' })}
            className="flex-1 px-3 py-2 text-xs rounded-lg"
          />
          <button
            type="button"
            onClick={handleSetSessionPass}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold border"
            style={{ background: 'var(--surface)', color: 'var(--text-primary)', borderColor: 'var(--border-medium)' }}
          >
            {sessionLockedPass.trim() ? t('sync.set_lock', { defaultValue: 'Set' }) : t('sync.clear_lock', { defaultValue: 'Clear' })}
          </button>
        </div>
      </section>

      {/* 4. Rolling Snapshot Restore Browser */}
      <section className="rounded-xl p-4 border space-y-3" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
            <i className="fas fa-clock-rotate-left" style={{ color: 'var(--accent)' }} />
            {t('sync.snapshots_title', { defaultValue: 'Local Recovery Snapshots' })}
          </h4>
          <button
            type="button"
            onClick={handleCreateSnapshot}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border"
            style={{ background: 'var(--surface)', color: 'var(--accent)', borderColor: 'var(--border-medium)' }}
          >
            + {t('sync.create_snapshot', { defaultValue: 'Save Snapshot' })}
          </button>
        </div>

        {snapshots.length === 0 && desktopSnaps.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {t('sync.no_snapshots', { defaultValue: 'No snapshots yet. Click Save Snapshot or sync to create an automatic recovery point.' })}
          </p>
        ) : (
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="flex items-center justify-between gap-2 p-2 rounded-lg border text-xs"
                style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    {snap.label}
                  </div>
                  <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {snap.date} · {snap.keyCount} keys · {(snap.sizeBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleRestoreSnapshot(snap.id)}
                    className="px-2 py-1 rounded text-[11px] font-semibold"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {t('sync.restore', { defaultValue: 'Restore' })}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteLocalSnapshot(snap.id);
                      setSnapshots(listLocalSnapshots());
                    }}
                    className="px-2 py-1 rounded text-[11px]"
                    style={{ color: 'var(--status-bad-text)' }}
                    aria-label={t('common.delete', { defaultValue: 'Delete' })}
                  >
                    <i className="fas fa-trash" />
                  </button>
                </div>
              </div>
            ))}
            {desktopSnaps.map((ds) => (
              <div
                key={ds.fileName}
                className="flex items-center justify-between gap-2 p-2 rounded-lg border text-xs"
                style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    {ds.fileName}
                  </div>
                  <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    Desktop Vault · {(ds.sizeBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRestoreDesktopSnapshot(ds.fileName)}
                  className="px-2 py-1 rounded text-[11px] font-semibold shrink-0"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {t('sync.restore', { defaultValue: 'Restore' })}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
