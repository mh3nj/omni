import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { omniCore } from '../utils/omniCore';
import type { OmniBacklink, OmniNote, OmniTask } from '../utils/omniCore';
import TemplateEditor from './TemplateEditor';

type Tab = 'notes' | 'tasks' | 'templates';

interface LinkCandidate {
  kind: 'note' | 'task';
  id: string;
  title: string;
}

export default function NotesTasks() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('notes');
  const [notes, setNotes] = useState<OmniNote[]>([]);
  const [tasks, setTasks] = useState<OmniTask[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [aiReadable, setAiReadable] = useState(false);
  const [backlinks, setBacklinks] = useState<OmniBacklink[]>([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [picker, setPicker] = useState<{ open: boolean; query: string; start: number; end: number }>({
    open: false,
    query: '',
    start: 0,
    end: 0,
  });
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const refreshLists = useCallback(async () => {
    const [noteList, taskList] = await Promise.all([omniCore.notes.list(), omniCore.tasks.list()]);
    setNotes(noteList);
    setTasks(taskList);
    return { noteList, taskList };
  }, []);

  const loadBacklinks = useCallback(async (id: string) => {
    const links = await omniCore.links.backlinks('note', id);
    setBacklinks(links);
  }, []);

  useEffect(() => {
    refreshLists().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [refreshLists]);

  const selectedNote = useMemo(() => notes.find((n) => n.id === selectedId) ?? null, [notes, selectedId]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => n.title.toLowerCase().includes(q) || n.bodyMd.toLowerCase().includes(q));
  }, [notes, search]);

  const openNote = useCallback(
    async (note: OmniNote) => {
      setSelectedId(note.id);
      setTitle(note.title);
      setBody(note.bodyMd);
      setAiReadable(note.aiReadable);
      setSaved(false);
      setError(null);
      setPicker({ open: false, query: '', start: 0, end: 0 });
      await loadBacklinks(note.id);
    },
    [loadBacklinks]
  );

  useEffect(() => {
    const onOpenTab = (evt: Event) => {
      const detail = (evt as CustomEvent<{ tab?: Tab }>).detail;
      if (detail?.tab) setTab(detail.tab);
    };
    const onOpenNote = (evt: Event) => {
      const id = (evt as CustomEvent<{ id?: string }>).detail?.id;
      if (!id) return;
      refreshLists()
        .then(({ noteList }) => {
          const target = noteList.find((n) => n.id === id);
          if (target) {
            setTab('notes');
            return openNote(target);
          }
          return undefined;
        })
        .catch(() => {});
    };
    window.addEventListener('omni:open-tab', onOpenTab);
    window.addEventListener('omni:open-note', onOpenNote);
    return () => {
      window.removeEventListener('omni:open-tab', onOpenTab);
      window.removeEventListener('omni:open-note', onOpenNote);
    };
  }, [refreshLists, openNote]);

  const handleCreateNote = async () => {
    try {
      const note = await omniCore.notes.create({ title: t('notes.untitled'), aiReadable: false });
      await refreshLists();
      await openNote(note);
      setTab('notes');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveNote = async () => {
    if (!selectedId) return;
    try {
      const updated = await omniCore.notes.update(selectedId, {
        title,
        bodyMd: body,
        aiReadable,
      });
      await refreshLists();
      await loadBacklinks(updated.id);
      setSaved(true);
      setError(null);
      window.setTimeout(() => setSaved(false), 1800);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleToggleAi = async (value: boolean) => {
    setAiReadable(value);
    if (!selectedId) return;
    try {
      await omniCore.notes.update(selectedId, { aiReadable: value });
      await refreshLists();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDeleteNote = async () => {
    if (!selectedId) return;
    try {
      await omniCore.notes.remove(selectedId);
      setSelectedId(null);
      setTitle('');
      setBody('');
      setBacklinks([]);
      await refreshLists();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const pickerCandidates: LinkCandidate[] = useMemo(() => {
    const q = picker.query.trim().toLowerCase();
    const all: LinkCandidate[] = [
      ...notes.filter((n) => n.id !== selectedId).map((n) => ({ kind: 'note' as const, id: n.id, title: n.title })),
      ...tasks.map((task) => ({ kind: 'task' as const, id: task.id, title: task.title })),
    ];
    return all.filter((c) => !q || c.title.toLowerCase().includes(q)).slice(0, 8);
  }, [notes, tasks, selectedId, picker.query]);

  const detectPicker = (text: string, cursor: number) => {
    const before = text.slice(0, cursor);
    const open = before.lastIndexOf('[[');
    if (open < 0) {
      setPicker({ open: false, query: '', start: 0, end: 0 });
      return;
    }
    const between = before.slice(open + 2);
    if (between.includes(']]') || between.includes('\n') || between.includes('[')) {
      setPicker({ open: false, query: '', start: 0, end: 0 });
      return;
    }
    setPicker({ open: true, query: between, start: open, end: cursor });
  };

  const insertLink = (candidate: LinkCandidate) => {
    const token =
      candidate.kind === 'note' ? `[[${candidate.title}]]` : `[[task:${candidate.id}|${candidate.title}]]`;
    const next = body.slice(0, picker.start) + token + body.slice(picker.end);
    setBody(next);
    setPicker({ open: false, query: '', start: 0, end: 0 });
    window.requestAnimationFrame(() => {
      const el = bodyRef.current;
      if (!el) return;
      const pos = picker.start + token.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const handleBodyKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!picker.open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setPicker({ open: false, query: '', start: 0, end: 0 });
    } else if (e.key === 'Enter' && pickerCandidates.length > 0) {
      e.preventDefault();
      insertLink(pickerCandidates[0]);
    }
  };

  const handleAddTask = async () => {
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;
    try {
      await omniCore.tasks.create({ title: trimmed, aiReadable: false });
      setNewTaskTitle('');
      await refreshLists();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleTaskStatus = async (task: OmniTask, status: OmniTask['status']) => {
    try {
      await omniCore.tasks.setStatus(task.id, status);
      await refreshLists();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleTaskAi = async (task: OmniTask, value: boolean) => {
    try {
      await omniCore.tasks.update(task.id, { aiReadable: value });
      await refreshLists();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleTaskDelete = async (task: OmniTask) => {
    try {
      await omniCore.tasks.remove(task.id);
      await refreshLists();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const cardStyle = { background: 'var(--surface)', borderColor: 'var(--border-light)' } as const;
  const cardClass = 'rounded-2xl border p-4 sm:p-5';

  return (
    <div className="space-y-4">
      <div className="text-center mb-2">
        <div className="text-xs font-semibold tracking-wide uppercase mb-1" style={{ color: 'var(--text-tertiary)' }}>
          {t('nav.notes_tasks')}
        </div>
      </div>

      <div className="flex items-center justify-center gap-2">
        {(['notes', 'tasks', 'templates'] as Tab[]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className="px-4 py-1.5 rounded-lg text-sm font-semibold transition-all"
            style={{
              background: tab === id ? 'var(--accent)' : 'var(--bg-tertiary)',
              color: tab === id ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            <i
              className={`fas ${
                id === 'notes' ? 'fa-note-sticky' : id === 'tasks' ? 'fa-list-check' : 'fa-layer-group'
              } mr-1.5`}
            />
            {id === 'templates' ? t('templates.title') : t(`nav.${id}`)}
          </button>
        ))}
      </div>

      {error && (
        <div className="text-sm rounded-xl px-3 py-2" style={{ background: 'var(--bg-tertiary)', color: 'var(--status-bad, #dc2626)' }}>
          {error}
        </div>
      )}

      {tab === 'notes' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Notes list */}
          <div className={cardClass} style={cardStyle}>
            <div className="flex items-center gap-2 mb-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('notes.search')}
                className="flex-1 min-w-0 rounded-lg px-3 py-2 text-sm border"
                style={{ background: 'var(--bg-tertiary)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
              />
              <button
                type="button"
                onClick={handleCreateNote}
                className="shrink-0 rounded-lg px-3 py-2 text-sm font-semibold"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
                title={t('notes.new')}
                aria-label={t('notes.new')}
              >
                <i className="fas fa-plus" />
              </button>
            </div>
            {filteredNotes.length === 0 ? (
              <p className="text-sm text-center py-6" style={{ color: 'var(--text-tertiary)' }}>{t('notes.empty')}</p>
            ) : (
              <ul className="space-y-1.5">
                {filteredNotes.map((note) => (
                  <li key={note.id}>
                    <button
                      type="button"
                      onClick={() => openNote(note)}
                      className="w-full text-left rounded-lg px-3 py-2 text-sm transition-all"
                      style={{
                        background: note.id === selectedId ? 'var(--bg-tertiary)' : 'transparent',
                        color: 'var(--text-primary)',
                        border: `1px solid ${note.id === selectedId ? 'var(--accent)' : 'transparent'}`,
                      }}
                    >
                      <div className="font-semibold truncate">{note.title}</div>
                      <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                        {new Date(note.updatedAt).toLocaleDateString()}
                        {note.aiReadable ? ' · AI' : ''}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Editor */}
          <div className={`${cardClass} md:col-span-2`} style={cardStyle}>
            {!selectedNote ? (
              <div className="text-center py-10">
                <p className="text-sm mb-3" style={{ color: 'var(--text-tertiary)' }}>{t('notes.empty')}</p>
                <button
                  type="button"
                  onClick={handleCreateNote}
                  className="rounded-lg px-4 py-2 text-sm font-semibold"
                  style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
                >
                  {t('notes.new')}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('notes.title_placeholder')}
                  aria-label={t('notes.title_placeholder')}
                  className="w-full rounded-lg px-3 py-2 text-base font-semibold border"
                  style={{ background: 'var(--bg-tertiary)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
                />
                <div className="relative">
                  <textarea
                    ref={bodyRef}
                    value={body}
                    onChange={(e) => {
                      const text = e.target.value;
                      setBody(text);
                      detectPicker(text, e.target.selectionStart ?? text.length);
                    }}
                    onKeyDown={handleBodyKeyDown}
                    onClick={(e) => detectPicker(body, e.currentTarget.selectionStart ?? 0)}
                    placeholder={t('notes.body_placeholder')}
                    aria-label={t('notes.body_placeholder')}
                    rows={9}
                    className="w-full rounded-lg px-3 py-2 text-sm border leading-relaxed resize-y"
                    style={{ background: 'var(--bg-tertiary)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
                  />
                  {picker.open && pickerCandidates.length > 0 && (
                    <div
                      className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto rounded-xl border shadow-lg p-1.5"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border-light)' }}
                      role="listbox"
                      aria-label={t('notes.link_pick')}
                    >
                      <div className="text-[11px] font-semibold uppercase px-2 py-1" style={{ color: 'var(--text-tertiary)' }}>
                        {t('notes.link_pick')}
                      </div>
                      {pickerCandidates.map((cand) => (
                        <button
                          key={`${cand.kind}-${cand.id}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertLink(cand);
                          }}
                          className="w-full flex items-center gap-2 text-left rounded-lg px-2 py-1.5 text-sm hover:opacity-80"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          <i
                            className={`fas ${cand.kind === 'note' ? 'fa-note-sticky' : 'fa-list-check'} text-xs`}
                            style={{ color: 'var(--accent)' }}
                          />
                          <span className="truncate">{cand.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <label className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={aiReadable}
                    onChange={(e) => handleToggleAi(e.target.checked)}
                  />
                  {t('notes.ai_readable')}
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleSaveNote}
                    className="rounded-lg px-4 py-2 text-sm font-semibold"
                    style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
                  >
                    <i className="fas fa-floppy-disk mr-1.5" />
                    {t('common.save')}
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteNote}
                    className="rounded-lg px-3 py-2 text-sm font-semibold"
                    style={{ background: 'var(--bg-tertiary)', color: 'var(--status-bad, #dc2626)' }}
                  >
                    <i className="fas fa-trash mr-1.5" />
                    {t('common.delete')}
                  </button>
                  {saved && (
                    <span className="text-xs font-semibold" style={{ color: 'var(--status-good-solid, #16a34a)' }}>
                      <i className="fas fa-check mr-1" />
                      {t('notes.saved')}
                    </span>
                  )}
                </div>

                {/* Backlinks */}
                <div className="pt-3 border-t" style={{ borderColor: 'var(--border-light)' }}>
                  <div className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-tertiary)' }}>
                    <i className="fas fa-link mr-1.5" />
                    {t('notes.backlinks')} ({backlinks.length})
                  </div>
                  {backlinks.length === 0 ? (
                    <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>—</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {backlinks.map((link, idx) => (
                        <li key={`${link.sourceId}-${link.lineNo}-${idx}`}>
                          <button
                            type="button"
                            onClick={() => {
                              const target = notes.find((n) => n.id === link.sourceId);
                              if (target) openNote(target);
                            }}
                            className="w-full text-left rounded-lg px-3 py-2"
                            style={{ background: 'var(--bg-tertiary)' }}
                          >
                            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {link.sourceType === 'task' ? <i className="fas fa-list-check mr-1.5 text-xs" /> : <i className="fas fa-note-sticky mr-1.5 text-xs" />}
                              {link.sourceTitle}
                            </div>
                            <div className="text-xs mt-0.5 break-words" style={{ color: 'var(--text-secondary)' }}>
                              {link.snippet}
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Tasks */
        <div className={`${cardClass} max-w-3xl mx-auto`} style={cardStyle}>
          <div className="flex items-center gap-2 mb-4">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddTask();
                }
              }}
              placeholder={t('tasks.add_placeholder')}
              aria-label={t('tasks.add_placeholder')}
              className="flex-1 min-w-0 rounded-lg px-3 py-2 text-sm border"
              style={{ background: 'var(--bg-tertiary)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
            />
            <button
              type="button"
              onClick={handleAddTask}
              className="shrink-0 rounded-lg px-4 py-2 text-sm font-semibold"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              aria-label={t('tasks.new')}
              title={t('tasks.new')}
            >
              <i className="fas fa-plus" />
            </button>
          </div>
          {tasks.length === 0 ? (
            <p className="text-sm text-center py-6" style={{ color: 'var(--text-tertiary)' }}>{t('tasks.empty')}</p>
          ) : (
            <ul className="space-y-2">
              {tasks.map((task) => (
                <li
                  key={task.id}
                  className="rounded-xl px-3 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2"
                  style={{ background: 'var(--bg-tertiary)' }}
                >
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-sm font-semibold break-words ${task.status === 'done' ? 'line-through' : ''}`}
                      style={{ color: task.status === 'done' ? 'var(--text-tertiary)' : 'var(--text-primary)' }}
                    >
                      {task.title}
                    </div>
                    <label className="flex items-center gap-1.5 text-xs mt-1 cursor-pointer" style={{ color: 'var(--text-tertiary)' }}>
                      <input
                        type="checkbox"
                        checked={task.aiReadable}
                        onChange={(e) => handleTaskAi(task, e.target.checked)}
                      />
                      {t('tasks.ai_readable')}
                    </label>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={task.status}
                      onChange={(e) => handleTaskStatus(task, e.target.value as OmniTask['status'])}
                      aria-label={t('tasks.title')}
                      className="rounded-lg px-2 py-1.5 text-xs border"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border-light)', color: 'var(--text-primary)' }}
                    >
                      <option value="todo">{t('tasks.status_todo')}</option>
                      <option value="doing">{t('tasks.status_doing')}</option>
                      <option value="done">{t('tasks.status_done')}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleTaskDelete(task)}
                      className="rounded-lg px-2 py-1.5 text-xs"
                      style={{ color: 'var(--status-bad, #dc2626)' }}
                      aria-label={t('common.delete')}
                      title={t('common.delete')}
                    >
                      <i className="fas fa-trash" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === 'templates' && <TemplateEditor />}
    </div>
  );
}
