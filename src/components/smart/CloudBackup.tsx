import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  connectGoogle,
  deleteDriveBackup,
  disconnectGoogle,
  downloadDriveBackup,
  getGoogleClientId,
  getGoogleToken,
  listDriveBackups,
  saveGoogleClientId,
  uploadBackupToDrive,
  type DriveBackup,
} from '../../utils/googleDriveSync';
import { createBackupZip } from '../../utils/emailBackup';

interface CloudConfig {
  enabled: boolean;
  syncInterval: number;
  lastSync: string;
}

export default function CloudBackup() {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [config, setConfig] = useState<CloudConfig>(() => {
    const saved = localStorage.getItem('omni_cloud_config');
    if (saved) return JSON.parse(saved);
    return { enabled: false, syncInterval: 60, lastSync: '' };
  });
  const [clientId, setClientId] = useState(getGoogleClientId());
  const [isConnected, setIsConnected] = useState(!!getGoogleToken());
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');
  const [driveBackups, setDriveBackups] = useState<DriveBackup[]>([]);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);

  const [emailAddress, setEmailAddress] = useState('');
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState('');

  const saveConfig = (newConfig: CloudConfig) => {
    setConfig(newConfig);
    localStorage.setItem('omni_cloud_config', JSON.stringify(newConfig));
  };

  const showStatus = (msg: string, _isError?: boolean) => {
    setSyncStatus(msg);
    setTimeout(() => setSyncStatus(''), 6000);
  };

  const refreshBackups = useCallback(async () => {
    if (!getGoogleToken()) return;
    setIsLoadingBackups(true);
    try {
      setDriveBackups(await listDriveBackups());
    } catch (e) {
      setIsConnected(!!getGoogleToken());
    }
    setIsLoadingBackups(false);
  }, []);

  useEffect(() => {
    if (getGoogleToken()) refreshBackups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected]);

  const handleConnect = async () => {
    if (!clientId.trim()) {
      showStatus(t('cloud.google_need_client_id'), false);
      return;
    }
    saveGoogleClientId(clientId);
    setIsConnecting(true);
    try {
      await connectGoogle(clientId.trim());
      setIsConnected(true);
      showStatus(t('cloud.google_connected'));
      refreshBackups();
    } catch (e) {
      showStatus(e instanceof Error ? e.message : t('cloud.google_failed'), false);
      setIsConnected(false);
    }
    setIsConnecting(false);
  };

  const handleDisconnect = async () => {
    await disconnectGoogle();
    setIsConnected(false);
    setDriveBackups([]);
    showStatus(t('cloud.google_disconnected'));
  };

  const handleSyncNow = async () => {
    if (!getGoogleToken()) {
      showStatus(t('cloud.google_need_connect'), false);
      return;
    }
    setIsSyncing(true);
    showStatus(t('cloud.syncing'));
    try {
      const zip = await createBackupZip();
      const now = new Date();
      const fileName = `omni_backup_${now.toISOString().split('T')[0]}_${now.getTime()}.zip`;
      const uploaded = await uploadBackupToDrive(fileName, zip);
      saveConfig({ ...config, lastSync: new Date().toISOString() });
      showStatus(`${t('cloud.sync_success')} — ${uploaded.name}`);
      refreshBackups();
    } catch (e) {
      showStatus(e instanceof Error ? e.message : t('cloud.google_failed'), false);
      if ((e as Error).message.includes('expired')) setIsConnected(false);
    }
    setIsSyncing(false);
  };

  const handleRestore = async (backup: DriveBackup) => {
    if (!confirm(`${t('cloud.restore_confirm')}\n\n${backup.name}`)) return;
    try {
      const blob = await downloadDriveBackup(backup.id);
      const { importBackupFromZip } = await import('../../utils/localBackup');
      const file = new File([blob], backup.name, { type: 'application/zip' });
      const result = await importBackupFromZip(file);
      if (result.success) {
        showStatus(`${t('cloud.import_success')} — ${result.message}`);
        setTimeout(() => window.location.reload(), 1500);
      } else {
        showStatus(result.message, false);
      }
    } catch (e) {
      showStatus(e instanceof Error ? e.message : t('cloud.google_failed'), false);
    }
  };

  const handleDeleteBackup = async (backup: DriveBackup) => {
    if (!confirm(`${t('backup.delete_confirm', { name: backup.name })}`)) return;
    try {
      await deleteDriveBackup(backup.id);
      showStatus(t('cloud.google_deleted'));
      refreshBackups();
    } catch (e) {
      showStatus(e instanceof Error ? e.message : t('cloud.google_failed'), false);
    }
  };

  const handleExport = async () => {
    const { createAndExportZip } = await import('../../utils/localBackup');
    await createAndExportZip('Full_Export');
  };

  const handleImport = async (file: File) => {
    const { importBackupFromZip, importBackupFromFile } = await import('../../utils/localBackup');
    if (file.name.endsWith('.zip')) {
      const result = await importBackupFromZip(file);
      if (result.success) {
        alert(t('cloud.import_success'));
        window.location.reload();
      } else {
        alert(t('cloud.import_error') + ': ' + result.message);
      }
    } else {
      importBackupFromFile(file)
        .then(() => {
          alert(t('cloud.import_success'));
          window.location.reload();
        })
        .catch(() => alert(t('cloud.import_error')));
    }
  };

  const handleSendEmail = async () => {
    if (!emailAddress) return;
    setIsSendingEmail(true);
    setEmailStatus('');
    const { sendBackupEmail } = await import('../../utils/emailBackup');
    const result = await sendBackupEmail(emailAddress);
    setEmailStatus(result.message);
    setIsSendingEmail(false);
    setTimeout(() => setEmailStatus(''), 8000);
  };

  return (
    <div className="space-y-6" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold text-gray-800 dark:text-gray-200">
          <i className="fas fa-cloud-upload-alt mr-2 text-primary-500"></i> {t('cloud.title')}
        </h2>
      </div>

      {/* ── Google Drive Sync ── */}
      <div className="bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border">
        <h3 className="font-medium text-gray-800 dark:text-gray-200 mb-3">
          <i className="fas fa-google mr-2 text-blue-500"></i> {t('cloud.google_title')}
        </h3>
        <p className="text-sm text-gray-500 mb-4">{t('cloud.google_desc')}</p>

        {!isConnected ? (
          <>
            <label className="block text-xs text-gray-500 mb-1">
              {t('cloud.google_client_id')}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder={t('cloud.google_client_id_placeholder')}
                className="flex-1 px-3 py-2 text-sm border rounded-lg bg-white dark:bg-gray-800"
                dir="ltr"
              />
              <button
                onClick={handleConnect}
                disabled={isConnecting}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:opacity-50 flex items-center gap-2 text-sm whitespace-nowrap"
              >
                {isConnecting ? (
                  <><i className="fas fa-spinner fa-pulse"></i> {t('cloud.google_connecting')}</>
                ) : (
                  <><i className="fas fa-google"></i> {t('cloud.google_connect')}</>
                )}
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              {t('cloud.google_how')}{' '}
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="text-blue-500 underline"
              >
                console.cloud.google.com
              </a>
            </p>
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
              <div className="flex items-center gap-2 text-green-700 dark:text-green-300">
                <i className="fas fa-check-circle"></i>
                <span className="text-sm">{t('cloud.google_connected')}</span>
              </div>
              <button
                onClick={handleDisconnect}
                className="px-3 py-1.5 text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 rounded-lg hover:bg-gray-200 transition"
              >
                {t('cloud.google_disconnect')}
              </button>
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleSyncNow}
                disabled={isSyncing}
                className="flex-1 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:opacity-50 flex items-center justify-center gap-2 text-sm"
              >
                {isSyncing ? (
                  <><i className="fas fa-spinner fa-pulse"></i> {t('cloud.syncing')}</>
                ) : (
                  <><i className="fas fa-cloud-arrow-up"></i> {t('cloud.sync_now')}</>
                )}
              </button>
              <button
                onClick={refreshBackups}
                disabled={isLoadingBackups}
                className="px-4 py-2 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 rounded-lg hover:bg-gray-200 transition disabled:opacity-50"
                title={t('cloud.refresh')}
              >
                <i className={`fas fa-sync-alt ${isLoadingBackups ? 'fa-pulse' : ''}`}></i>
              </button>
            </div>

            {config.lastSync && (
              <p className="text-xs text-gray-500">
                <i className="far fa-clock mr-1"></i> {t('cloud.last_sync')}: {new Date(config.lastSync).toLocaleString()}
              </p>
            )}
          </div>
        )}

        {syncStatus && (
          <p className={`text-xs mt-2 ${syncStatus.includes('fail') || syncStatus.includes('error') || syncStatus.includes('Error') || syncStatus.includes('expired') ? 'text-red-600' : 'text-green-600'}`}>
            {syncStatus}
          </p>
        )}

        {/* Drive backups list */}
        {isConnected && (
          <div className="mt-4 border-t pt-4">
            <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2 flex items-center gap-2">
              <i className="fas fa-folder-open text-gray-400"></i> {t('cloud.google_backups')}
              <span className="text-xs text-gray-400">({driveBackups.length})</span>
            </h4>
            {driveBackups.length === 0 ? (
              <p className="text-xs text-gray-400">{t('cloud.google_no_backups')}</p>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {driveBackups.map((b) => (
                  <div key={b.id} className="py-2 flex items-center gap-2">
                    <i className="fas fa-file-zipper text-gray-400 text-sm"></i>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-gray-800 dark:text-gray-200 truncate">{b.name}</div>
                      <div className="text-xs text-gray-400">{new Date(b.createdTime).toLocaleString()} · {b.size}</div>
                    </div>
                    <button
                      onClick={() => handleRestore(b)}
                      className="px-2 py-1 text-xs bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded-lg hover:bg-green-200 transition"
                    >
                      {t('backup.restore')}
                    </button>
                    <button
                      onClick={() => handleDeleteBackup(b)}
                      className="px-2 py-1 text-xs bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded-lg hover:bg-red-200 transition"
                    >
                      <i className="fas fa-trash-alt"></i>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Email Backup ── */}
      <div className="bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border">
        <h3 className="font-medium text-gray-800 dark:text-gray-200 mb-3">
          <i className="fas fa-envelope mr-2 text-purple-500"></i> {t('cloud.email_title')}
        </h3>
        <p className="text-sm text-gray-500 mb-3">{t('cloud.email_desc')}</p>
        <div className="flex gap-2">
          <input
            type="email"
            value={emailAddress}
            onChange={(e) => setEmailAddress(e.target.value)}
            placeholder={t('cloud.email_placeholder')}
            className="flex-1 px-3 py-2 text-sm border rounded-lg bg-white dark:bg-gray-800"
            dir="ltr"
          />
          <button
            onClick={handleSendEmail}
            disabled={isSendingEmail || !emailAddress}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition disabled:opacity-50 flex items-center gap-2 text-sm"
          >
            {isSendingEmail ? (
              <><i className="fas fa-spinner fa-pulse"></i> {t('cloud.email_sending')}</>
            ) : (
              <><i className="fas fa-paper-plane"></i> {t('cloud.email_send')}</>
            )}
          </button>
        </div>
        {emailStatus && (
          <p className={`text-xs mt-2 ${emailStatus.toLowerCase().includes('success') ? 'text-green-600' : 'text-red-600'}`}>
            {emailStatus}
          </p>
        )}
      </div>

      {/* ── Export / Import ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border">
          <h3 className="font-medium text-gray-800 dark:text-gray-200 mb-3">
            <i className="fas fa-download mr-2 text-blue-500"></i> {t('cloud.export')}
          </h3>
          <p className="text-sm text-gray-500 mb-3">{t('cloud.export_desc')}</p>
          <button
            onClick={handleExport}
            className="w-full py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition flex items-center justify-center gap-2"
          >
            <i className="fas fa-download"></i> {t('cloud.download')} (ZIP)
          </button>
        </div>

        <div className="bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border">
          <h3 className="font-medium text-gray-800 dark:text-gray-200 mb-3">
            <i className="fas fa-upload mr-2 text-green-500"></i> {t('cloud.import')}
          </h3>
          <p className="text-sm text-gray-500 mb-3">{t('cloud.import_desc')}</p>
          <input
            type="file"
            accept=".json,.zip"
            onChange={(e) => e.target.files && handleImport(e.target.files[0])}
            className="w-full text-sm file:mr-2 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200"
          />
          <p className="text-xs text-gray-400 mt-1">Supports .zip and .json files</p>
        </div>
      </div>

      <div className="bg-gray-50 dark:bg-gray-900/50 rounded-xl p-4 border">
        <div className="flex gap-3">
          <i className="fas fa-shield-alt text-primary-500 text-lg mt-0.5"></i>
          <div>
            <h4 className="font-medium text-sm text-gray-800 dark:text-gray-200">{t('cloud.data_safe')}</h4>
            <p className="text-xs text-gray-500 mt-1">{t('cloud.data_safe_desc')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
