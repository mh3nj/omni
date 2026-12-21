import { motion } from 'framer-motion';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import DoctorAppointments from './smart/DoctorAppointments';
import FootDiary from './smart/FootDiary';
import InsulinRotator from './smart/InsulinRotator';
import LabResults from './smart/LabResults';
import PillTracker from './smart/PillTracker';

interface MedicalTool {
  id: string;
  name: string;
  icon: string;
  group: 'care' | 'monitoring' | 'data';
  component: React.ReactNode;
}

export default function MedicalTools() {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [activeItem, setActiveItem] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const tools: MedicalTool[] = [
    { id: 'pill', name: t('smart_tools.pill_tracker'), icon: 'fas fa-pills', group: 'care', component: <PillTracker /> },
    { id: 'doctor', name: t('smart_tools.doctor_appointments'), icon: 'fas fa-stethoscope', group: 'care', component: <DoctorAppointments /> },
    { id: 'insulin', name: t('smart_tools.insulin_rotator'), icon: 'fas fa-syringe', group: 'care', component: <InsulinRotator /> },
    { id: 'foot', name: t('smart_tools.foot_diary'), icon: 'fas fa-shoe-prints', group: 'monitoring', component: <FootDiary /> },
    { id: 'labs', name: t('smart_tools.lab_results'), icon: 'fas fa-flask', group: 'monitoring', component: <LabResults /> },
  ];

  const filtered = searchTerm
    ? tools.filter((tool) => tool.name.toLowerCase().includes(searchTerm.toLowerCase()))
    : tools;

  const activeTool = tools.find((t2) => t2.id === activeItem);

  if (activeTool) {
    return (
      <div>
        <button
          onClick={() => setActiveItem(null)}
          className="flex items-center gap-2 text-sm mb-4 py-1 px-2 rounded-lg transition-all"
          style={{ color: 'var(--text-tertiary)' }}
        >
          <i className={`fas ${isRTL ? 'fa-arrow-right' : 'fa-arrow-left'} text-xs`} />
          {t('smart_tools.back_to_tools')}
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

  const groups: { key: MedicalTool['group']; label: string }[] = [
    { key: 'care', label: t('smart_tools.group_care') },
    { key: 'monitoring', label: t('smart_tools.group_monitoring') },
    { key: 'data', label: t('smart_tools.group_data') },
  ];

  return (
    <div dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="text-center mb-5 sm:mb-6">
        <div className="text-xs font-semibold tracking-wide uppercase mb-1.5" style={{ color: 'var(--text-tertiary)' }}>
          {t('nav.medical')}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
          {t('smart_tools.title')}
        </h1>
        <p className="text-sm mt-1.5" style={{ color: 'var(--text-tertiary)' }}>
          {t('smart_tools.subtitle')}
        </p>
      </div>

      <div className="relative mb-7 max-w-md mx-auto">
        <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-sm" style={{ color: 'var(--text-muted)' }} />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={t('smart_tools.search_placeholder')}
          className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl"
        />
      </div>

      {searchTerm ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {filtered.map((tool) => (
            <ToolCard key={tool.id} tool={tool} onClick={() => setActiveItem(tool.id)} />
          ))}
          {filtered.length === 0 && (
            <div className="col-span-full text-center py-10" style={{ color: 'var(--text-muted)' }}>
              {t('smart_tools.no_tools_found')}
            </div>
          )}
        </div>
      ) : (
        groups.map((group) => {
          const groupTools = tools.filter((tl) => tl.group === group.key);
          return (
            <div key={group.key} className="mb-8">
              <h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-secondary)' }}>{group.label}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {groupTools.map((tool) => (
                  <ToolCard key={tool.id} tool={tool} onClick={() => setActiveItem(tool.id)} />
                ))}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

function ToolCard({ tool, onClick }: { tool: MedicalTool; onClick: () => void }) {
  return (
    <motion.button
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      onClick={onClick}
      className="bodymap-chip flex flex-col items-center text-center gap-2 p-4"
    >
      <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ background: 'var(--bg-tertiary)' }}>
        <i className={tool.icon} style={{ color: 'var(--text-secondary)', fontSize: 18 }} />
      </div>
      <span className="text-[13px] font-medium leading-tight" style={{ color: 'var(--text-primary)' }}>{tool.name}</span>
    </motion.button>
  );
}
