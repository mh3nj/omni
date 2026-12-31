import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { omniCore } from '../utils/omniCore';
import type { OmniCommandConfig, OmniLogTemplate, OmniNote, OmniTask } from '../utils/omniCore';

type ViewId = 'home' | 'body' | 'notes' | 'synergy' | 'lifestyle' | 'medical' | 'extra' | 'dev';

interface PaletteCommand {
  id: string;
  group: 'views' | 'actions' | 'notes' | 'tasks' | 'templates';
  label: string;
  hint?: string;
  icon: string;
  keywords?: string;
  run: () => void;
}

interface FrecencyEntry {
  count: number;
  last: number;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (view: ViewId) => void;
  onOpenSettings: () => void;
  onOpenThemeStudio: () => void;
  onOpenQuickLog: () => void;
}

const FRECENCY_KEY = 'omni_palette_frecency_v1';

const VIEWS: { id: ViewId; labelKey: string; icon: string }[] = [
  { id: 'home', labelKey: 'nav.home', icon: 'fa-house' },
  { id: 'body', labelKey: 'nav.body', icon: 'fa-person' },
  { id: 'notes', labelKey: 'nav.notes_tasks', icon: 'fa-list-check' },
  { id: 'synergy', labelKey: 'nav.synergy', icon: 'fa-network-wired' },
  { id: 'lifestyle', labelKey: 'nav.lifestyle', icon: 'fa-leaf' },
  { id: 'medical', labelKey: 'nav.medical', icon: 'fa-stethoscope' },
  { id: 'extra', labelKey: 'nav.extra', icon: 'fa-ellipsis' },
  { id: 'dev', labelKey: 'nav.dev', icon: 'fa-code' },
];

function loadFrecency(): Record<string, FrecencyEntry> {
  try {
    const raw = localStorage.getItem(FRECENCY_KEY);
    return raw ? (JSON.parse(raw) as Record<string, FrecencyEntry>) : {};
  } catch {
    return {};
  }
}

function saveFrecency(map: Record<string, FrecencyEntry>): void {
  try {
    localStorage.setItem(FRECENCY_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors.
  }
}

/** Subsequence fuzzy score. Higher is better. Returns -1 when no match. */
function fuzzyScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  const t = text.toLowerCase();
  if (!q) return 1;
  if (!t) return -1;
  const direct = t.indexOf(q);
  if (direct >= 0) {
    let score = 100 - direct;
    if (direct === 0) score += 40;
    if (t === q) score += 60;
    return score;
  }
  let qi = 0;
  let score = 0;
  let streak = 0;
  let lastIndex = -1;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) {
      qi++;
      if (lastIndex === i - 1) streak++;
      else streak = 1;
      score += 4 + streak * 3;
      lastIndex = i;
    }
  }
  if (qi < q.length) return -1;
  return score;
}

function frecencyBonus(entry: FrecencyEntry | undefined): number {
  if (!entry) return 0;
  const ageDays = (Date.now() - entry.last) / 86400000;
  const recency = ageDays < 1 ? 3 : ageDays < 7 ? 2 : ageDays < 30 ? 1 : 0.2;
  return Math.min(60, entry.count * 4) * recency;
}

function slug(text: string): string {
  return text.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export default function CommandPalette({
  isOpen,
  onClose,
  onNavigate,
  onOpenSettings,
  onOpenThemeStudio,
  onOpenQuickLog,
}: CommandPaletteProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [notes, setNotes] = useState<OmniNote[]>([]);
  const [tasks, setTasks] = useState<OmniTask[]>([]);
  const [templates, setTemplates] = useState<OmniLogTemplate[]>([]);
  const [configs, setConfigs] = useState<Record<string, OmniCommandConfig>>({});
  const [customizing, setCustomizing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [editAlias, setEditAlias] = useState('');
  const [editHotkey, setEditHotkey] = useState('');
  const [editPinned, setEditPinned] = useState('');
  const [editEnabled, setEditEnabled] = useState(true);
  const [editMacro, setEditMacro] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const refreshCommands = useCallback(async () => {
    const list = await omniCore.commands.list();
    const map: Record<string, OmniCommandConfig> = {};
    for (const cfg of list) map[cfg.commandId] = cfg;
    setConfigs(map);
    return map;
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelected(0);
    setCustomizing(false);
    setMessage(null);
    window.setTimeout(() => inputRef.current?.focus(), 30);
    Promise.all([
      omniCore.notes.list(),
      omniCore.tasks.list(),
      omniCore.templates.list(),
      refreshCommands(),
    ])
      .then(([noteList, taskList, templateList]) => {
        setNotes(noteList);
        setTasks(taskList);
        setTemplates(templateList);
      })
      .catch(() => {
        // Palette still works with routes and actions when core is unreachable.
      });
  }, [isOpen, refreshCommands]);

  const baseCommands = useMemo<PaletteCommand[]>(() => {
    const viewCmds: PaletteCommand[] = VIEWS.map((v) => ({
      id: `view:${v.id}`,
      group: 'views',
      label: t(v.labelKey),
      icon: v.icon,
      keywords: `view navigate go ${v.id}`,
      run: () => onNavigate(v.id),
    }));
    const actionCmds: PaletteCommand[] = [
      {
        id: 'action:quicklog',
        group: 'actions',
        label: t('quick_log.title'),
        hint: 'Ctrl+Shift+O',
        icon: 'fa-bolt',
        keywords: 'quick log add entry',
        run: onOpenQuickLog,
      },
      {
        id: 'action:settings',
        group: 'actions',
        label: t('nav.settings'),
        icon: 'fa-gear',
        keywords: 'settings preferences configure',
        run: onOpenSettings,
      },
      {
        id: 'action:theme',
        group: 'actions',
        label: t('theme_studio.title'),
        icon: 'fa-palette',
        keywords: 'theme studio colors appearance',
        run: onOpenThemeStudio,
      },
    ];
    const noteCmds: PaletteCommand[] = notes.map((n) => ({
      id: `note:${n.id}`,
      group: 'notes',
      label: n.title,
      icon: 'fa-note-sticky',
      keywords: `${n.title} ${n.bodyMd.slice(0, 120)} note`,
      run: () => {
        onNavigate('notes');
        window.dispatchEvent(new CustomEvent('omni:open-note', { detail: { id: n.id } }));
      },
    }));
    const taskCmds: PaletteCommand[] = tasks.map((task) => ({
      id: `task:${task.id}`,
      group: 'tasks',
      label: task.title,
      icon: 'fa-list-check',
      keywords: `${task.title} ${task.status} task todo`,
      run: () => {
        onNavigate('notes');
        window.dispatchEvent(new CustomEvent('omni:open-tab', { detail: { tab: 'tasks' } }));
      },
    }));
    const templateCmds: PaletteCommand[] = templates.map((tpl) => ({
      id: `template:${tpl.id}`,
      group: 'templates',
      label: tpl.name,
      icon: tpl.icon ? tpl.icon.replace(/^fa-/, 'fa-') : 'fa-layer-group',
      keywords: `${tpl.name} template form`,
      run: () => {
        onNavigate('notes');
        window.dispatchEvent(new CustomEvent('omni:open-tab', { detail: { tab: 'templates' } }));
        window.dispatchEvent(new CustomEvent('omni:open-template', { detail: { id: tpl.id } }));
      },
    }));
    return [...viewCmds, ...actionCmds, ...noteCmds, ...taskCmds, ...templateCmds];
  }, [notes, tasks, templates, onNavigate, onOpenQuickLog, onOpenSettings, onOpenThemeStudio, t]);

  const ranked = useMemo(() => {
    const frecency = loadFrecency();
    const q = query.trim();
    const matches: { cmd: PaletteCommand; score: number; pinned: number | null }[] = [];
    for (const cmd of baseCommands) {
      const cfg = configs[cmd.id];
      if (cfg && cfg.enabled === false) continue;
      const label = cfg?.alias ? `${cfg.alias} ${cmd.label}` : cmd.label;
      const score = q ? fuzzyScore(q, `${label} ${cmd.keywords ?? ''}`) : 1;
      if (score < 0) continue;
      const macroWeight = cfg?.macroSteps && cfg.macroSteps.length > 0 ? 5 : 0;
      matches.push({
        cmd: { ...cmd, label: cfg?.alias || cmd.label, hint: cfg?.hotkey || cmd.hint },
        score: score + frecencyBonus(frecency[cmd.id]) + macroWeight,
        pinned: cfg?.pinnedOrder ?? null,
      });
    }
    matches.sort((a, b) => {
      if (a.pinned !== null && b.pinned !== null && a.pinned !== b.pinned) return a.pinned - b.pinned;
      if (a.pinned !== null && b.pinned === null) return -1;
      if (a.pinned === null && b.pinned !== null) return 1;
      if (b.score !== a.score) return b.score - a.score;
      return a.cmd.label.localeCompare(b.cmd.label);
    });
    return matches.map((m) => m.cmd);
  }, [baseCommands, configs, query]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  const execute = useCallback(
    (cmd: PaletteCommand) => {
      const key = cmd.id;
      const frecency = loadFrecency();
      const prev = frecency[key] || { count: 0, last: 0 };
      frecency[key] = { count: prev.count + 1, last: Date.now() };
      saveFrecency(frecency);

      const cfg = configs[key];
      const steps = Array.isArray(cfg?.macroSteps) ? cfg.macroSteps : [];
      if (steps.length > 0) {
        const stepIds = steps
          .map((step) => (typeof step === 'string' ? step : (step as { commandId?: string })?.commandId))
          .filter((id): id is string => typeof id === 'string' && id.length > 0);
        for (const stepId of stepIds) {
          const target = baseCommands.find((c) => c.id === stepId);
          if (target && stepId !== key) target.run();
        }
      } else {
        cmd.run();
      }
      onClose();
    },
    [baseCommands, configs, onClose]
  );

  const selectedCmd = ranked[selected] || null;

  useEffect(() => {
    if (!customizing || !selectedCmd) return;
    const cfg = configs[selectedCmd.id];
    setEditAlias(cfg?.alias ?? '');
    setEditHotkey(cfg?.hotkey ?? '');
    setEditPinned(cfg?.pinnedOrder !== null && cfg?.pinnedOrder !== undefined ? String(cfg.pinnedOrder) : '');
    setEditEnabled(cfg?.enabled !== false);
    setEditMacro(
      (cfg?.macroSteps ?? [])
        .map((step) => (typeof step === 'string' ? step : (step as { commandId?: string })?.commandId || ''))
        .filter(Boolean)
        .join(', ')
    );
  }, [customizing, selectedCmd, configs]);

  const handleSaveConfig = async () => {
    if (!selectedCmd) return;
    const existing = configs[selectedCmd.id];
    const pinned = editPinned.trim() === '' ? null : Number(editPinned);
    const macroSteps = editMacro
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((commandId) => ({ commandId }));
    try {
      await omniCore.commands.save({
        id: existing?.id || '',
        commandId: selectedCmd.id,
        alias: editAlias.trim() || null,
        hotkey: editHotkey.trim() || null,
        pinnedOrder: pinned !== null && Number.isFinite(pinned) ? pinned : null,
        macroSteps,
        enabled: editEnabled,
      });
      await refreshCommands();
      setMessage(t('palette.customization_saved'));
      window.setTimeout(() => setMessage(null), 1800);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const handleResetConfig = async () => {
    if (!selectedCmd) return;
    try {
      await omniCore.commands.save({
        id: configs[selectedCmd.id]?.id || '',
        commandId: selectedCmd.id,
        alias: null,
        hotkey: null,
        pinnedOrder: null,
        macroSteps: [],
        enabled: true,
      });
      await refreshCommands();
      setEditAlias('');
      setEditHotkey('');
      setEditPinned('');
      setEditEnabled(true);
      setEditMacro('');
      setMessage(t('palette.customization_saved'));
      window.setTimeout(() => setMessage(null), 1800);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const exportConfigs = () => {
    const values = Object.values(configs);
    const json = JSON.stringify(values, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'omni_commands.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportToml = () => {
    const values = Object.values(configs);
    const lines: string[] = [];
    for (const cfg of values) {
      lines.push('[[commands]]');
      lines.push(`commandId = "${slug(cfg.commandId)}"`);
      if (cfg.alias) lines.push(`alias = "${slug(cfg.alias)}"`);
      if (cfg.hotkey) lines.push(`hotkey = "${slug(cfg.hotkey)}"`);
      lines.push(`pinnedOrder = ${cfg.pinnedOrder === null ? -1 : cfg.pinnedOrder}`);
      lines.push(`enabled = ${cfg.enabled}`);
      const steps = (cfg.macroSteps || [])
        .map((step) => (typeof step === 'string' ? step : (step as { commandId?: string })?.commandId || ''))
        .filter(Boolean);
      lines.push(`macroSteps = [${steps.map((s) => `"${slug(s)}"`).join(', ')}]`);
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'omni_commands.toml';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (file: File) => {
    try {
      const text = await file.text();
      let incoming: Partial<OmniCommandConfig>[] = [];
      if (text.trimStart().startsWith('[') || text.trimStart().startsWith('{')) {
        const parsed = JSON.parse(text);
        incoming = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.commands) ? parsed.commands : [];
      } else {
        const blocks = text.split(/\[\[commands\]\]/g).slice(1);
        for (const block of blocks) {
          const entry: Partial<OmniCommandConfig> = {};
          const get = (key: string) => {
            const m = block.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)$`, 'm'));
            return m ? m[1].trim() : null;
          };
          const idVal = get('commandId');
          if (idVal) entry.commandId = idVal.replace(/^"|"$/g, '');
          const alias = get('alias');
          if (alias) entry.alias = alias.replace(/^"|"$/g, '');
          const hotkey = get('hotkey');
          if (hotkey) entry.hotkey = hotkey.replace(/^"|"$/g, '');
          const pinned = get('pinnedOrder');
          if (pinned !== null && Number.isFinite(Number(pinned))) {
            entry.pinnedOrder = Number(pinned) < 0 ? null : Number(pinned);
          }
          const enabled = get('enabled');
          if (enabled !== null) entry.enabled = enabled === 'true';
          const macro = get('macroSteps');
          if (macro) {
            const ids = Array.from(macro.matchAll(/"([^"]+)"/g)).map((m) => ({ commandId: m[1] }));
            entry.macroSteps = ids;
          }
          incoming.push(entry);
        }
      }
      let count = 0;
      for (const item of incoming) {
        if (!item || typeof item.commandId !== 'string' || !item.commandId.trim()) continue;
        await omniCore.commands.save({
          id: item.id || '',
          commandId: item.commandId.trim(),
          alias: typeof item.alias === 'string' ? item.alias : null,
          hotkey: typeof item.hotkey === 'string' ? item.hotkey : null,
          pinnedOrder:
            typeof item.pinnedOrder === 'number' && Number.isFinite(item.pinnedOrder)
              ? item.pinnedOrder
              : null,
          macroSteps: Array.isArray(item.macroSteps) ? item.macroSteps : [],
          enabled: item.enabled !== false,
        });
        count++;
      }
      await refreshCommands();
      setMessage(t('palette.imported', { count }));
      window.setTimeout(() => setMessage(null), 2500);
    } catch {
      setMessage(t('palette.import_failed'));
      window.setTimeout(() => setMessage(null), 2500);
    }
  };

  if (!isOpen) return null;

  const grouped = ranked.reduce<Record<string, PaletteCommand[]>>((acc, cmd) => {
    (acc[cmd.group] = acc[cmd.group] || []).push(cmd);
    return acc;
  }, {});
  const groupOrder: { key: keyof typeof grouped; labelKey: string }[] = [
    { key: 'views', labelKey: 'palette.views' },
    { key: 'actions', labelKey: 'palette.actions' },
    { key: 'notes', labelKey: 'palette.notes' },
    { key: 'tasks', labelKey: 'palette.tasks' },
    { key: 'templates', labelKey: 'palette.templates' },
  ];
  const flatOrder = groupOrder.flatMap((g) => grouped[g.key] || []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatOrder.length) setSelected((s) => (s + 1) % flatOrder.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatOrder.length) setSelected((s) => (s - 1 + flatOrder.length) % flatOrder.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedCmd) execute(selectedCmd);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (customizing) setCustomizing(false);
      else onClose();
    }
  };

  const cardStyle = { background: 'var(--surface)', borderColor: 'var(--border-light)' } as const;
  const inputClass = 'w-full rounded-lg px-2.5 py-1.5 text-sm border';
  const inputStyle = {
    background: 'var(--bg-tertiary)',
    borderColor: 'var(--border-light)',
    color: 'var(--text-primary)',
  } as const;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center p-4 pt-[12vh]"
      style={{ background: 'rgba(0,0,0,0.45)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={t('palette.title')}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col"
        style={{ ...cardStyle, maxHeight: '70vh' }}
        onKeyDown={handleKeyDown}
      >
        <div className="p-3 border-b flex items-center gap-2" style={{ borderColor: 'var(--border-light)' }}>
          <i className="fas fa-terminal" style={{ color: 'var(--accent)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.placeholder')}
            className="flex-1 min-w-0 bg-transparent outline-none text-sm"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={() => setCustomizing((v) => !v)}
            className="rounded-lg px-2 py-1 text-xs font-semibold"
            style={{
              background: customizing ? 'var(--accent)' : 'var(--bg-tertiary)',
              color: customizing ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            <i className="fas fa-sliders mr-1" />
            {t('palette.customize')}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {flatOrder.length === 0 ? (
            <p className="text-sm text-center py-8" style={{ color: 'var(--text-tertiary)' }}>
              {t('palette.no_results')}
            </p>
          ) : (
            groupOrder.map((group) => {
              const items = grouped[group.key];
              if (!items || !items.length) return null;
              return (
                <div key={group.key} className="mb-2">
                  <div
                    className="text-[11px] font-semibold uppercase tracking-wide px-2 py-1"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    {t(group.labelKey)}
                  </div>
                  {items.map((cmd) => {
                    const idx = flatOrder.findIndex((c) => c.id === cmd.id);
                    const active = idx === selected;
                    return (
                      <button
                        key={cmd.id}
                        type="button"
                        onMouseEnter={() => setSelected(idx)}
                        onClick={() => execute(cmd)}
                        className="w-full flex items-center gap-2 text-left rounded-lg px-2.5 py-2 text-sm"
                        style={{
                          background: active ? 'var(--bg-tertiary)' : 'transparent',
                          color: 'var(--text-primary)',
                          outline: active ? '1px solid var(--accent)' : 'none',
                        }}
                      >
                        <i className={`fas ${cmd.icon}`} style={{ color: 'var(--accent)', width: 16 }} />
                        <span className="flex-1 truncate">{cmd.label}</span>
                        {cmd.hint && (
                          <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                            {cmd.hint}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        {customizing && selectedCmd && (
          <div
            className="p-3 border-t space-y-2"
            style={{ borderColor: 'var(--border-light)', background: 'var(--bg-tertiary)' }}
          >
            <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {t('palette.edit')}: <span style={{ color: 'var(--text-primary)' }}>{selectedCmd.label}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={editAlias}
                onChange={(e) => setEditAlias(e.target.value)}
                placeholder={t('palette.alias')}
                aria-label={t('palette.alias')}
                className={inputClass}
                style={inputStyle}
              />
              <input
                type="text"
                value={editHotkey}
                onChange={(e) => setEditHotkey(e.target.value)}
                placeholder={t('palette.hotkey')}
                aria-label={t('palette.hotkey')}
                className={inputClass}
                style={inputStyle}
              />
              <input
                type="number"
                value={editPinned}
                onChange={(e) => setEditPinned(e.target.value)}
                placeholder={t('palette.pinned')}
                aria-label={t('palette.pinned')}
                className={inputClass}
                style={inputStyle}
              />
              <label className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={editEnabled}
                  onChange={(e) => setEditEnabled(e.target.checked)}
                />
                {t('palette.enabled')}
              </label>
            </div>
            <input
              type="text"
              value={editMacro}
              onChange={(e) => setEditMacro(e.target.value)}
              placeholder={t('palette.macro')}
              aria-label={t('palette.macro')}
              className={inputClass}
              style={inputStyle}
            />
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleSaveConfig}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                {t('common.save')}
              </button>
              <button
                type="button"
                onClick={handleResetConfig}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                style={{ background: 'var(--surface)', color: 'var(--text-secondary)' }}
              >
                {t('palette.reset')}
              </button>
            </div>
          </div>
        )}

        <div
          className="px-3 py-2 border-t flex items-center justify-between gap-2 text-[11px] flex-wrap"
          style={{ borderColor: 'var(--border-light)', color: 'var(--text-tertiary)' }}
        >
          <span>{t('palette.hint')}</span>
          <div className="flex items-center gap-2">
            {message && <span style={{ color: 'var(--status-good-solid, #16a34a)' }}>{message}</span>}
            <button type="button" onClick={exportConfigs} className="underline">
              {t('palette.export')} JSON
            </button>
            <button type="button" onClick={exportToml} className="underline">
              {t('palette.export')} TOML
            </button>
            <button type="button" onClick={() => importRef.current?.click()} className="underline">
              {t('palette.import')}
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".json,.toml,application/json,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImport(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

