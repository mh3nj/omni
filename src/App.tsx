import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import ActivityTracker from './components/ActivityTracker';
import AIChatPage from './components/ai/AIChatPage';
import AnimatedBackground from './components/AnimatedBackground';
import BladderTracker from './components/BladderTracker';
import BodyMap from './components/bodymap/BodyMap';
import BPTracker from './components/BPTracker';
import Dashboard from './components/Dashboard';
import DentalTracker from './components/DentalTracker';
import DevSection from './components/DevSection';
import ExtraTools from './components/ExtraTools';
import FoodManager from './components/FoodManager';
import GallbladderTracker from './components/GallbladderTracker';
import GlucoseTracker from './components/GlucoseTracker';
import HearingTracker from './components/HearingTracker';
import LanguageSwitcher from './components/LanguageSwitcher';
import LargeIntestineTracker from './components/LargeIntestineTracker';
import LifestyleHub from './components/LifestyleHub';
import LiverTracker from './components/LiverTracker';
import LungsTracker from './components/LungsTracker';
import MedicalTools from './components/MedicalTools';
import NailsTracker from './components/NailsTracker';
import NotesTasks from './components/NotesTasks';
import ReproductiveTracker from './components/ReproductiveTracker';
import SettingsDialog from './components/SettingsDialog';
import SkinTracker from './components/SkinTracker';
import SleepTracker from './components/SleepTracker';
import SmallIntestineTracker from './components/SmallIntestineTracker';
import SpleenTracker from './components/SpleenTracker';
import { ToastProvider } from './components/Toast';
import VisionTracker from './components/VisionTracker';
import WaterTracker from './components/WaterTracker';
import WeightTracker from './components/WeightTracker';

import { getSettings, saveSettings } from './utils/dataManager';
import { ThemeStudio } from './components/ThemeStudio';
import { getActiveTheme, applyThemeToDOM, OMNI_THEME_EVENT } from './theme/themeEngine';
import { QuickLogHUD } from './components/QuickLogHUD';
import CommandPalette from './components/CommandPalette';
import { SynergyDashboard } from './components/SynergyDashboard';
import { computeSynergyReport } from './utils/synergyEngine';
import { isTauriEnvironment } from './utils/desktopStorage';
import { OmniLogo } from './components/OmniLogo';
import { formatGlucose, formatWater, getTodayLocalDate, getUserPrefs, safeJsonParse, subscribeOmniData } from './utils/omniStore';

// ============================================================
// TYPES
// ============================================================

type OrganStatus = {
  status: 'green' | 'yellow' | 'red';
  lastValue: string | React.ReactNode;
};

type View = 'home' | 'ai' | 'body' | 'notes' | 'synergy' | 'lifestyle' | 'medical' | 'extra' | 'dev';

// ============================================================
// CONSTANTS
// ============================================================

// The 20 organ trackers, navigated via the body map.
const organs = [
  { id: 'brain', iconClass: 'fas fa-brain', defaultIcon: 'fa-brain' },
  { id: 'eyes', iconClass: 'fas fa-eye', defaultIcon: 'fa-eye' },
  { id: 'ears', iconClass: 'fas fa-ear-deaf', defaultIcon: 'fa-ear-deaf' },
  { id: 'heart', iconClass: 'fas fa-heartbeat', defaultIcon: 'fa-heartbeat' },
  { id: 'pancreas', iconClass: 'fas fa-tachometer-alt', defaultIcon: 'fa-tachometer-alt' },
  { id: 'stomach', iconClass: 'fas fa-utensils', defaultIcon: 'fa-utensils' },
  { id: 'liver', iconClass: 'fas fa-filter', defaultIcon: 'fa-filter' },
  { id: 'kidneys', iconClass: 'fas fa-tint', defaultIcon: 'fa-tint' },
  { id: 'lungs', iconClass: 'fas fa-lungs', defaultIcon: 'fa-lungs' },
  { id: 'spleen', iconClass: 'fas fa-shield-virus', defaultIcon: 'fa-shield-virus' },
  { id: 'gallbladder', iconClass: 'fas fa-droplet', defaultIcon: 'fa-droplet' },
  { id: 'small_intestine', iconClass: 'fas fa-utensil-spoon', defaultIcon: 'fa-utensil-spoon' },
  { id: 'large_intestine', iconClass: 'fas fa-toilet', defaultIcon: 'fa-toilet' },
  { id: 'bladder', iconClass: 'fas fa-toilet', defaultIcon: 'fa-toilet' },
  { id: 'reproductive', iconClass: 'fas fa-venus-mars', defaultIcon: 'fa-venus-mars' },
  { id: 'teeth', iconClass: 'fas fa-tooth', defaultIcon: 'fa-tooth' },
  { id: 'bones', iconClass: 'fas fa-weight-scale', defaultIcon: 'fa-weight-scale' },
  { id: 'muscles', iconClass: 'fas fa-dumbbell', defaultIcon: 'fa-dumbbell' },
  { id: 'skin', iconClass: 'fas fa-allergies', defaultIcon: 'fa-allergies' },
  { id: 'nails', iconClass: 'fas fa-hand-peace', defaultIcon: 'fa-hand-peace' },
];

const NAV_ITEMS: { id: View; icon: string; labelKey?: string }[] = [
  { id: 'home', icon: 'fa-house' },
  { id: 'ai', icon: 'fa-robot', labelKey: 'smart_tools.ai_assistant' },
  { id: 'body', icon: 'fa-person' },
  { id: 'notes', icon: 'fa-list-check', labelKey: 'nav.notes_tasks' },
  { id: 'synergy', icon: 'fa-network-wired' },
  { id: 'lifestyle', icon: 'fa-leaf' },
  { id: 'medical', icon: 'fa-stethoscope' },
  { id: 'extra', icon: 'fa-ellipsis' },
];

function computeAllOrganStatuses(t: (key: string) => string): Record<string, OrganStatus> {
  const report = computeSynergyReport();
  const prefs = getUserPrefs();
  const today = getTodayLocalDate();

  const glucoseList = safeJsonParse<any[]>(localStorage.getItem('omni_glucose'), []);
  const bpList = safeJsonParse<any[]>(localStorage.getItem('omni_bp'), []);
  const waterList = safeJsonParse<any[]>(localStorage.getItem('omni_water'), []);
  const sleepList = safeJsonParse<any[]>(localStorage.getItem('omni_sleep'), []);
  const activityList = safeJsonParse<any[]>(localStorage.getItem('omni_activity'), []);
  const weightList = safeJsonParse<any[]>(localStorage.getItem('omni_weight'), []);

  const todayWaterMl = waterList
    .filter((e: any) => (e.date || '').slice(0, 10) === today)
    .reduce((sum: number, e: any) => sum + Number(e.amount || 0), 0);
  const waterFmt = formatWater(todayWaterMl, prefs.unitSystem);

  const statuses: Record<string, OrganStatus> = {};
  for (const org of organs) {
    const load = report.organLoadMap[org.id];
    statuses[org.id] = {
      status: load?.status || 'green',
      lastValue: load?.hasData ? <i className={`${org.iconClass}`} /> : t('status.no_data'),
    };
  }

  if (glucoseList.length > 0) {
    statuses.pancreas = {
      status: report.organLoadMap.pancreas?.status || 'green',
      lastValue: `${formatGlucose(Number(glucoseList[0].value), prefs.glucoseUnit)} ${prefs.glucoseUnit}`,
    };
  }
  if (bpList.length > 0) {
    statuses.heart = {
      status: report.organLoadMap.heart?.status || 'green',
      lastValue: `${bpList[0].systolic}/${bpList[0].diastolic} mmHg`,
    };
  }
  if (todayWaterMl > 0) {
    statuses.kidneys = {
      status: report.organLoadMap.kidneys?.status || 'green',
      lastValue: `${waterFmt.value} ${waterFmt.unit}`,
    };
  }
  if (sleepList.length > 0) {
    const dur = sleepList[0].duration ?? sleepList[0].hours;
    if (dur !== undefined && dur !== null && !Number.isNaN(Number(dur))) {
      statuses.brain = {
        status: report.organLoadMap.brain?.status || 'green',
        lastValue: `${dur}h`,
      };
    }
  }
  if (activityList.length > 0) {
    statuses.muscles = {
      status: report.organLoadMap.muscles?.status || 'green',
      lastValue: `${activityList[0].duration}m`,
    };
  }
  if (weightList.length > 0) {
    const wt = Number(weightList[0].weight || 0);
    const val = prefs.unitSystem === 'imperial' ? `${(wt * 2.20462).toFixed(1)} lbs` : `${wt} kg`;
    statuses.bones = {
      status: 'green',
      lastValue: val,
    };
  }

  return statuses;
}

// ============================================================
// APP CONTENT
// ============================================================

function AppContent() {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';

  const [darkMode, setDarkMode] = useState(() => getActiveTheme().type === 'dark');

  const [view, setView] = useState<View>('home');
  const [selectedOrgan, setSelectedOrgan] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showThemeStudio, setShowThemeStudio] = useState(false);
  const [showQuickLog, setShowQuickLog] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [organStatuses, setOrganStatuses] = useState<Record<string, OrganStatus>>(() =>
    computeAllOrganStatuses(t)
  );

  useEffect(() => {
    const currentTheme = getActiveTheme();
    applyThemeToDOM(currentTheme);
    setDarkMode(currentTheme.type === 'dark');

    // Sync document direction & language immediately on mount
    const lang = i18n.language || 'en';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' || lang === 'ar' ? 'rtl' : 'ltr';

    // Listen to ThemeStudio changes so logo PNG and darkMode stay synced immediately
    const onThemeChanged = (evt: Event) => {
      const custom = evt as CustomEvent<{ isDark?: boolean }>;
      if (typeof custom.detail?.isDark === 'boolean') {
        setDarkMode(custom.detail.isDark);
      }
    };
    window.addEventListener(OMNI_THEME_EVENT, onThemeChanged);

    // Live reactivity across all 20 organs
    const unsubData = subscribeOmniData(() => {
      setOrganStatuses(computeAllOrganStatuses(t));
    });

    // Global hotkeys: Ctrl/Cmd+K opens the command palette.
    // Ctrl+Shift+O / Cmd+Shift+O toggles the quick log.
    const handleGlobalHotkey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setShowPalette((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'O' || e.key === 'o')) {
        e.preventDefault();
        setShowQuickLog((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalHotkey);

    // Tauri OS-level global shortcut listeners
    let unlistenTauri: (() => void) | null = null;
    let unlistenPaletteTauri: (() => void) | null = null;
    if (isTauriEnvironment()) {
      import('@tauri-apps/api/event')
        .then(async ({ listen }) => {
          unlistenTauri = await listen('quick-log-toggle', () => setShowQuickLog((prev) => !prev));
          unlistenPaletteTauri = await listen('command-palette-toggle', () =>
            setShowPalette((prev) => !prev)
          );
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener(OMNI_THEME_EVENT, onThemeChanged);
      window.removeEventListener('keydown', handleGlobalHotkey);
      unsubData();
      if (unlistenTauri) unlistenTauri();
      if (unlistenPaletteTauri) unlistenPaletteTauri();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setOrganStatuses(computeAllOrganStatuses(t));
  }, [i18n.language, t]);

  useEffect(() => {
    const settings = getSettings();
    if (settings.language && settings.language !== i18n.language) {
      i18n.changeLanguage(settings.language);
      document.documentElement.lang = settings.language;
      document.documentElement.dir = settings.language === 'fa' || settings.language === 'ar' ? 'rtl' : 'ltr';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleThemeChange = useCallback((newTheme: string) => {
    setDarkMode(newTheme === 'dark');
  }, []);

  const handleLanguageChange = useCallback(
    (langCode: string) => {
      i18n.changeLanguage(langCode);
      document.documentElement.lang = langCode;
      document.documentElement.dir = langCode === 'fa' || langCode === 'ar' ? 'rtl' : 'ltr';
      const settings = getSettings();
      settings.language = langCode;
      saveSettings(settings);
    },
    [i18n]
  );

  const navigateTo = (next: View) => {
    setSelectedOrgan(null);
    setView(next);
    window.history.pushState({ screen: next }, '');
  };

  const openOrgan = (organId: string) => {
    setSelectedOrgan(organId);
    window.history.pushState({ screen: 'organ_detail' }, '');
  };

  const handleTrackerBack = () => {
    setSelectedOrgan(null);
    window.history.pushState({ screen: 'body' }, '');
  };

  // Hardware / browser back button support
  useEffect(() => {
    window.history.pushState({ screen: 'main' }, '');

    const handlePopState = () => {
      if (showSettings) {
        setShowSettings(false);
        window.history.pushState({ screen: 'main' }, '');
        return;
      }
      if (selectedOrgan !== null) {
        setSelectedOrgan(null);
        window.history.pushState({ screen: view }, '');
        return;
      }
      if (view !== 'home') {
        setView('home');
        window.history.pushState({ screen: 'main' }, '');
        return;
      }
      window.history.pushState({ screen: 'main' }, '');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [selectedOrgan, view, showSettings]);

  const renderTracker = (organId: string) => {
    switch (organId) {
      case 'pancreas': return <GlucoseTracker onBack={handleTrackerBack} />;
      case 'heart': return <BPTracker onBack={handleTrackerBack} />;
      case 'kidneys': return <WaterTracker onBack={handleTrackerBack} />;
      case 'stomach': return <FoodManager />;
      case 'brain': return <SleepTracker onBack={handleTrackerBack} />;
      case 'muscles': return <ActivityTracker onBack={handleTrackerBack} />;
      case 'teeth': return <DentalTracker onBack={handleTrackerBack} />;
      case 'bones': return <WeightTracker onBack={handleTrackerBack} />;
      case 'eyes': return <VisionTracker onBack={handleTrackerBack} />;
      case 'ears': return <HearingTracker onBack={handleTrackerBack} />;
      case 'skin': return <SkinTracker onBack={handleTrackerBack} />;
      case 'reproductive': return <ReproductiveTracker onBack={handleTrackerBack} />;
      case 'bladder': return <BladderTracker onBack={handleTrackerBack} />;
      case 'nails': return <NailsTracker onBack={handleTrackerBack} />;
      case 'liver': return <LiverTracker onBack={handleTrackerBack} />;
      case 'lungs': return <LungsTracker onBack={handleTrackerBack} />;
      case 'spleen': return <SpleenTracker onBack={handleTrackerBack} />;
      case 'gallbladder': return <GallbladderTracker onBack={handleTrackerBack} />;
      case 'small_intestine': return <SmallIntestineTracker onBack={handleTrackerBack} />;
      case 'large_intestine': return <LargeIntestineTracker onBack={handleTrackerBack} />;
      default:
        return (
          <div className="bg-white dark:bg-gray-900 rounded-2xl p-6 sm:p-8 shadow-sm border text-center">
            <i className={`${organs.find((o) => o.id === organId)?.iconClass} text-5xl sm:text-6xl mb-4 text-gray-500 dark:text-gray-400`} />
            <h2 className="text-xl sm:text-2xl font-light mb-2">{t(`organs.${organId}`)} {t('nav.tracker')}</h2>
            <p className="text-gray-500 text-sm sm:text-base">{t('coming_soon')}</p>
          </div>
        );
    }
  };

  return (
    <div key={i18n.language} className="min-h-screen relative" style={{ background: 'var(--bg-primary)' }} translate="no">
      <AnimatedBackground paused={view === 'body'} />

      <div className="relative z-10">
        {/* HEADER */}
        <header
          className="sticky top-0 z-50 border-b"
          style={{
            background: 'color-mix(in srgb, var(--bg-primary) 82%, transparent)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            borderColor: 'var(--border-light)',
          }}
        >
          <div className="px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4 max-w-7xl mx-auto">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="flex items-center gap-2 shrink-0 min-w-0 rounded-lg focus:outline-none"
              aria-label={t('app.name')}
              title={t('app.name')}
            >
              <OmniLogo
                className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 transition-transform duration-200 hover:scale-105"
                title={t('app.name')}
              />
              <h1 className="sr-only">{t('app.name')}</h1>
            </button>

            {/* Desktop nav pills */}
            <nav className="hidden md:flex items-center gap-1 overflow-x-auto scrollbar-hide">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  onClick={() => navigateTo(item.id)}
                  className={`omni-nav-pill ${view === item.id ? 'active' : ''}`}
                >
                  <i className={`fas ${item.icon}`} style={{ fontSize: 11 }} />
                  {t(item.labelKey ?? `nav.${item.id}`)}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <LanguageSwitcher onLanguageChange={handleLanguageChange} />

              {/* Command Palette Button */}
              <button
                onClick={() => setShowPalette(true)}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-transform hover:scale-105 shadow-sm bg-[var(--surface-hover)] border border-[var(--border-light)]"
                style={{ color: 'var(--text-secondary)' }}
                aria-label={t('palette.title')}
                title={`${t('palette.title')} (Ctrl+K)`}
              >
                <i className="fas fa-terminal text-xs sm:text-sm" />
              </button>

              {/* Quick Log HUD Button */}
              <button
                onClick={() => setShowQuickLog(true)}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-transform hover:scale-105 shadow-sm text-amber-500 bg-[var(--surface-hover)] border border-[var(--border-light)] hover:border-amber-400"
                aria-label={t('quick_log.title')}
                title={`${t('quick_log.title')} (Ctrl+Shift+O)`}
              >
                <i className="fas fa-bolt text-xs sm:text-sm animate-pulse" />
              </button>

              {/* Theme Studio Button */}
              <button
                onClick={() => setShowThemeStudio(true)}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-transform hover:scale-105 shadow-sm"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--accent-text)',
                }}
                aria-label={t('theme_studio.title')}
                title={t('theme_studio.title')}
              >
                <i className="fas fa-palette text-xs sm:text-sm" />
              </button>
              <button
                onClick={() => navigateTo('dev')}
                className="hidden sm:flex w-9 h-9 rounded-full items-center justify-center transition-transform hover:scale-105"
                style={{
                  background: view === 'dev' ? 'var(--accent)' : 'var(--surface-hover)',
                  color: view === 'dev' ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
                aria-label={t('nav.dev')}
                title={t('nav.dev')}
              >
                <i className="fas fa-code text-sm" />
              </button>
              <button
                onClick={() => setShowSettings(true)}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-transform hover:scale-105"
                style={{ background: 'var(--surface-hover)', color: 'var(--text-secondary)' }}
                aria-label={t('nav.settings')}
              >
                <i className="fas fa-gear text-xs sm:text-sm" />
              </button>
            </div>
          </div>

          {/* Back row when drilled into a tracker */}
          {selectedOrgan && (
            <div className="px-3 sm:px-5 pb-2.5 max-w-6xl mx-auto">
              <button
                onClick={handleTrackerBack}
                className="flex items-center gap-2 text-sm py-1 px-2 rounded-lg transition-all"
                style={{ color: 'var(--text-tertiary)' }}
              >
                <i className={`fas ${isRTL ? 'fa-arrow-right' : 'fa-arrow-left'} text-xs`} />
                {t('nav.back_to_body')}
              </button>
            </div>
          )}
        </header>

        {/* MAIN */}
        <main className={view === 'ai' ? 'w-full p-0 h-[calc(100dvh-53px)] sm:h-[calc(100dvh-61px)] pb-16 md:pb-0 overflow-hidden' : 'max-w-6xl mx-auto px-3 sm:px-5 py-5 sm:py-8 pb-24 md:pb-12'}>
          <AnimatePresence mode="wait">
            {selectedOrgan ? (
              <motion.div key={`tracker-${selectedOrgan}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                {renderTracker(selectedOrgan)}
              </motion.div>
            ) : view === 'home' ? (
              <motion.div key="home" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <Dashboard
                  onNavigateBody={() => navigateTo('body')}
                  onNavigateLifestyle={() => navigateTo('lifestyle')}
                  onNavigateMedical={() => navigateTo('medical')}
                  onOpenOrgan={openOrgan}
                  onOpenSettings={() => setShowSettings(true)}
                  onOpenQuickLog={() => setShowQuickLog(true)}
                />
              </motion.div>
            ) : view === 'ai' ? (
              <motion.div key="ai" className="h-full w-full" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <AIChatPage />
              </motion.div>
            ) : view === 'notes' ? (
              <motion.div key="notes" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <NotesTasks />
              </motion.div>
            ) : view === 'body' ? (
              <motion.div key="body" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <BodyMap organs={organs} organStatuses={organStatuses} onNavigate={openOrgan} />
              </motion.div>
            ) : view === 'synergy' ? (
              <motion.div key="synergy" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <SynergyDashboard
                  onOpenQuickLog={() => setShowQuickLog(true)}
                  onNavigateOrgan={openOrgan}
                />
              </motion.div>
            ) : view === 'lifestyle' ? (
              <motion.div key="lifestyle" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <LifestyleHub />
              </motion.div>
            ) : view === 'dev' ? (
              <motion.div key="dev" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <DevSection />
              </motion.div>
            ) : view === 'extra' ? (
              <motion.div key="extra" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <ExtraTools />
              </motion.div>
            ) : (
              <motion.div key="medical" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <MedicalTools />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* FOOTER (desktop only — mobile uses the tab bar) */}
        {view !== 'ai' && (
          <footer className="hidden md:block mt-10 py-6 text-center text-xs border-t" style={{ color: 'var(--text-muted)', borderColor: 'var(--border-light)' }}>
            <p><i className="fas fa-chart-line mr-1" /> {t('app.name')} – {t('app.tagline')}</p>
          </footer>
        )}

        {/* MOBILE BOTTOM TAB BAR */}
        <nav className="omni-tabbar md:hidden">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => navigateTo(item.id)}
              className={`omni-tabbar-item ${view === item.id && !selectedOrgan ? 'active' : ''}`}
            >
              <span className="dot" />
              <i className={`fas ${item.icon}`} style={{ fontSize: 17 }} />
              {t(item.labelKey ?? `nav.${item.id}`)}
            </button>
          ))}
        </nav>

        {showSettings && (
          <SettingsDialog
            onClose={() => {
              setShowSettings(false);
              window.history.pushState({ screen: 'main' }, '');
            }}
            onLanguageChange={() => window.location.reload()}
            onThemeChange={handleThemeChange}
            currentTheme={darkMode ? 'dark' : 'light'}
            onOpenThemeStudio={() => setShowThemeStudio(true)}
          />
        )}

        <ThemeStudio
          isOpen={showThemeStudio}
          onClose={() => setShowThemeStudio(false)}
        />

        <QuickLogHUD
          isOpen={showQuickLog}
          onClose={() => setShowQuickLog(false)}
        />

        <CommandPalette
          isOpen={showPalette}
          onClose={() => setShowPalette(false)}
          onNavigate={(next) => navigateTo(next)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenThemeStudio={() => setShowThemeStudio(true)}
          onOpenQuickLog={() => setShowQuickLog(true)}
        />
      </div>


    </div>
  );
}

// ============================================================
// APP WRAPPER
// ============================================================

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}
