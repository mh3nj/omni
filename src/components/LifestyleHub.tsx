import { motion } from 'framer-motion';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import AntiStressHub from './smart/AntiStressHub';
import BarbershopTracker from './smart/BarbershopTracker';
import BoneCrackingChecker from './smart/BoneCrackingChecker';
import CaffeineTracker from './smart/CaffeineTracker';
import ForgetfulnessTracker from './smart/ForgetfulnessTracker';
import GrowthTracker from './smart/GrowthTracker';
import HabitTracker from './HabitTracker';
import HairChecker from './smart/HairChecker';
import HandGestureTracker from './smart/HandGestureTracker';
import PerfumeTracker from './smart/PerfumeTracker';
import SaltSugarTracker from './smart/SaltSugarTracker';

interface LifestyleItem {
  id: string;
  name: string;
  icon: string;
  group: 'rituals' | 'mind_body';
  component: React.ReactNode;
}

export default function LifestyleHub() {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [activeItem, setActiveItem] = useState<string | null>(null);
  const [showHabits, setShowHabits] = useState(false);

  const items: LifestyleItem[] = [
    { id: 'caffeine', name: t('smart_tools.caffeine_tracker'), icon: 'fas fa-mug-hot', group: 'rituals', component: <CaffeineTracker /> },
    { id: 'saltsugar', name: t('smart_tools.salt_sugar'), icon: 'fas fa-balance-scale', group: 'rituals', component: <SaltSugarTracker /> },
    { id: 'hygiene', name: t('smart_tools.hygiene'), icon: 'fas fa-spa', group: 'rituals', component: <PerfumeTracker /> },
    { id: 'barber', name: t('smart_tools.barbershop'), icon: 'fas fa-cut', group: 'rituals', component: <BarbershopTracker /> },
    { id: 'stress', name: t('smart_tools.anti_stress'), icon: 'fas fa-spa', group: 'mind_body', component: <AntiStressHub /> },
    { id: 'growth', name: t('smart_tools.growth_tracker'), icon: 'fas fa-book', group: 'mind_body', component: <GrowthTracker /> },
    { id: 'memory', name: t('smart_tools.forgetfulness'), icon: 'fas fa-brain', group: 'mind_body', component: <ForgetfulnessTracker /> },
    { id: 'hands', name: t('smart_tools.hand_therapy'), icon: 'fas fa-hand-peace', group: 'mind_body', component: <HandGestureTracker /> },
    { id: 'hair', name: t('smart_tools.hair_checker'), icon: 'fas fa-hand-peace', group: 'mind_body', component: <HairChecker /> },
    { id: 'bones', name: t('smart_tools.bone_cracking'), icon: 'fas fa-bone', group: 'mind_body', component: <BoneCrackingChecker /> },
  ];

  const activeTool = items.find((i) => i.id === activeItem);

  // ── Drilled into a single tool ──
  if (activeTool) {
    return (
      <div>
        <button
          onClick={() => setActiveItem(null)}
          className="flex items-center gap-2 text-sm mb-4 py-1 px-2 rounded-lg transition-all"
          style={{ color: 'var(--text-tertiary)' }}
        >
          <i className={`fas ${isRTL ? 'fa-arrow-right' : 'fa-arrow-left'} text-xs`} />
          {t('lifestyle.back_to_lifestyle')}
        </button>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'var(--bg-tertiary)' }}>
            <i className={activeTool.icon} style={{ color: 'var(--accent)' }} />
          </div>
          <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>{activeTool.name}</h1>
        </div>
        {activeTool.component}
      </div>
    );
  }

  // ── Drilled into full habit tracker ──
  if (showHabits) {
    return <HabitTracker onBack={() => setShowHabits(false)} />;
  }

  const ritualItems = items.filter((i) => i.group === 'rituals');
  const mindBodyItems = items.filter((i) => i.group === 'mind_body');

  return (
    <div dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="text-center mb-6 sm:mb-8">
        <div className="text-xs font-semibold tracking-wide uppercase mb-1.5" style={{ color: 'var(--text-tertiary)' }}>
          {t('nav.lifestyle')}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
          {t('lifestyle.title')}
        </h1>
        <p className="text-sm mt-1.5" style={{ color: 'var(--text-tertiary)' }}>
          {t('lifestyle.subtitle')}
        </p>
      </div>

      {/* Hero: daily habits */}
      <motion.button
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={() => setShowHabits(true)}
        className="w-full flex items-center gap-5 p-5 sm:p-6 rounded-2xl mb-8 text-left transition-all"
        style={{
          background: 'linear-gradient(135deg, var(--accent) 0%, var(--accent-hover) 100%)',
          boxShadow: 'var(--shadow-brand)',
        }}
      >
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,255,255,0.18)' }}>
          <i className="fas fa-fire" style={{ color: 'var(--accent-text)', fontSize: 24 }} />
        </div>
        <div className="flex-1">
          <div className="font-bold text-base sm:text-lg" style={{ color: 'var(--accent-text)' }}>{t('lifestyle.habits_title')}</div>
          <div className="text-sm opacity-90" style={{ color: 'var(--accent-text)' }}>{t('lifestyle.habits_teaser')}</div>
        </div>
        <i className={`fas ${isRTL ? 'fa-chevron-left' : 'fa-chevron-right'}`} style={{ color: 'var(--accent-text)', opacity: 0.85 }} />
      </motion.button>

      {/* Daily rituals */}
      <div className="mb-8">
        <h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-secondary)' }}>{t('lifestyle.daily_rituals')}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {ritualItems.map((item, i) => (
            <motion.button
              key={item.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
              whileHover={{ y: -2 }}
              onClick={() => setActiveItem(item.id)}
              className="bodymap-chip flex flex-col items-center text-center gap-2 p-4"
            >
              <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ background: 'var(--bg-tertiary)' }}>
                <i className={item.icon} style={{ color: 'var(--text-secondary)', fontSize: 18 }} />
              </div>
              <span className="text-[13px] font-medium leading-tight" style={{ color: 'var(--text-primary)' }}>{item.name}</span>
            </motion.button>
          ))}
        </div>
      </div>

      {/* Mind & body */}
      <div>
        <h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-secondary)' }}>{t('lifestyle.mind_and_body')}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {mindBodyItems.map((item, i) => (
            <motion.button
              key={item.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
              whileHover={{ y: -2 }}
              onClick={() => setActiveItem(item.id)}
              className="bodymap-chip flex flex-col items-center text-center gap-2 p-4"
            >
              <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ background: 'var(--bg-tertiary)' }}>
                <i className={item.icon} style={{ color: 'var(--text-secondary)', fontSize: 18 }} />
              </div>
              <span className="text-[13px] font-medium leading-tight" style={{ color: 'var(--text-primary)' }}>{item.name}</span>
            </motion.button>
          ))}
        </div>
      </div>
    </div>
  );
}
