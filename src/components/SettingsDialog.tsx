import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OmniSettings } from '../utils/dataManager';
import {
  clearAllData,
  exportAllData,
  getSettings,
  importAllData,
  saveSettings,
  TRACKER_NAMES,
} from '../utils/dataManager';
import {
  getCloudConfig,
  saveCloudConfig,
  startAutoSync,
  stopAutoSync,
  uploadToCloud,
} from '../utils/googleCloudSync';
import { exportToPDF, exportToTXT } from '../utils/pdfExport';
import type { AISettings, ProviderKey } from './ai/aiUtils';
import { loadSettings as loadAISettings, saveSettings as saveAISettings } from './ai/aiUtils';
import { testConnection } from './ai/aiUtils';
import { exportToClinicalPDF } from '../utils/universalExporter';
import {
  exportToClinicalCsv,
  exportToClinicalDocx,
  exportToClinicalMarkdown,
  exportToClinicalText,
  exportToClinicalXlsx,
} from '../utils/clinicalReport';
import { SyncVaultCenter } from './SyncVaultCenter';
import { syncWithLanHost } from '../utils/localSync';

interface SettingsDialogProps {
  onClose: () => void;
  onLanguageChange: () => void;
  onThemeChange?: (theme: string) => void;
  currentTheme?: string;
  onOpenThemeStudio?: () => void;
}

export default function SettingsDialog({
  onClose,
  onLanguageChange,
  onThemeChange = () => {},
  currentTheme = 'dark',
  onOpenThemeStudio,
}: SettingsDialogProps) {
  const { t, i18n } = useTranslation();
  const [settings] = useState<OmniSettings>(getSettings());
  const [backupInterval, setBackupInterval] = useState(
    settings.backupInterval.toString(),
  );
  const [selectedTrackers, setSelectedTrackers] = useState<string[]>(
    settings.selectedTrackersForExport,
  );
  const [dateRange, setDateRange] = useState(() => {
    try {
      return {
        from: localStorage.getItem('omni_report_from') || '',
        to: localStorage.getItem('omni_report_to') || '',
      };
    } catch {
      return { from: '', to: '' };
    }
  });
  const [cloudConfig, setCloudConfig] = useState(getCloudConfig());
  const [syncStatus, setSyncStatus] = useState('');
  const [userName, setUserName] = useState('');
  const [nameSavedMessage, setNameSavedMessage] = useState('');
  const [localTheme, setLocalTheme] = useState(currentTheme);
  const [localLanguage, setLocalLanguage] = useState(settings.language);
  const [aiSettings, setAISettings] = useState<AISettings>(() => loadAISettings());
  const [aiFullAccess, setAiFullAccess] = useState(() => {
    try {
      return localStorage.getItem('omni_ai_full_access') !== 'false';
    } catch {
      return true;
    }
  });
  const [aiShowKey, setAiShowKey] = useState(false);
  const [aiTestStatus, setAiTestStatus] = useState<Record<string, string>>({});

  useEffect(() => {
    const savedName = localStorage.getItem('omni_user_name');
    if (savedName) {
      setUserName(savedName);
    }
  }, []);

  useEffect(() => {
    if (cloudConfig.enabled) {
      startAutoSync();
    }
    return () => stopAutoSync();
  }, []);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (settings.autoSave && settings.backupInterval > 0) {
      interval = setInterval(
        () => {
          const data = exportAllData();
          const backup = JSON.stringify(data);
          localStorage.setItem('omni_auto_backup', backup);
          saveSettings({ ...settings, lastBackup: new Date().toISOString() });
        },
        settings.backupInterval * 60 * 1000,
      );
    }
    return () => clearInterval(interval);
  }, [settings.autoSave, settings.backupInterval]);

  const handleSaveSettings = () => {
    // Save settings to localStorage
    const newSettings = {
      ...settings,
      language: localLanguage,
      theme: localTheme,
      backupInterval: parseInt(backupInterval) || 0,
      selectedTrackersForExport: selectedTrackers,
    };
    saveSettings(newSettings);
    try {
      localStorage.setItem('omni_report_from', dateRange.from);
      localStorage.setItem('omni_report_to', dateRange.to);
    } catch {}
    saveAISettings(aiSettings);
    try {
      localStorage.setItem('omni_ai_full_access', aiFullAccess ? 'true' : 'false');
    } catch {}
    
    // Apply theme
    onThemeChange(localTheme);
    
    // Apply language if changed
    if (localLanguage !== i18n.language) {
      i18n.changeLanguage(localLanguage);
      document.documentElement.lang = localLanguage;
      if (localLanguage === 'fa' || localLanguage === 'ar') {
        document.documentElement.dir = 'rtl';
      } else {
        document.documentElement.dir = 'ltr';
      }
      onLanguageChange();
    }
    
    onClose();
  };

  const handleExportJSON = () => {
    const data = exportAllData(selectedTrackers);
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni_data_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportOpts = {
    selectedTrackers,
    dateRange: dateRange.from || dateRange.to ? dateRange : undefined,
    userName: userName || undefined,
    isRTL: i18n.language === 'fa' || i18n.language === 'ar',
    t,
  };

  const handleExportPDF = () => {
    exportToClinicalPDF(exportAllData(), exportOpts);
  };

  const handleExportMD = () => {
    exportToClinicalMarkdown(exportAllData(), exportOpts);
  };

  const handleExportExcel = () => {
    exportToClinicalCsv(exportAllData(), exportOpts);
  };

  const handleExportGoogleDocs = () => {
    void exportToClinicalDocx(exportAllData(), exportOpts);
  };

  const handleExportGoogleSheets = () => {
    void exportToClinicalXlsx(exportAllData(), exportOpts);
  };

  const handleExportTXT = () => {
    exportToClinicalText(exportAllData(), exportOpts);
  };

  const handleImport = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        importAllData(data);
        alert(t('settings.import_success'));
        window.location.reload();
      } catch (error) {
        alert(t('settings.import_error'));
      }
    };
    reader.readAsText(file);
  };

  const handleClearAll = () => {
    if (confirm(t('settings.clear_confirm'))) {
      clearAllData();
      alert(t('settings.clear_success'));
      window.location.reload();
    }
  };

  const handleCloudSync = async () => {
    setSyncStatus(t('settings.syncing'));
    const result = await uploadToCloud();
    setSyncStatus(result.message);
    setTimeout(() => setSyncStatus(''), 3000);
  };

  // Local network sync (client, connects to a Desktop or Mobile host)
  const [localHostIp, setLocalHostIp] = useState(() => localStorage.getItem('omni_last_sync_host') || '');
  const [localSyncing, setLocalSyncing] = useState(false);
  const [localSyncMessage, setLocalSyncMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const handleLocalSync = async () => {
    if (!localHostIp.trim()) return;
    setLocalSyncing(true);
    setLocalSyncMessage({ ok: true, text: t('sync.syncing') });
    try {
      const summary = await syncWithLanHost(localHostIp);
      localStorage.setItem('omni_last_sync_host', localHostIp.trim());
      setLocalSyncMessage({
        ok: true,
        text: t('sync.sync_stats', { added: summary.added, updated: summary.updated }),
      });
    } catch (e) {
      setLocalSyncMessage({ ok: false, text: e instanceof Error ? e.message : t('sync.error_host_error') });
    } finally {
      setLocalSyncing(false);
    }
  };

  const handleSaveUserName = () => {
    if (userName.trim()) {
      localStorage.setItem('omni_user_name', userName.trim());
      setNameSavedMessage(t('settings.user_name_saved'));
      setTimeout(() => setNameSavedMessage(''), 3000);
    }
  };

  const toggleTracker = (trackerId: string) => {
    if (selectedTrackers.includes(trackerId)) {
      setSelectedTrackers(selectedTrackers.filter((t) => t !== trackerId));
    } else {
      setSelectedTrackers([...selectedTrackers, trackerId]);
    }
  };

  const selectAllTrackers = () => {
    setSelectedTrackers(Object.keys(TRACKER_NAMES));
  };

  const deselectAllTrackers = () => {
    setSelectedTrackers([]);
  };

  return (
    <div
      className='fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto'
      onClick={onClose}
    >
      <div
        className='bg-white dark:bg-gray-900 rounded-2xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto'
        onClick={(e) => e.stopPropagation()}
      >
        <div className='flex justify-between items-center mb-6'>
          <h2 className='text-xl font-semibold text-gray-800 dark:text-gray-200'>
            <i className='fas fa-cog mr-2 text-primary-500'></i>
            {t('settings.title')}
          </h2>
          <button
            onClick={onClose}
            className='text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
          >
            <i className='fas fa-times'></i>
          </button>
        </div>

        {/* User Name Section */}
        <div className='mb-6 border-b border-gray-200 dark:border-gray-800 pb-4'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            <i className='fas fa-user mr-2 text-primary-500'></i>
            {t('settings.user_name')}
          </label>
          <div className='flex gap-3'>
            <input
              type='text'
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder={t('settings.user_name_placeholder')}
              className='flex-1 px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500'
            />
            <button
              onClick={handleSaveUserName}
              className='px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition'
            >
              <i className='fas fa-save mr-1'></i> {t('common.save')}
            </button>
          </div>
          {nameSavedMessage && (
            <p className='text-xs text-green-600 dark:text-green-400 mt-1'>
              <i className='fas fa-check-circle mr-1'></i> {nameSavedMessage}
            </p>
          )}
          <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
            <i className='fas fa-info-circle mr-1'></i> {t('settings.user_name_note')}
          </p>
        </div>

        {/* Language */}
        <div className='mb-6'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            <i className='fas fa-globe mr-2 text-primary-500'></i>
            {t('settings.language')}
          </label>
          <select
            value={localLanguage}
            onChange={(e) => setLocalLanguage(e.target.value)}
            className='w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500'
          >
            <option value='en'>{t('languages.en', { defaultValue: 'English' })}</option>
            <option value='fa'>{t('languages.fa', { defaultValue: 'فارسی' })}</option>
            <option value='de'>{t('languages.de', { defaultValue: 'Deutsch' })}</option>
            <option value='tr'>{t('languages.tr', { defaultValue: 'Türkçe' })}</option>
            <option value='ar'>{t('languages.ar', { defaultValue: 'العربية' })}</option>
            <option value='zh'>{t('languages.zh', { defaultValue: '中文' })}</option>
            <option value='ko'>{t('languages.ko', { defaultValue: '한국어' })}</option>
            <option value='ja'>{t('languages.ja', { defaultValue: '日本語' })}</option>
          </select>
        </div>

        {/* Theme Studio */}
        <div className='mb-6'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            <i className='fas fa-palette mr-2 text-primary-500'></i>
            {t('settings.theme')}
          </label>
          <button
            type='button'
            onClick={() => {
              onClose();
              if (onOpenThemeStudio) onOpenThemeStudio();
            }}
            className='w-full py-2.5 px-4 rounded-xl border border-[var(--border-medium)] bg-[var(--surface-hover)] text-sm font-semibold flex items-center justify-between hover:border-[var(--accent)] transition-all'
          >
            <span className='flex items-center gap-2'>
              <span className='w-3 h-3 rounded-full bg-[var(--accent)]'></span>
              Theme Studio (34 Themes by mh3nj)
            </span>
            <span className='text-xs text-[var(--accent)] font-medium flex items-center gap-1'>
              Open Studio <i className='fas fa-chevron-right text-[10px]'></i>
            </span>
          </button>
        </div>

        {/* Cross-Device Sync, Vault Lock, Snapshots & Unit Preferences */}
        <div className='mb-6 border-t border-gray-200 dark:border-gray-800 pt-4'>
          <SyncVaultCenter />
        </div>

        {/* Local Network Sync (client-only — connects to Flutter/desktop host on LAN) */}
        <div className='mb-6 border-t border-gray-200 dark:border-gray-800 pt-4'>
          <h3 className='font-medium text-gray-800 dark:text-gray-200 mb-3'>
            <i className='fas fa-wifi mr-2 text-primary-500'></i>
            {t('sync.title')}
          </h3>
          <p className='text-xs text-gray-500 dark:text-gray-400 mb-3'>
            {t('sync.local_sync')}
          </p>
          <p className='text-xs text-gray-500 dark:text-gray-400 mb-1'>{t('sync.enter_ip')}</p>
          <div className='flex gap-2 mb-3'>
            <input
              type='text'
              value={localHostIp}
              onChange={(e) => setLocalHostIp(e.target.value)}
              placeholder={t('settings.local_ip_placeholder')}
              className='flex-1 px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500'
            />
            <button
              onClick={handleLocalSync}
              disabled={localSyncing || !localHostIp.trim()}
              className='px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50 transition flex items-center gap-2 text-sm font-semibold'
            >
              {localSyncing ? (
                <><i className='fas fa-spinner fa-spin mr-1'></i> {t('sync.syncing')}</>
              ) : (
                <><i className='fas fa-sync mr-1'></i> {t('sync.sync_now')}</>
              )}
            </button>
          </div>
          {localSyncMessage && (
            <p className={`text-xs ${localSyncMessage.ok ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
              {localSyncMessage.text}
            </p>
          )}
        </div>

        {/* AI Settings */}
        <div className='mb-6 border-t border-gray-200 dark:border-gray-800 pt-4'>
          <h3 className='font-medium text-gray-800 dark:text-gray-200 mb-3'>
            <i className='fas fa-robot mr-2' style={{ color: 'var(--accent)' }}></i>
            {t('ai.settings.title')}
          </h3>

          <div className='mb-3'>
            <p className='text-xs mb-2' style={{ color: 'var(--text-tertiary)' }}>
              {t('ai.api_only_note')}
            </p>
            <label className='block text-xs text-gray-500 dark:text-gray-400 mb-1'>
              {t('ai.settings.default_provider')}
            </label>
            <select
              value={aiSettings.defaultProvider}
              onChange={(e) => setAISettings({ ...aiSettings, defaultProvider: e.target.value as ProviderKey })}
              className='w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            >
              {(['openai','anthropic','google','deepseek','grok','openrouter','groq','mistral','together','perplexity','lmstudio','ollama','atomicchat','vllm','llamacpp','custom'] as ProviderKey[]).map(p => (
                <option key={p} value={p}>{t(`ai.providers.${p}`)}</option>
              ))}
            </select>
          </div>

          {(['openai','anthropic','google','deepseek','grok','openrouter','groq','mistral','together','perplexity','lmstudio','ollama','atomicchat','vllm','llamacpp','custom'] as ProviderKey[]).map(pid => {
            const ps = aiSettings.providers[pid];
            const needsKey = !['lmstudio','ollama','atomicchat','vllm','llamacpp'].includes(pid);
            const needsUrl = ['lmstudio','ollama','atomicchat','vllm','llamacpp','custom'].includes(pid);
            return (
              <div key={pid} className='border-t border-gray-200 dark:border-gray-700 pt-3 mt-3'>
                <div className='flex items-center gap-2 mb-2'>
                  <span className='text-sm font-semibold text-gray-800 dark:text-gray-200'>
                    {t(`ai.providers.${pid}`)}
                  </span>
                  {pid === aiSettings.defaultProvider && (
                    <span className='text-[10px] px-1.5 py-0.5 rounded-full font-medium' style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                      {t('ai.settings.default_provider')}
                    </span>
                  )}
                </div>
                {needsUrl && (
                  <div className='mb-2'>
                    <label className='block text-xs text-gray-500 dark:text-gray-400 mb-0.5'>
                      {t('ai.settings.base_url')}
                    </label>
                    <input
                      type='text'
                      value={ps.baseUrl || ''}
                      onChange={(e) => setAISettings({
                        ...aiSettings,
                        providers: { ...aiSettings.providers, [pid]: { ...ps, baseUrl: e.target.value } }
                      })}
                      placeholder={t('ai.settings.base_url_placeholder', { provider: t(`ai.providers.${pid}`) })}
                      className='w-full px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                    />
                  </div>
                )}
                <div className='mb-2'>
                  <label className='block text-xs text-gray-500 dark:text-gray-400 mb-0.5'>
                    {t('ai.settings.model')}
                  </label>
                  <input
                    type='text'
                    value={ps.model || ''}
                    onChange={(e) => setAISettings({
                      ...aiSettings,
                      providers: { ...aiSettings.providers, [pid]: { ...ps, model: e.target.value } }
                    })}
                    placeholder={t('ai.settings.model_placeholder')}
                    className='w-full px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                  />
                </div>
                {needsKey && (
                  <div className='mb-2'>
                    <label className='block text-xs text-gray-500 dark:text-gray-400 mb-0.5'>
                      {t('ai.settings.api_key')}
                    </label>
                    <div className='flex gap-2'>
                      <input
                        type={aiShowKey ? 'text' : 'password'}
                        value={ps.apiKey}
                        onChange={(e) => setAISettings({
                          ...aiSettings,
                          providers: { ...aiSettings.providers, [pid]: { ...ps, apiKey: e.target.value } }
                        })}
                        placeholder={t('ai.settings.api_key_placeholder')}
                        className='flex-1 px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                      />
                      <button
                        onClick={() => setAiShowKey(!aiShowKey)}
                        className='px-2.5 py-1.5 rounded-lg transition text-xs'
                        style={{ background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}
                      >
                        <i className={`fas ${aiShowKey ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                      </button>
                    </div>
                  </div>
                )}
                <button
                  onClick={async () => {
                    setAiTestStatus(prev => ({ ...prev, [pid]: 'testing' }));
                    try {
                      const result = await testConnection(pid, aiSettings);
                      setAiTestStatus(prev => ({ ...prev, [pid]: result.success ? 'ok' : result.error || 'failed' }));
                    } catch (err) {
                      setAiTestStatus(prev => ({ ...prev, [pid]: err instanceof Error ? err.message : 'failed' }));
                    }
                    setTimeout(() => setAiTestStatus(prev => { const n = { ...prev }; delete n[pid]; return n; }), 5000);
                  }}
                  disabled={!needsUrl && needsKey && !ps.apiKey}
                  className='px-3 py-1 text-xs rounded-lg transition disabled:opacity-40'
                  style={{ background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}
                >
                  {aiTestStatus[pid] === 'testing' ? (
                    <><i className='fas fa-spinner fa-spin mr-1'></i>{t('ai.testing')}</>
                  ) : aiTestStatus[pid] === 'ok' ? (
                    <><i className='fas fa-check mr-1' style={{ color: 'var(--status-good-solid)' }}></i>{t('ai.connected')}</>
                  ) : aiTestStatus[pid] ? (
                    <><i className='fas fa-times mr-1' style={{ color: 'var(--status-bad-solid)' }}></i>{aiTestStatus[pid]}</>
                  ) : (
                    <><i className='fas fa-plug mr-1'></i>{t('ai.test_connection')}</>
                  )}
                </button>
              </div>
            );
          })}

          <div className='border-t border-gray-200 dark:border-gray-700 pt-3 mt-3'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
              {t('ai.settings.max_tokens')}
            </label>
            <input
              type='number'
              min='1'
              max='4096'
              value={aiSettings.maxTokens}
              onChange={(e) => setAISettings({ ...aiSettings, maxTokens: parseInt(e.target.value) || 1000 })}
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
          </div>

          <div className='mt-3'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
              {t('ai.settings.temperature')}: {aiSettings.temperature}
            </label>
            <input
              type='range'
              min='0'
              max='1'
              step='0.1'
              value={aiSettings.temperature}
              onChange={(e) => setAISettings({ ...aiSettings, temperature: parseFloat(e.target.value) })}
              className='w-full'
            />
          </div>
        </div>

        {/* AI Tools */}
        <div className='mb-6'>
          <label className='flex items-start gap-3 p-3 rounded-xl border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/40 cursor-pointer'>
            <input
              type='checkbox'
              checked={aiSettings.enableTools !== false}
              onChange={(e) => setAISettings({ ...aiSettings, enableTools: e.target.checked })}
              className='mt-0.5 w-4 h-4 rounded text-primary-500 focus:ring-2 focus:ring-primary-500 cursor-pointer'
            />
            <div>
              <span className='block text-sm font-medium text-gray-800 dark:text-gray-200'>
                {t('ai.settings.tools')}
              </span>
              <span className='block text-xs text-gray-500 dark:text-gray-400 mt-0.5'>
                {t('ai.settings.tools_desc')}
              </span>
            </div>
          </label>
          <label className='flex items-start gap-3 p-3 mt-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/40 cursor-pointer'>
            <input
              type='checkbox'
              checked={aiFullAccess}
              onChange={(e) => setAiFullAccess(e.target.checked)}
              className='mt-0.5 w-4 h-4 rounded text-primary-500 focus:ring-2 focus:ring-primary-500 cursor-pointer'
            />
            <div>
              <span className='block text-sm font-medium text-gray-800 dark:text-gray-200'>
                {t('ai.settings.full_access')}
              </span>
              <span className='block text-xs text-gray-500 dark:text-gray-400 mt-0.5'>
                {t('ai.settings.full_access_desc')}
              </span>
            </div>
          </label>
        </div>

        {/* Auto Backup */}
        <div className='mb-6'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            <i className='fas fa-clock mr-2 text-primary-500'></i>
            {t('settings.auto_backup_interval')}
          </label>
          <div className='flex gap-3'>
            <input
              type='number'
              value={backupInterval}
              onChange={(e) => setBackupInterval(e.target.value)}
              min='0'
              step='5'
              className='flex-1 px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500'
              placeholder={t('settings.minutes_placeholder')}
            />
            <span className='text-sm text-gray-500 dark:text-gray-400'>{t('settings.minutes')}</span>
          </div>
          <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
            <i className='fas fa-info-circle mr-1'></i> {t('settings.auto_backup_note')}
          </p>
        </div>

        {/* Google Cloud Sync */}
        <div className='mb-6 border-t border-gray-200 dark:border-gray-800 pt-4'>
          <h3 className='font-medium text-gray-800 dark:text-gray-200 mb-3'>
            <i className='fas fa-cloud-upload-alt mr-2 text-primary-500'></i>
            ☁️ {t('settings.cloud_sync')}
          </h3>

          <label className='flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-lg cursor-pointer mb-3'>
            <span className='text-gray-700 dark:text-gray-300'>{t('settings.enable_cloud_sync')}</span>
            <input
              type='checkbox'
              checked={cloudConfig.enabled}
              onChange={(e) => {
                const newConfig = { ...cloudConfig, enabled: e.target.checked };
                setCloudConfig(newConfig);
                saveCloudConfig(newConfig);
                if (e.target.checked) {
                  startAutoSync();
                } else {
                  stopAutoSync();
                }
              }}
              className='w-5 h-5 rounded'
            />
          </label>

          <div className='mb-3'>
            <label className='block text-xs text-gray-500 dark:text-gray-400 mb-1'>
              {t('settings.sync_interval')}
            </label>
            <div className='flex gap-3'>
              <input
                type='number'
                value={cloudConfig.syncInterval}
                onChange={(e) => {
                  const newConfig = {
                    ...cloudConfig,
                    syncInterval: parseInt(e.target.value) || 60,
                  };
                  setCloudConfig(newConfig);
                  saveCloudConfig(newConfig);
                  if (cloudConfig.enabled) {
                    stopAutoSync();
                    startAutoSync();
                  }
                }}
                min='15'
                step='15'
                className='flex-1 px-3 py-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500'
              />
              <span className='text-sm text-gray-500 dark:text-gray-400'>{t('settings.minutes')}</span>
            </div>
          </div>

          <div className='flex gap-3'>
            <button
              onClick={handleCloudSync}
              className='flex-1 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition flex items-center justify-center gap-2'
            >
              <i className='fas fa-cloud-upload-alt'></i> {t('settings.sync_now')}
            </button>
          </div>

          {cloudConfig.lastSync && (
            <p className='text-xs text-gray-500 dark:text-gray-400 mt-2'>
              <i className='far fa-clock mr-1'></i> {t('settings.last_sync')}: {new Date(cloudConfig.lastSync).toLocaleString()}
            </p>
          )}
          {syncStatus && (
            <p
              className={`text-xs mt-2 ${syncStatus.includes('success') ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
            >
              {syncStatus}
            </p>
          )}
        </div>

        {/* Export Settings */}
        <div className='mb-6 border-t border-gray-200 dark:border-gray-800 pt-4'>
          <h3 className='font-medium text-gray-800 dark:text-gray-200 mb-3'>
            <i className='fas fa-download mr-2 text-primary-500'></i>
            {t('settings.export_settings')}
          </h3>

          <div className='grid grid-cols-2 gap-3 mb-4'>
            <div>
              <label className='block text-xs text-gray-500 dark:text-gray-400 mb-1'>
                {t('settings.from_date')}
              </label>
              <input
                type='date'
                value={dateRange.from}
                onChange={(e) => {
                  const next = { ...dateRange, from: e.target.value };
                  setDateRange(next);
                  try {
                    localStorage.setItem('omni_report_from', next.from);
                    localStorage.setItem('omni_report_to', next.to);
                  } catch {}
                }}
                className='w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500'
              />
            </div>
            <div>
              <label className='block text-xs text-gray-500 dark:text-gray-400 mb-1'>
                {t('settings.to_date')}
              </label>
              <input
                type='date'
                value={dateRange.to}
                onChange={(e) => {
                  const next = { ...dateRange, to: e.target.value };
                  setDateRange(next);
                  try {
                    localStorage.setItem('omni_report_from', next.from);
                    localStorage.setItem('omni_report_to', next.to);
                  } catch {}
                }}
                className='w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500'
              />
            </div>
          </div>

          <div className='mb-3 flex justify-between'>
            <span className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              {t('settings.select_trackers')}
            </span>
            <div className='flex gap-2'>
              <button
                onClick={selectAllTrackers}
                className='text-xs text-blue-600 dark:text-blue-400 hover:underline'
              >
                {t('settings.select_all')}
              </button>
              <button
                onClick={deselectAllTrackers}
                className='text-xs text-red-600 dark:text-red-400 hover:underline'
              >
                {t('settings.deselect_all')}
              </button>
            </div>
          </div>
          <div className='grid grid-cols-2 gap-2 max-h-48 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-lg p-3 mb-4 bg-gray-50 dark:bg-gray-800/30'>
            {Object.entries(TRACKER_NAMES).map(([id, nameKey]) => (
              <label key={id} className='flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300'>
                <input
                  type='checkbox'
                  checked={selectedTrackers.includes(id)}
                  onChange={() => toggleTracker(id)}
                  className='w-4 h-4 rounded'
                />
                <span>{t(nameKey)}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Export Buttons */}
        <div className='mb-6'>
          <h3 className='font-medium text-gray-800 dark:text-gray-200 mb-3'>
            <i className='fas fa-file-export mr-2 text-primary-500'></i>
            {t('export_formats.title')}
          </h3>
          <div className='grid grid-cols-2 sm:grid-cols-3 gap-2.5'>
            <button
              onClick={handleExportPDF}
              type='button'
              className='px-3.5 py-2.5 bg-red-600/90 text-white rounded-xl hover:bg-red-700 transition flex items-center justify-center gap-2 text-xs font-semibold shadow-sm'
            >
              <i className='fas fa-file-pdf text-sm'></i> {t('export_formats.pdf')}
            </button>
            <button
              onClick={handleExportGoogleDocs}
              type='button'
              className='px-3.5 py-2.5 bg-blue-700/90 text-white rounded-xl hover:bg-blue-800 transition flex items-center justify-center gap-2 text-xs font-semibold shadow-sm'
            >
              <i className='fas fa-file-word text-sm'></i> {t('export_formats.docx')}
            </button>
            <button
              onClick={handleExportGoogleSheets}
              type='button'
              className='px-3.5 py-2.5 bg-emerald-600/90 text-white rounded-xl hover:bg-emerald-700 transition flex items-center justify-center gap-2 text-xs font-semibold shadow-sm'
            >
              <i className='fas fa-table text-sm'></i> {t('export_formats.xlsx')}
            </button>
            <button
              onClick={handleExportMD}
              type='button'
              className='px-3.5 py-2.5 bg-purple-600/90 text-white rounded-xl hover:bg-purple-700 transition flex items-center justify-center gap-2 text-xs font-semibold shadow-sm'
            >
              <i className='fab fa-markdown text-sm'></i> {t('export_formats.md')}
            </button>
            <button
              onClick={handleExportTXT}
              type='button'
              className='px-3.5 py-2.5 bg-gray-600 text-white rounded-xl hover:bg-gray-700 transition flex items-center justify-center gap-2 text-xs font-semibold shadow-sm'
            >
              <i className='fas fa-file-alt text-sm'></i> {t('export_formats.txt')}
            </button>
            <button
              onClick={handleExportExcel}
              type='button'
              className='px-3.5 py-2.5 bg-teal-600/90 text-white rounded-xl hover:bg-teal-700 transition flex items-center justify-center gap-2 text-xs font-semibold shadow-sm'
            >
              <i className='fas fa-file-csv text-sm'></i> {t('export_formats.csv')}
            </button>
            <button
              onClick={handleExportJSON}
              type='button'
              className='px-3.5 py-2.5 bg-amber-600/90 text-white rounded-xl hover:bg-amber-700 transition flex items-center justify-center gap-2 text-xs font-semibold shadow-sm'
            >
              <i className='fas fa-vault text-sm'></i> {t('export_formats.json')}
            </button>
          </div>
        </div>

        {/* Import */}
        <div className='mb-6'>
          <h3 className='font-medium text-gray-800 dark:text-gray-200 mb-3'>
            <i className='fas fa-file-import mr-2 text-primary-500'></i>
            {t('settings.import_data')}
          </h3>
          <input
            type='file'
            accept='.json'
            onChange={(e) => e.target.files && handleImport(e.target.files[0])}
            className='w-full text-sm text-gray-500 dark:text-gray-400 file:mr-2 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200 dark:file:bg-gray-800 dark:file:text-gray-300'
          />
          <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
            <i className='fas fa-exclamation-triangle text-yellow-500 mr-1'></i>
            {t('settings.import_note')}
          </p>
        </div>

        {/* Danger Zone */}
        <div className='mb-6 border-t border-red-200 dark:border-red-800 pt-4'>
          <h3 className='font-medium text-red-600 dark:text-red-400 mb-3'>
            <i className='fas fa-exclamation-triangle mr-2'></i>
            {t('settings.danger_zone')}
          </h3>
          <button
            onClick={handleClearAll}
            className='px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition flex items-center gap-2'
          >
            <i className='fas fa-trash-alt'></i> {t('settings.clear_all_data')}
          </button>
          <p className='text-xs text-red-500 dark:text-red-400 mt-1'>
            <i className='fas fa-skull-crosswalk mr-1'></i>
            {t('settings.clear_note')}
          </p>
        </div>

        {settings.lastBackup && (
          <div className='text-xs text-gray-500 dark:text-gray-400 mb-4 p-2 bg-gray-50 dark:bg-gray-800 rounded-lg'>
            <i className='fas fa-database mr-1'></i>
            {t('settings.last_auto_backup')}: {new Date(settings.lastBackup).toLocaleString()}
          </div>
        )}

        <div className='flex gap-3 mt-4'>
          <button
            onClick={handleSaveSettings}
            className='flex-1 px-4 py-2 bg-gray-800 dark:bg-gray-700 text-white rounded-lg hover:bg-gray-700 dark:hover:bg-gray-600 transition'
          >
            <i className='fas fa-save mr-2'></i> {t('settings.save_settings')}
          </button>
          <button
            onClick={onClose}
            className='flex-1 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition text-gray-700 dark:text-gray-300'
          >
            <i className='fas fa-times mr-2'></i> {t('common.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}