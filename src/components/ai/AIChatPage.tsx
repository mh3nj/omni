import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import AIChatSidebar from './AIChatSidebar';
import AIChatWindow from './AIChatWindow';
import type { AIConversation } from './aiUtils';
import { createConversation, loadChats, loadSettings, saveChats } from './aiUtils';

export default function AIChatPage() {
  const { t } = useTranslation();
  const [conversations, setConversations] = useState<AIConversation[]>(() => loadChats());
  const [activeId, setActiveId] = useState<string | null>(() => {
    const saved = loadChats();
    return saved.length > 0 ? saved[0].id : null;
  });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (conversations.length > 0) {
      saveChats(conversations);
    }
  }, [conversations]);

  const activeConversation = conversations.find(c => c.id === activeId) || null;

  const handleNewChat = () => {
    const settings = loadSettings();
    const newConv = createConversation(settings.defaultProvider);
    setConversations([newConv, ...conversations]);
    setActiveId(newConv.id);
    if (isMobile) setSidebarOpen(false);
  };

  const handleSelect = (id: string) => {
    setActiveId(id);
    if (isMobile) setSidebarOpen(false);
  };

  const handleUpdate = (updated: AIConversation) => {
    setConversations(prev => prev.map(c => c.id === updated.id ? updated : c));
  };

  const handleDelete = (id: string) => {
    const next = conversations.filter(c => c.id !== id);
    setConversations(next);
    if (activeId === id) {
      setActiveId(next.length > 0 ? next[0].id : null);
    }
  };

  return (
    <div className="rounded-2xl overflow-hidden" style={{ height: 'calc(100vh - 220px)', minHeight: '400px', background: 'var(--surface)', border: '1px solid var(--border-light)', boxShadow: 'var(--shadow-md)' }}>
      <div className="flex h-full relative">
        {/* Sidebar — always visible on desktop, slide-in on mobile */}
        <div
          className={`
            ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
            ${isMobile ? 'absolute inset-y-0 left-0 z-20' : 'relative z-10'}
            transition-transform duration-200 ease-in-out
          `}
          style={{
            width: isMobile ? '280px' : '256px',
            flexShrink: 0,
            background: 'var(--surface)',
            borderRight: '1px solid var(--border-light)',
          }}
        >
          <AIChatSidebar
            conversations={conversations}
            activeId={activeId}
            onSelect={handleSelect}
            onNew={handleNewChat}
            onDelete={handleDelete}
            onClose={() => setSidebarOpen(false)}
          />
        </div>

        {/* Mobile overlay */}
        {isMobile && sidebarOpen && (
          <div
            className="absolute inset-0 z-10 bg-black/40"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Main chat area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Toolbar bar — shows on all sizes for consistency */}
          <div className="flex items-center gap-2 px-3 py-2 border-b shrink-0" style={{ borderColor: 'var(--border-light)', background: 'var(--surface)' }}>
            <button
              onClick={() => setSidebarOpen(v => !v)}
              className="p-1.5 rounded-lg transition shrink-0"
              style={{ color: 'var(--text-secondary)' }}
              title={t('ai.toggle_sidebar')}
            >
              <i className="fas fa-bars text-sm" />
            </button>
            <span className="font-medium truncate text-sm" style={{ color: 'var(--text-primary)' }}>
              {activeConversation ? activeConversation.title : t('ai.title')}
            </span>
          </div>

          {activeConversation ? (
            <AIChatWindow
              key={activeConversation.id}
              conversation={activeConversation}
              onUpdate={handleUpdate}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8" style={{ color: 'var(--text-muted)' }}>
              <i className="fas fa-comment-dots text-5xl mb-4 opacity-30" />
              <p className="text-center">{t('ai.no_conversation_selected')}</p>
              <button
                onClick={handleNewChat}
                className="mt-4 px-5 py-2.5 rounded-lg transition font-medium text-sm"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                <i className="fas fa-plus mr-2" />{t('ai.new_chat')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
