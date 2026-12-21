import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AIConversation } from './aiUtils';

interface AIChatSidebarProps {
  conversations: AIConversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export default function AIChatSidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  onClose,
}: AIChatSidebarProps) {
  const { t } = useTranslation();
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const handleDelete = (id: string) => {
    if (deleteConfirm === id) {
      onDelete(id);
      setDeleteConfirm(null);
    } else {
      setDeleteConfirm(id);
    }
  };

  return (
    <div className="w-64 flex flex-col h-full" style={{ background: 'var(--surface)' }}>
      <div className="p-4 border-b flex justify-between items-center" style={{ borderColor: 'var(--border-light)' }}>
        <h2 className="font-semibold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
          <i className="fas fa-robot" style={{ color: 'var(--accent)' }}></i>
          {t('ai.title')}
        </h2>
        <button
          onClick={onClose}
          className="p-1 hover:opacity-70 transition lg:hidden"
          style={{ color: 'var(--text-muted)' }}
        >
          <i className="fas fa-times"></i>
        </button>
      </div>

      <button
        onClick={onNew}
        className="mx-4 mt-4 px-4 py-2 rounded-lg transition flex items-center justify-center gap-2"
        style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
      >
        <i className="fas fa-plus"></i> {t('ai.new_chat')}
      </button>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {conversations.length === 0 ? (
          <div className="text-center text-sm mt-8" style={{ color: 'var(--text-muted)' }}>
            {t('ai.no_conversations')}
          </div>
        ) : (
          conversations.map((conv) => (
            <div
              key={conv.id}
              className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition group ${
                activeId === conv.id
                  ? 'bg-primary-50 dark:bg-primary-950/30 text-primary-700 dark:text-primary-300'
                  : ''
              }`}
              style={activeId === conv.id
                ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--text-secondary)' }
              }
              onClick={() => onSelect(conv.id)}
            >
              <span className="truncate text-sm flex-1">
                {conv.title}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); handleDelete(conv.id); }}
                className={`transition ${deleteConfirm === conv.id ? '' : 'opacity-0 group-hover:opacity-100'}`}
                style={{ color: deleteConfirm === conv.id ? 'var(--status-bad-solid)' : 'var(--text-muted)' }}
              >
                <i className="fas fa-trash-alt"></i>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}