import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ThemeDefinition,
  MH3NJ_THEMES,
} from '../theme/mh3njThemes';
import {
  getAllThemes,
  getActiveTheme,
  applyThemeToDOM,
  saveCustomTheme,
  deleteCustomTheme,
} from '../theme/themeEngine';
import {
  saveDesktopSettings,
  getDesktopSettings,
  DesktopSettings,
  isTauriEnvironment,
} from '../utils/desktopStorage';

interface ThemeStudioProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ThemeStudio: React.FC<ThemeStudioProps> = ({ isOpen, onClose }) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';

  const [themes, setThemes] = useState<ThemeDefinition[]>([]);
  const [activeTheme, setActiveTheme] = useState<ThemeDefinition>(getActiveTheme());
  const [editingTheme, setEditingTheme] = useState<ThemeDefinition>(getActiveTheme());
  const [filterType, setFilterType] = useState<'all' | 'dark' | 'light'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [desktopSettings, setDesktopSettings] = useState<DesktopSettings>(getDesktopSettings());
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const all = getAllThemes();
      setThemes(all);
      const current = getActiveTheme();
      setActiveTheme(current);
      setEditingTheme(current);
      setDesktopSettings(getDesktopSettings());
    }
  }, [isOpen]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  if (!isOpen) return null;

  const handleSelectPreset = (thm: ThemeDefinition) => {
    setEditingTheme(thm);
    applyThemeToDOM(thm);
    setActiveTheme(thm);
    showToast(thm.name);
  };

  const handleSaveAndApply = () => {
    const customId = editingTheme.custom ? editingTheme.id : `custom-${Date.now()}`;
    const name = editingTheme.name.startsWith('Custom') ? editingTheme.name : `Custom ${editingTheme.name}`;
    const toSave: ThemeDefinition = {
      ...editingTheme,
      id: customId,
      name,
      custom: true,
    };
    saveCustomTheme(toSave);
    applyThemeToDOM(toSave);
    setActiveTheme(toSave);
    setThemes(getAllThemes());
    showToast(`${t('theme_studio.save_custom')}: ${name}`);
  };

  const handleDeleteTheme = (id: string) => {
    deleteCustomTheme(id);
    const updated = getAllThemes();
    setThemes(updated);
    if (activeTheme.id === id) {
      const fallback = MH3NJ_THEMES[0];
      applyThemeToDOM(fallback);
      setActiveTheme(fallback);
      setEditingTheme(fallback);
    }
    showToast(t('common.delete'));
  };

  const handleExportJson = () => {
    const vsCodeThemeFormat = {
      $schema: 'vscode://schemas/color-theme',
      name: editingTheme.name,
      type: editingTheme.type,
      colors: {
        'editor.background': editingTheme.bgPrimary,
        'activityBar.background': editingTheme.surface,
        'sideBar.background': editingTheme.surface,
        'list.hoverBackground': editingTheme.surfaceHover,
        'activityBarBadge.background': editingTheme.accent,
        'button.background': editingTheme.accent,
        'button.foreground': '#ffffff',
        foreground: editingTheme.textPrimary,
        descriptionForeground: editingTheme.textMuted,
        'panel.border': editingTheme.border,
        'activityBar.border': editingTheme.border,
      },
    };

    const blob = new Blob([JSON.stringify(vsCodeThemeFormat, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${editingTheme.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`${t('theme_studio.export_vscode')}: ${editingTheme.name}`);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const raw = JSON.parse(event.target?.result as string);
        const c = raw.colors || {};
        const isDark = raw.type === 'dark' || (raw.name && raw.name.toLowerCase().includes('dark'));
        const imported: ThemeDefinition = {
          id: `imported-${Date.now()}`,
          name: raw.name || 'Imported Theme',
          type: isDark ? 'dark' : 'light',
          bgPrimary: (c['editor.background'] || raw.bgPrimary || (isDark ? '#1a1b26' : '#fcfcfd')).slice(0, 7),
          surface: (c['activityBar.background'] || c['sideBar.background'] || raw.surface || (isDark ? '#24283b' : '#f0f0f2')).slice(0, 7),
          surfaceHover: (c['list.hoverBackground'] || raw.surfaceHover || (isDark ? '#2e334a' : '#e8e8ea')).slice(0, 7),
          accent: (c['activityBarBadge.background'] || c['button.background'] || raw.accent || '#33b78d').slice(0, 7),
          textPrimary: (c['foreground'] || raw.textPrimary || (isDark ? '#c0caf5' : '#131315')).slice(0, 7),
          textMuted: (c['descriptionForeground'] || raw.textMuted || (isDark ? '#7a88cf' : '#68686f')).slice(0, 7),
          border: (c['panel.border'] || c['activityBar.border'] || raw.border || (isDark ? '#2c2e40' : '#d8d8db')).slice(0, 7),
          custom: true,
        };
        saveCustomTheme(imported);
        applyThemeToDOM(imported);
        setActiveTheme(imported);
        setEditingTheme(imported);
        setThemes(getAllThemes());
        showToast(`${t('theme_studio.import_json')}: ${imported.name}`);
      } catch (err) {
        showToast(t('theme_studio.invalid_json'));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCloseToTrayToggle = (checked: boolean) => {
    const updated = { ...desktopSettings, closeToTray: checked };
    setDesktopSettings(updated);
    saveDesktopSettings(updated);
  };

  const handleStartupModeChange = (mode: 'disabled' | 'startup' | 'tray') => {
    const updated = { ...desktopSettings, startupMode: mode };
    setDesktopSettings(updated);
    saveDesktopSettings(updated);
    showToast(
      mode === 'disabled'
        ? t('theme_studio.startup_off')
        : mode === 'startup'
        ? t('theme_studio.startup_run')
        : t('theme_studio.startup_tray')
    );
  };

  const filteredThemes = themes.filter((thm) => {
    if (filterType !== 'all' && thm.type !== filterType) return false;
    if (searchQuery.trim() && !thm.name.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm animate-fade-in" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl bg-[var(--surface)] text-[var(--text-primary)] border border-[var(--border-medium)] shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-light)] bg-[var(--bg-primary)]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white bg-[var(--accent)] shadow-md">
              <i className="fa-solid fa-palette text-sm"></i>
            </div>
            <div>
              <h2 className="text-lg font-bold">{t('theme_studio.title')}</h2>
              <p className="text-xs text-[var(--text-muted)]">
                {t('theme_studio.subtitle')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <i className="fa-solid fa-xmark text-base"></i>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          
          {/* Desktop Platform & Storage Indicator */}
          <div className="p-4 rounded-xl border border-[var(--border-light)] bg-[var(--bg-primary)] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-[var(--accent)]/15 text-[var(--accent)] flex items-center justify-center">
                <i className={`fa-solid ${isTauriEnvironment() ? 'fa-desktop' : 'fa-hard-drive'}`}></i>
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                  {isTauriEnvironment() ? t('theme_studio.native_tauri') : t('theme_studio.desktop_arch')}
                </span>
                <p className="text-xs text-[var(--text-muted)]">
                  {t('theme_studio.storage_desc')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse"></span>
                {t('theme_studio.real_offline')}
              </span>
            </div>
          </div>

          {/* Desktop App Behavior (Close to Tray & Mutually Exclusive Startup) */}
          <div className="p-5 rounded-xl border border-[var(--border-light)] bg-[var(--surface)] space-y-4">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-sliders text-[var(--accent)]"></i>
              <h3 className="font-bold text-sm uppercase tracking-wide">{t('theme_studio.desktop_settings')}</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
              {/* Close to tray option */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-[var(--border-light)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={desktopSettings.closeToTray}
                  onChange={(e) => handleCloseToTrayToggle(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-[var(--accent)] focus:ring-[var(--accent)] cursor-pointer"
                />
                <div>
                  <span className="text-sm font-semibold">{t('theme_studio.close_to_tray')}</span>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {t('theme_studio.close_to_tray_desc')}
                  </p>
                </div>
              </label>

              {/* Startup Options (Mutually Exclusive) */}
              <div className="p-3.5 rounded-xl border border-[var(--border-light)] space-y-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {t('theme_studio.startup_mode')}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleStartupModeChange('disabled')}
                    className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-all ${
                      desktopSettings.startupMode === 'disabled'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                        : 'border-[var(--border-light)] hover:bg-[var(--surface-hover)] text-[var(--text-muted)]'
                    }`}
                  >
                    {t('theme_studio.startup_off')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartupModeChange('startup')}
                    className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-all ${
                      desktopSettings.startupMode === 'startup'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                        : 'border-[var(--border-light)] hover:bg-[var(--surface-hover)] text-[var(--text-muted)]'
                    }`}
                  >
                    {t('theme_studio.startup_run')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartupModeChange('tray')}
                    className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-all ${
                      desktopSettings.startupMode === 'tray'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                        : 'border-[var(--border-light)] hover:bg-[var(--surface-hover)] text-[var(--text-muted)]'
                    }`}
                  >
                    {t('theme_studio.startup_tray')}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Theme Studio Main Section */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Left: Palette Editor & Live Preview (5 cols) */}
            <div className="lg:col-span-5 space-y-5">
              <div className="p-4 rounded-xl border border-[var(--border-light)] bg-[var(--bg-primary)] space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm">{t('theme_studio.active_palette')}: {editingTheme.name}</h4>
                  <span className="text-xs uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-[var(--surface)] text-[var(--accent)] border border-[var(--border-light)]">
                    {editingTheme.type === 'dark' ? t('theme_studio.dark') : t('theme_studio.light')}
                  </span>
                </div>

                {/* Swatch color pickers */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-[var(--text-muted)] font-medium mb-1 block">{t('theme_studio.background')}</label>
                    <div className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border-light)] bg-[var(--surface)]">
                      <input
                        type="color"
                        value={editingTheme.bgPrimary}
                        onChange={(e) => setEditingTheme({ ...editingTheme, bgPrimary: e.target.value })}
                        className="w-7 h-7 rounded border-none cursor-pointer bg-transparent"
                      />
                      <span className="font-mono text-xs uppercase">{editingTheme.bgPrimary}</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[var(--text-muted)] font-medium mb-1 block">{t('theme_studio.surface')}</label>
                    <div className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border-light)] bg-[var(--surface)]">
                      <input
                        type="color"
                        value={editingTheme.surface}
                        onChange={(e) => setEditingTheme({ ...editingTheme, surface: e.target.value })}
                        className="w-7 h-7 rounded border-none cursor-pointer bg-transparent"
                      />
                      <span className="font-mono text-xs uppercase">{editingTheme.surface}</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[var(--text-muted)] font-medium mb-1 block">{t('theme_studio.accent')}</label>
                    <div className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border-light)] bg-[var(--surface)]">
                      <input
                        type="color"
                        value={editingTheme.accent}
                        onChange={(e) => setEditingTheme({ ...editingTheme, accent: e.target.value })}
                        className="w-7 h-7 rounded border-none cursor-pointer bg-transparent"
                      />
                      <span className="font-mono text-xs uppercase">{editingTheme.accent}</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[var(--text-muted)] font-medium mb-1 block">{t('theme_studio.text')}</label>
                    <div className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border-light)] bg-[var(--surface)]">
                      <input
                        type="color"
                        value={editingTheme.textPrimary}
                        onChange={(e) => setEditingTheme({ ...editingTheme, textPrimary: e.target.value })}
                        className="w-7 h-7 rounded border-none cursor-pointer bg-transparent"
                      />
                      <span className="font-mono text-xs uppercase">{editingTheme.textPrimary}</span>
                    </div>
                  </div>
                </div>

                {/* Actions: Apply, Save & Apply, Export, Import */}
                <div className="pt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      applyThemeToDOM(editingTheme);
                      setActiveTheme(editingTheme);
                      showToast(`${t('theme_studio.apply')}: ${editingTheme.name}`);
                    }}
                    className="flex-1 py-2 px-3 rounded-lg bg-[var(--accent)] text-white text-xs font-bold hover:opacity-90 shadow-sm transition-opacity"
                  >
                    <i className="fa-solid fa-check mr-1.5"></i> {t('theme_studio.apply')}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAndApply}
                    className="flex-1 py-2 px-3 rounded-lg border border-[var(--border-medium)] bg-[var(--surface)] text-xs font-bold hover:bg-[var(--surface-hover)] transition-colors"
                  >
                    <i className="fa-solid fa-floppy-disk mr-1.5"></i> {t('theme_studio.save_custom')}
                  </button>
                </div>

                <div className="flex gap-2 pt-1 border-t border-[var(--border-light)]">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="flex-1 py-1.5 px-2 rounded-md border border-[var(--border-light)] text-xs font-medium hover:bg-[var(--surface-hover)] transition-colors"
                  >
                    <i className="fa-solid fa-download mr-1"></i> {t('theme_studio.export_vscode')}
                  </button>
                  <label className="flex-1 py-1.5 px-2 rounded-md border border-[var(--border-light)] text-xs font-medium hover:bg-[var(--surface-hover)] transition-colors text-center cursor-pointer">
                    <i className="fa-solid fa-upload mr-1"></i> {t('theme_studio.import_json')}
                    <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
                  </label>
                </div>
              </div>

              {/* Live Preview Miniature */}
              <div
                className="p-4 rounded-xl border transition-all shadow-md"
                style={{
                  backgroundColor: editingTheme.bgPrimary,
                  borderColor: editingTheme.border,
                  color: editingTheme.textPrimary,
                }}
              >
                <div className="flex items-center justify-between pb-2 mb-3 border-b" style={{ borderColor: editingTheme.border }}>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: editingTheme.accent }}></span>
                    <span className="text-xs font-bold">{t('theme_studio.preview')}</span>
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground">{editingTheme.name}</span>
                </div>

                <div className="p-3 rounded-lg mb-2.5" style={{ backgroundColor: editingTheme.surface, borderColor: editingTheme.border }}>
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-semibold">{t('dashboard.health_score')}</span>
                    <span className="text-xs font-bold" style={{ color: editingTheme.accent }}>98% {t('synergy.optimal')}</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full mt-2 bg-black/10 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: '92%', backgroundColor: editingTheme.accent }}></div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 rounded-md" style={{ backgroundColor: editingTheme.surface }}>
                    <span style={{ color: editingTheme.textMuted }}>{t('dashboard.glucose')}</span>
                    <p className="font-bold text-sm mt-0.5">94 mg/dL</p>
                  </div>
                  <div className="p-2 rounded-md" style={{ backgroundColor: editingTheme.surface }}>
                    <span style={{ color: editingTheme.textMuted }}>{t('dashboard.blood_pressure')}</span>
                    <p className="font-bold text-sm mt-0.5">120/78</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: mh3nj Themes Preset Gallery (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <div>
                  <h4 className="font-bold text-sm">{t('theme_studio.presets_gallery')}</h4>
                  <p className="text-xs text-[var(--text-muted)]">{t('theme_studio.presets_desc')}</p>
                </div>

                {/* Filter and search */}
                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg border border-[var(--border-light)] p-0.5 bg-[var(--bg-primary)]">
                    <button
                      type="button"
                      onClick={() => setFilterType('all')}
                      className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${
                        filterType === 'all' ? 'bg-[var(--surface)] text-[var(--accent)] shadow-sm' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {t('theme_studio.all')} ({themes.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterType('dark')}
                      className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${
                        filterType === 'dark' ? 'bg-[var(--surface)] text-[var(--accent)] shadow-sm' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {t('theme_studio.dark')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterType('light')}
                      className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${
                        filterType === 'light' ? 'bg-[var(--surface)] text-[var(--accent)] shadow-sm' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {t('theme_studio.light')}
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder={t('theme_studio.search_placeholder')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="px-2.5 py-1 text-xs rounded-lg border border-[var(--border-light)] bg-[var(--surface)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] w-32"
                  />
                </div>
              </div>

              {/* Grid of themes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                {filteredThemes.map((thm) => {
                  const isCurrent = activeTheme.id === thm.id;
                  const isBeingEdited = editingTheme.id === thm.id;

                  return (
                    <div
                      key={thm.id}
                      onClick={() => handleSelectPreset(thm)}
                      className={`group relative p-3 rounded-xl border text-left cursor-pointer transition-all ${
                        isCurrent
                          ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30 bg-[var(--surface-hover)]'
                          : isBeingEdited
                          ? 'border-[var(--accent)]/60 bg-[var(--surface-hover)]'
                          : 'border-[var(--border-light)] hover:border-[var(--border-medium)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold truncate max-w-[150px]">{thm.name}</span>
                        <div className="flex items-center gap-1.5">
                          {thm.custom && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteTheme(thm.id);
                              }}
                              className="w-5 h-5 rounded flex items-center justify-center text-red-400 hover:bg-red-500/10"
                              title={t('common.delete')}
                            >
                              <i className="fa-solid fa-trash text-[10px]"></i>
                            </button>
                          )}
                          <span
                            className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: thm.accent + '25',
                              color: thm.accent,
                            }}
                          >
                            {thm.type === 'dark' ? t('theme_studio.dark') : t('theme_studio.light')}
                          </span>
                        </div>
                      </div>

                      {/* Color Palette Strip */}
                      <div className="flex items-center gap-1.5 h-6 rounded-md p-1 border border-black/10 overflow-hidden" style={{ backgroundColor: thm.bgPrimary }}>
                        <span className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: thm.surface }} title={t('theme_studio.surface')}></span>
                        <span className="w-4 h-4 rounded-full flex-shrink-0 shadow-sm" style={{ backgroundColor: thm.accent }} title={t('theme_studio.accent')}></span>
                        <span className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: thm.textPrimary }} title={t('theme_studio.text')}></span>
                        <span className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: thm.border }} title={t('theme_studio.border')}></span>
                        <span className="text-[10px] ml-auto font-mono text-muted-foreground font-semibold" style={{ color: thm.textMuted }}>
                          {thm.accent}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--border-light)] bg-[var(--bg-primary)] flex items-center justify-between">
          <span className="text-xs text-[var(--text-muted)]">
            {t('theme_studio.active_theme')}: <strong className="text-[var(--text-primary)]">{activeTheme.name}</strong>
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-bold hover:opacity-90 transition-opacity"
          >
            {t('theme_studio.done')}
          </button>
        </div>

        {/* Toast notification */}
        {toastMsg && (
          <div className="absolute bottom-16 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-medium shadow-xl border border-neutral-700 animate-fade-in flex items-center gap-2">
            <i className="fa-solid fa-circle-check text-[var(--accent)]"></i>
            {toastMsg}
          </div>
        )}
      </div>
    </div>
  );
};
