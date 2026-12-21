import { motion } from 'framer-motion';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import AIChatPage from './ai/AIChatPage';
import CloudBackup from './smart/CloudBackup';
import LocalBackupManager from './smart/LocalBackup';
import NotificationCenter from './smart/NotificationCenter';
import SmartAlerts from './smart/SmartAlerts';
import VoiceLog from './smart/VoiceLog';

interface ExtraItem {
  id: string;
  name: string;
  icon: string;
  group: 'ai' | 'data' | 'monitoring';
  component: React.ReactNode;
}

export default function ExtraTools() {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [activeItem, setActiveItem] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const items: ExtraItem[] = [
    { id: 'ai', name: t('smart_tools.ai_assistant'), icon: 'fas fa-robot', group: 'ai', component: <AIChatPage /> },
    { id: 'voice', name: t('smart_tools.voice_log'), icon: 'fas fa-microphone', group: 'monitoring', component: <VoiceLog /> },
    { id: 'reminders', name: t('smart_tools.reminders'), icon: 'fas fa-bell', group: 'monitoring', component: <NotificationCenter /> },
    { id: 'alerts', name: t('smart_tools.smart_alerts'), icon: 'fas fa-shield-halved', group: 'monitoring', component: <SmartAlerts /> },
    { id: 'localbackup', name: t('smart_tools.local_backup'), icon: 'fas fa-database', group: 'data', component: <LocalBackupManager /> },
    { id: 'cloud', name: t('smart_tools.cloud_backup'), icon: 'fas fa-cloud-arrow-up', group: 'data', component: <CloudBackup /> },
  ];

  const filtered = searchTerm
    ? items.filter((item) => item.name.toLowerCase().includes(searchTerm.toLowerCase()))
    : items;

  const activeTool = items.find((i) => i.id === activeItem);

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

  const groups: { key: ExtraItem['group']; label: string }[] = [
    { key: 'ai', label: t('extra.group_ai') },
    { key: 'monitoring', label: t('extra.group_monitoring') },
    { key: 'data', label: t('extra.group_data') },
  ];

  return (
    <div dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="text-center mb-5 sm:mb-6">
        <div className="text-xs font-semibold tracking-wide uppercase mb-1.5" style={{ color: 'var(--text-tertiary)' }}>
          {t('nav.extra')}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
          {t('extra.title')}
        </h1>
        <p className="text-sm mt-1.5" style={{ color: 'var(--text-tertiary)' }}>
          {t('extra.subtitle')}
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
          {filtered.map((item) => (
            <ExtraCard key={item.id} item={item} onClick={() => setActiveItem(item.id)} />
          ))}
          {filtered.length === 0 && (
            <div className="col-span-full text-center py-10" style={{ color: 'var(--text-muted)' }}>
              {t('smart_tools.no_tools_found')}
            </div>
          )}
        </div>
      ) : (
        groups.map((group) => {
          const groupItems = items.filter((i) => i.group === group.key);
          return (
            <div key={group.key} className="mb-8">
              <h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-secondary)' }}>{group.label}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {groupItems.map((item) => (
                  <ExtraCard key={item.id} item={item} onClick={() => setActiveItem(item.id)} />
                ))}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

function ExtraCard({ item, onClick }: { item: ExtraItem; onClick: () => void }) {
  return (
    <motion.button
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      onClick={onClick}
      className="bodymap-chip flex flex-col items-center text-center gap-2 p-4"
    >
      <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ background: 'var(--bg-tertiary)' }}>
        <i className={item.icon} style={{ color: 'var(--text-secondary)', fontSize: 18 }} />
      </div>
      <span className="text-[13px] font-medium leading-tight" style={{ color: 'var(--text-primary)' }}>{item.name}</span>
    </motion.button>
  );
}
