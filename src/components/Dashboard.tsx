import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatGlucose,
  formatWater,
  getTodayLocalDate,
  getUserPrefs,
  OmniUserPrefs,
  safeJsonParse,
  subscribeOmniData,
} from '../utils/omniStore';

interface HealthData {
  glucose: { value: number; date?: string; timestamp?: string }[];
  bloodPressure: { systolic: number; diastolic: number; date?: string; timestamp?: string }[];
  water: { amount: number; date: string }[];
  sleep: { duration: number; quality?: number; date: string }[];
  activity: { duration: number; calories?: number; date: string }[];
  habits: { noSmoking: boolean; noAlcohol: boolean; date: string }[];
}

interface DashboardProps {
  onNavigateBody?: () => void;
  onNavigateLifestyle?: () => void;
  onNavigateMedical?: () => void;
  onOpenOrgan?: (organId: string) => void;
  onOpenSettings?: () => void;
  onOpenQuickLog?: () => void;
}

const Sparkline: React.FC<{ values: number[]; color?: string }> = ({ values, color = 'var(--accent)' }) => {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = Math.max(1, max - min);
  const w = 72;
  const h = 24;
  const pts = values
    .slice(0, 7)
    .reverse()
    .map((v, i, arr) => {
      const x = (i / Math.max(1, arr.length - 1)) * w;
      const y = h - 3 - ((v - min) / range) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="opacity-85 shrink-0" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export default function Dashboard({
  onNavigateBody,
  onNavigateLifestyle,
  onNavigateMedical,
  onOpenOrgan,
  onOpenSettings,
  onOpenQuickLog,
}: DashboardProps) {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [healthData, setHealthData] = useState<HealthData | null>(null);
  const [prefs, setPrefs] = useState<OmniUserPrefs>(() => getUserPrefs());
  const [healthScore, setHealthScore] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [userName, setUserName] = useState('');
  const [currentTime, setCurrentTime] = useState(new Date());
  const [showNameDialog, setShowNameDialog] = useState(false);
  const [tempName, setTempName] = useState('');

  type FocusProfile = 'universal' | 'ergonomic' | 'athletic' | 'metabolic';
  const [focusProfile, setFocusProfile] = useState<FocusProfile>(() => {
    return (localStorage.getItem('omni_focus_profile') as FocusProfile) || 'universal';
  });

  const handleProfileChange = (p: FocusProfile) => {
    setFocusProfile(p);
    localStorage.setItem('omni_focus_profile', p);
  };

  useEffect(() => {
    const savedName = localStorage.getItem('omni_user_name');
    if (savedName) {
      setUserName(savedName);
    } else {
      setShowNameDialog(true);
    }

    loadHealthData();
    const unsub = subscribeOmniData(() => {
      loadHealthData();
      setPrefs(getUserPrefs());
      const latestName = localStorage.getItem('omni_user_name');
      if (latestName) setUserName(latestName);
    });
    const interval = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => {
      unsub();
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveUserName = () => {
    if (tempName.trim()) {
      setUserName(tempName.trim());
      localStorage.setItem('omni_user_name', tempName.trim());
      setShowNameDialog(false);
    }
  };

  const loadHealthData = () => {
    const glucose = safeJsonParse<any[]>(localStorage.getItem('omni_glucose'), []);
    const bloodPressure = safeJsonParse<any[]>(localStorage.getItem('omni_bp'), []);
    const water = safeJsonParse<any[]>(localStorage.getItem('omni_water'), []);
    const sleep = safeJsonParse<any[]>(localStorage.getItem('omni_sleep'), []);
    const activity = safeJsonParse<any[]>(localStorage.getItem('omni_activity'), []);
    const habits = safeJsonParse<any[]>(localStorage.getItem('omni_habits'), []);

    setHealthData({ glucose, bloodPressure, water, sleep, activity, habits });
    calculateHealthScore(glucose, bloodPressure, water, sleep, activity);
    calculateStreak(habits);
  };

  const calculateHealthScore = (
    glucose: any[],
    bp: any[],
    water: any[],
    sleep: any[],
    activity: any[]
  ) => {
    const today = getTodayLocalDate();
    const todayWater = water
      .filter((w: any) => (w.date || '').slice(0, 10) === today)
      .reduce((sum: number, w: any) => sum + Number(w.amount || 0), 0);

    const hasAny =
      glucose.length > 0 || bp.length > 0 || todayWater > 0 || sleep.length > 0 || activity.length > 0;
    if (!hasAny) {
      setHealthScore(null);
      return;
    }

    let score = 100;
    const lastGlucose = glucose[0]?.value;
    if (lastGlucose !== undefined) {
      if (lastGlucose >= 70 && lastGlucose <= 140) score += 0;
      else if (lastGlucose > 140) score -= 10;
      else if (lastGlucose < 70) score -= 15;
    }

    const lastBP = bp[0];
    if (lastBP) {
      if (lastBP.systolic < 120 && lastBP.diastolic < 80) score += 0;
      else if (lastBP.systolic < 130) score -= 5;
      else if (lastBP.systolic < 140) score -= 10;
      else score -= 15;
    }

    if (todayWater > 0) {
      if (todayWater >= 2000) score += 0;
      else if (todayWater >= 1500) score -= 5;
      else if (todayWater >= 1000) score -= 10;
      else score -= 15;
    }

    const lastSleep = sleep[0];
    if (lastSleep) {
      if (lastSleep.duration >= 7 && lastSleep.duration <= 9) score += 0;
      else if (lastSleep.duration >= 6) score -= 5;
      else score -= 10;
    }

    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    const totalMinutes = activity
      .filter((a: any) => new Date(a.date) >= weekAgo)
      .reduce((sum: number, a: any) => sum + Number(a.duration || 0), 0);
    if (activity.length > 0) {
      if (totalMinutes >= 150) score += 0;
      else if (totalMinutes >= 75) score -= 5;
      else score -= 10;
    }

    setHealthScore(Math.max(0, Math.min(100, score)));
  };

  const calculateStreak = (habits: any[]) => {
    let s = 0;
    const sorted = [...habits].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    for (const habit of sorted) {
      if (habit.noSmoking && habit.noAlcohol) s++;
      else break;
    }
    setStreak(s);
  };

  const getGreeting = () => {
    const hour = currentTime.getHours();
    if (hour < 12) return t('dashboard.greeting_morning');
    if (hour < 18) return t('dashboard.greeting_afternoon');
    return t('dashboard.greeting_evening');
  };

  const scoreLabel = () => {
    if (healthScore === null) return t('status.no_data');
    if (healthScore >= 80) return t('dashboard.excellent');
    if (healthScore >= 60) return t('dashboard.good');
    if (healthScore >= 40) return t('dashboard.fair');
    return t('dashboard.poor');
  };

  const today = getTodayLocalDate();
  const lastGlucose = healthData?.glucose[0]?.value;
  const lastBP = healthData?.bloodPressure[0];
  const todayWaterMl =
    healthData?.water
      .filter((w) => (w.date || '').slice(0, 10) === today)
      .reduce((sum, w) => sum + Number(w.amount || 0), 0) || 0;
  const waterFmt = formatWater(todayWaterMl, prefs.unitSystem);
  const lastSleep = healthData?.sleep[0];
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const weeklyActivityMin = (healthData?.activity || [])
    .filter((a) => new Date(a.date) >= weekAgo)
    .reduce((sum, a) => sum + Number(a.duration || 0), 0);

  const bpSpark = (healthData?.bloodPressure || []).map((b) => Number(b.systolic));
  const gluSpark = (healthData?.glucose || []).map((g) => Number(g.value));
  const sleepSpark = (healthData?.sleep || []).map((s) => Number(s.duration));

  const streakText = streak === 1 ? t('common.day') : t('common.days');

  const NameDialog = () => (
    <div className="fixed inset-0 flex items-center justify-center z-50 p-4" style={{ background: 'var(--overlay)' }}>
      <div className="rounded-2xl p-6 w-full max-w-md border" style={{ background: 'var(--surface)', borderColor: 'var(--border-light)', boxShadow: 'var(--shadow-xl)' }}>
        <h2 className="text-xl font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>
          <i className="fas fa-user mr-2" style={{ color: 'var(--accent)' }} />
          {t('dashboard.welcome_title')}
        </h2>
        <p className="mb-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
          {t('dashboard.welcome_message')}
        </p>
        <input
          type="text"
          value={tempName}
          onChange={(e) => setTempName(e.target.value)}
          placeholder={t('dashboard.name_placeholder')}
          className="w-full px-4 py-2.5 rounded-xl mb-4"
          autoFocus
        />
        <button
          onClick={saveUserName}
          className="w-full py-2.5 rounded-xl font-semibold"
          style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
        >
          {t('common.save')}
        </button>
      </div>
    </div>
  );

  const StatCard = ({ icon, value, label }: { icon: string; value: string; label: string }) => (
    <div className="rounded-2xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border-light)' }}>
      <div
        className="w-8 h-8 rounded-[9px] flex items-center justify-center mb-2.5"
        style={{ background: 'var(--bg-tertiary)', color: 'var(--accent)' }}
      >
        <i className={`${icon} text-[13px]`} />
      </div>
      <div className="text-lg sm:text-xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
        {value}
      </div>
      <div className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
        {label}
      </div>
    </div>
  );

  const SectionTeaser = ({
    icon,
    title,
    subtitle,
    onClick,
  }: {
    icon: string;
    title: string;
    subtitle: string;
    onClick?: () => void;
  }) => (
    <button
      onClick={onClick}
      className="text-left rtl:text-right rounded-2xl p-5 flex items-center gap-4 transition-transform hover:-translate-y-0.5 w-full"
      style={{ background: 'var(--surface)', border: '1px solid var(--border-light)' }}
    >
      <div
        className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
      >
        <i className={`${icon} text-lg`} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
          {title}
        </div>
        <div className="text-[12.5px] mt-0.5 truncate" style={{ color: 'var(--text-tertiary)' }}>
          {subtitle}
        </div>
      </div>
      <i
        className={`fas ${isRTL ? 'fa-chevron-left' : 'fa-chevron-right'} text-xs flex-shrink-0`}
        style={{ color: 'var(--text-muted)' }}
      />
    </button>
  );

  return (
    <>
      {showNameDialog && <NameDialog />}

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="space-y-6 sm:space-y-7 max-w-6xl mx-auto"
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold tracking-widest uppercase" style={{ color: 'var(--text-tertiary)' }}>
              {getGreeting()}
            </div>
            <h1 className="text-2xl sm:text-[28px] font-bold mt-0.5" style={{ color: 'var(--text-primary)' }}>
              {userName ? t('dashboard.welcome_back_name', { name: userName }) : t('dashboard.welcome_title')}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {onOpenQuickLog && (
              <button
                onClick={onOpenQuickLog}
                className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition hover:opacity-90"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                <i className="fas fa-bolt text-[11px]" />
                <span className="hidden sm:inline">{t('quick_log.title')}</span>
              </button>
            )}
            <button
              onClick={onOpenSettings}
              className="hidden sm:flex w-10 h-10 rounded-full items-center justify-center flex-shrink-0"
              style={{ background: 'var(--surface)', border: '1px solid var(--border-light)', color: 'var(--text-secondary)' }}
              aria-label={t('nav.settings')}
            >
              <i className="fas fa-cog text-sm" />
            </button>
          </div>
        </div>

        {/* Universal Focus Profile Bar */}
        <div
          className="flex flex-wrap items-center justify-between gap-2.5 p-2 rounded-2xl border"
          style={{ borderColor: 'var(--border-light)', background: 'var(--surface)' }}
        >
          <div className="flex items-center gap-2 px-2 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            <i className="fas fa-compass" style={{ color: 'var(--accent)' }} /> {t('profiles.label')}:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'universal', label: t('profiles.universal'), icon: 'fa-star' },
              { id: 'ergonomic', label: t('profiles.ergonomic'), icon: 'fa-laptop' },
              { id: 'athletic', label: t('profiles.athletic'), icon: 'fa-person-running' },
              { id: 'metabolic', label: t('profiles.metabolic'), icon: 'fa-dna' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleProfileChange(p.id as FocusProfile)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
                style={{
                  background: focusProfile === p.id ? 'var(--accent)' : 'transparent',
                  color: focusProfile === p.id ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                <i className={`fas ${p.icon} text-[10px]`} />
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Hero row: health score + honest real vitals cards */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4">
          <div
            className="rounded-[22px] p-6 sm:p-7 relative overflow-hidden"
            style={{
              background: 'linear-gradient(135deg, var(--accent) 0%, var(--accent-hover) 100%)',
              boxShadow: 'var(--shadow-brand)',
              color: 'var(--accent-text)',
            }}
          >
            <div className="text-[12px] font-semibold tracking-widest uppercase opacity-85">
              {t('dashboard.health_score')}
            </div>
            <div className="flex items-baseline gap-2.5 mt-1.5 tabular-nums">
              <span className="text-5xl sm:text-6xl font-bold leading-none">
                {healthScore !== null ? healthScore : '—'}
              </span>
              <span className="text-sm opacity-90">
                {healthScore !== null ? `/ 100 · ${scoreLabel()}` : t('synergy.empty_title', { defaultValue: 'Log your first entry' })}
              </span>
            </div>
            <div className="mt-5 h-2 rounded-full overflow-hidden" style={{ background: 'rgba(0,0,0,0.18)' }}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${healthScore ?? 0}%` }}
                transition={{ duration: 0.7, ease: 'easeOut' }}
                className="h-full rounded-full"
                style={{ background: 'var(--accent-text)' }}
              />
            </div>
            {streak > 0 && (
              <div className="mt-4 text-[13px] opacity-95 flex items-center gap-2">
                <i className="fas fa-fire" />
                {streak} {streakText} {t('dashboard.current_streak').toLowerCase()}
              </div>
            )}
          </div>

          <div className="grid grid-rows-2 gap-4">
            {/* Dynamic Card 1 */}
            {focusProfile === 'metabolic' ? (
              <button
                onClick={() => onOpenOrgan?.('pancreas')}
                className="text-left rtl:text-right rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3"
                style={{ background: 'var(--surface)', border: '1px solid var(--border-light)' }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
                    {t('profiles.metabolic_stability')}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold mt-0.5 tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {lastGlucose !== undefined ? formatGlucose(lastGlucose, prefs.glucoseUnit) : '—'}{' '}
                    <span className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
                      {lastGlucose !== undefined ? prefs.glucoseUnit : t('status.no_data')}
                    </span>
                  </div>
                </div>
                <Sparkline values={gluSpark} />
              </button>
            ) : focusProfile === 'athletic' ? (
              <button
                onClick={() => onOpenOrgan?.('muscles')}
                className="text-left rtl:text-right rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3"
                style={{ background: 'var(--surface)', border: '1px solid var(--border-light)' }}
              >
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
                    {t('profiles.physical_activation')}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold mt-0.5 tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {weeklyActivityMin}{' '}
                    <span className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
                      {t('common.minutes_abbr')} / 150
                    </span>
                  </div>
                </div>
                <div
                  className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <i className="fas fa-dumbbell" />
                </div>
              </button>
            ) : (
              <button
                onClick={() => onOpenOrgan?.('heart')}
                className="text-left rtl:text-right rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3"
                style={{ background: 'var(--surface)', border: '1px solid var(--border-light)' }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
                    {t('profiles.bp_rhythm')}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold mt-0.5 tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {lastBP ? `${lastBP.systolic}/${lastBP.diastolic}` : '—'}{' '}
                    <span className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
                      {lastBP ? 'mmHg' : t('status.no_data')}
                    </span>
                  </div>
                </div>
                <Sparkline values={bpSpark} />
              </button>
            )}

            {/* Dynamic Card 2 */}
            {focusProfile === 'ergonomic' ? (
              <button
                onClick={() => onOpenOrgan?.('kidneys')}
                className="text-left rtl:text-right rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3"
                style={{ background: 'var(--surface)', border: '1px solid var(--border-light)' }}
              >
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
                    {t('profiles.osmotic_hydration')}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold mt-0.5 tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {waterFmt.value} <span className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>{waterFmt.unit}</span>
                  </div>
                </div>
                <div
                  className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <i className="fas fa-glass-water" />
                </div>
              </button>
            ) : (
              <button
                onClick={() => onOpenOrgan?.('brain')}
                className="text-left rtl:text-right rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3"
                style={{ background: 'var(--surface)', border: '1px solid var(--border-light)' }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
                    {t('profiles.restorative_sleep')}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold mt-0.5 tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {lastSleep ? `${lastSleep.duration}${t('common.hours_abbr')}` : '—'}{' '}
                    <span className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
                      {lastSleep?.quality ? `${lastSleep.quality}%` : t('status.no_data')}
                    </span>
                  </div>
                </div>
                <Sparkline values={sleepSpark} />
              </button>
            )}
          </div>
        </div>

        {/* Quick stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          <StatCard icon="fas fa-glass-water" value={`${waterFmt.value} ${waterFmt.unit}`} label={t('dashboard.water')} />
          <StatCard
            icon="fas fa-bed"
            value={lastSleep ? `${lastSleep.duration}${t('common.hours_abbr')}` : '—'}
            label={t('dashboard.sleep')}
          />
          <StatCard icon="fas fa-person-running" value={`${weeklyActivityMin}${t('common.minutes_abbr')}`} label={t('dashboard.sport')} />
          <StatCard icon="fas fa-fire" value={`${streak}`} label={t('dashboard.current_streak')} />
        </div>

        {/* Section teasers */}
        <div>
          <h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-secondary)' }}>
            {t('dashboard.explore')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <SectionTeaser
              icon="fas fa-person"
              title={t('nav.body')}
              subtitle={t('dashboard.body_teaser')}
              onClick={onNavigateBody}
            />
            <SectionTeaser
              icon="fas fa-leaf"
              title={t('nav.lifestyle')}
              subtitle={t('dashboard.lifestyle_teaser')}
              onClick={onNavigateLifestyle}
            />
            <SectionTeaser
              icon="fas fa-staff-snake"
              title={t('nav.medical')}
              subtitle={t('dashboard.medical_teaser')}
              onClick={onNavigateMedical}
            />
          </div>
        </div>
      </motion.div>
    </>
  );
}
