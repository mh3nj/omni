import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { omniCore } from '../utils/omniCore';
import type { OmniLogTemplate, OmniTemplateField } from '../utils/omniCore';

type FieldType = OmniTemplateField['type'];

const FIELD_TYPES: FieldType[] = [
  'text',
  'number',
  'unit',
  'slider',
  'boolean',
  'single_select',
  'multi_select',
  'timestamp',
  'duration',
  'location',
  'entity_ref',
];
const NUMERIC_TYPES: FieldType[] = ['number', 'unit', 'slider', 'duration'];
const SELECT_TYPES: FieldType[] = ['single_select', 'multi_select'];

interface FieldDraft {
  key: string;
  label: string;
  type: FieldType;
  unit: string;
  options: string;
  required: boolean;
  min: string;
  max: string;
}

interface TemplateDraft {
  id: string;
  name: string;
  icon: string;
  defaultTags: string;
  shortcutEnabled: boolean;
  markdownTpl: string;
  isPinned: boolean;
  fields: FieldDraft[];
  defaultLinks: string[];
  presets: Record<string, unknown>[];
}

const emptyField = (): FieldDraft => ({
  key: '',
  label: '',
  type: 'text',
  unit: '',
  options: '',
  required: false,
  min: '',
  max: '',
});

const fromTemplate = (tpl: OmniLogTemplate): TemplateDraft => ({
  id: tpl.id,
  name: tpl.name,
  icon: tpl.icon ?? '',
  defaultTags: (tpl.defaultTags ?? []).join(', '),
  shortcutEnabled: !!tpl.shortcutEnabled,
  markdownTpl: tpl.markdownTpl ?? '',
  isPinned: !!tpl.isPinned,
  fields: (tpl.fields ?? []).map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type,
    unit: f.unit ?? '',
    options: (f.options ?? []).join(', '),
    required: !!f.required,
    min: typeof f.min === 'number' ? String(f.min) : '',
    max: typeof f.max === 'number' ? String(f.max) : '',
  })),
  defaultLinks: tpl.defaultLinks ?? [],
  presets: tpl.presets ?? [],
});

const toTemplate = (draft: TemplateDraft): OmniLogTemplate => {
  const fields: OmniTemplateField[] = draft.fields.map((f) => {
    const out: OmniTemplateField = {
      key: f.key.trim(),
      label: f.label.trim(),
      type: f.type,
      required: f.required,
    };
    if (f.unit.trim()) out.unit = f.unit.trim();
    if (SELECT_TYPES.includes(f.type)) {
      out.options = f.options
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (NUMERIC_TYPES.includes(f.type)) {
      const min = f.min.trim() === '' ? null : Number(f.min);
      const max = f.max.trim() === '' ? null : Number(f.max);
      out.min = min !== null && Number.isFinite(min) ? min : null;
      out.max = max !== null && Number.isFinite(max) ? max : null;
    }
    return out;
  });
  return {
    id: draft.id,
    name: draft.name.trim(),
    icon: draft.icon.trim() || null,
    defaultTags: draft.defaultTags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    defaultLinks: draft.defaultLinks,
    shortcutEnabled: draft.shortcutEnabled,
    markdownTpl: draft.markdownTpl.trim() ? draft.markdownTpl : null,
    fields,
    presets: draft.presets,
    isPinned: draft.isPinned,
  };
};

export default function TemplateEditor() {
  const { t } = useTranslation();
  const [templates, setTemplates] = useState<OmniLogTemplate[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<TemplateDraft | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    const list = await omniCore.templates.list();
    setTemplates(list);
    return list;
  }, []);

  useEffect(() => {
    loadTemplates().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [loadTemplates]);

  useEffect(() => {
    const onOpenTemplate = (evt: Event) => {
      const id = (evt as CustomEvent<{ id?: string }>).detail?.id;
      if (!id) return;
      loadTemplates()
        .then((list) => {
          const target = list.find((tpl) => tpl.id === id);
          if (target) openTemplate(target);
        })
        .catch(() => {});
    };
    window.addEventListener('omni:open-template', onOpenTemplate);
    return () => window.removeEventListener('omni:open-template', onOpenTemplate);
  }, [loadTemplates]);

  const openTemplate = (tpl: OmniLogTemplate) => {
    setSelectedId(tpl.id);
    setDraft(fromTemplate(tpl));
    setSaved(false);
    setError(null);
  };

  const handleNew = () => {
    setSelectedId(null);
    setDraft({
      id: `tpl_${Date.now().toString(36)}`,
      name: '',
      icon: '',
      defaultTags: '',
      shortcutEnabled: false,
      markdownTpl: '',
      isPinned: false,
      fields: [],
      defaultLinks: [],
      presets: [],
    });
    setSaved(false);
    setError(null);
  };

  const handleSave = async () => {
    if (!draft) return;
    try {
      const savedTpl = await omniCore.templates.save(toTemplate(draft));
      await loadTemplates();
      setSelectedId(savedTpl.id);
      setDraft(fromTemplate(savedTpl));
      setSaved(true);
      setError(null);
      window.setTimeout(() => setSaved(false), 1800);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDelete = async () => {
    if (!draft) return;
    if (!window.confirm(t('templates.delete_confirm'))) return;
    try {
      await omniCore.templates.remove(draft.id);
      setSelectedId(null);
      setDraft(null);
      await loadTemplates();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const updateField = (index: number, patch: Partial<FieldDraft>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      fields: draft.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    });
  };

  const cardStyle = { background: 'var(--surface)', borderColor: 'var(--border-light)' } as const;
  const inputClass = 'w-full rounded-lg px-2.5 py-1.5 text-sm border min-w-0';
  const inputStyle = {
    background: 'var(--bg-tertiary)',
    borderColor: 'var(--border-light)',
    color: 'var(--text-primary)',
  } as const;
  const labelClass = 'block text-[11px] font-semibold uppercase tracking-wide mb-1';
  const labelStyle = { color: 'var(--text-tertiary)' } as const;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* Template list */}
      <div className="rounded-2xl border p-4 sm:p-5" style={cardStyle}>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {t('templates.title')}
          </span>
          <button
            type="button"
            onClick={handleNew}
            className="rounded-lg px-3 py-2 text-sm font-semibold"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
            title={t('templates.new')}
            aria-label={t('templates.new')}
          >
            <i className="fas fa-plus" />
          </button>
        </div>
        {templates.length === 0 ? (
          <p className="text-sm text-center py-6" style={{ color: 'var(--text-tertiary)' }}>
            {t('templates.empty')}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {templates.map((tpl) => (
              <li key={tpl.id}>
                <button
                  type="button"
                  onClick={() => openTemplate(tpl)}
                  className="w-full text-left rounded-lg px-3 py-2 text-sm transition-all"
                  style={{
                    background: tpl.id === selectedId ? 'var(--bg-tertiary)' : 'transparent',
                    color: 'var(--text-primary)',
                    border: `1px solid ${tpl.id === selectedId ? 'var(--accent)' : 'transparent'}`,
                  }}
                >
                  <div className="font-semibold truncate">
                    {tpl.icon && <i className={`fas ${tpl.icon} mr-1.5 text-xs`} />}
                    {tpl.name}
                    {tpl.isPinned && <i className="fas fa-thumbtack ml-1.5 text-xs" />}
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                    {tpl.fields.length}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Editor */}
      <div className="rounded-2xl border p-4 sm:p-5 md:col-span-2" style={cardStyle}>
        {error && (
          <div className="text-sm rounded-xl px-3 py-2 mb-3" style={{ background: 'var(--bg-tertiary)', color: 'var(--status-bad, #dc2626)' }}>
            {error}
          </div>
        )}
        {!draft ? (
          <div className="text-center py-10">
            <p className="text-sm mb-3" style={{ color: 'var(--text-tertiary)' }}>
              {t('templates.empty')}
            </p>
            <button
              type="button"
              onClick={handleNew}
              className="rounded-lg px-4 py-2 text-sm font-semibold"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              {t('templates.new')}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass} style={labelStyle}>{t('templates.name')}</label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={t('templates.name_placeholder')}
                  aria-label={t('templates.name')}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
              <div>
                <label className={labelClass} style={labelStyle}>{t('templates.icon')}</label>
                <input
                  type="text"
                  value={draft.icon}
                  onChange={(e) => setDraft({ ...draft, icon: e.target.value })}
                  placeholder={t('templates.icon_placeholder')}
                  aria-label={t('templates.icon')}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              <label className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={draft.isPinned}
                  onChange={(e) => setDraft({ ...draft, isPinned: e.target.checked })}
                />
                {t('templates.pinned')}
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={draft.shortcutEnabled}
                  onChange={(e) => setDraft({ ...draft, shortcutEnabled: e.target.checked })}
                />
                {t('templates.shortcut')}
              </label>
            </div>

            <div>
              <label className={labelClass} style={labelStyle}>{t('templates.markdown')}</label>
              <textarea
                value={draft.markdownTpl}
                onChange={(e) => setDraft({ ...draft, markdownTpl: e.target.value })}
                placeholder={t('templates.markdown_placeholder')}
                aria-label={t('templates.markdown')}
                rows={4}
                className={`${inputClass} resize-y leading-relaxed`}
                style={inputStyle}
              />
            </div>

            <div className="pt-3 border-t" style={{ borderColor: 'var(--border-light)' }}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className={labelClass} style={{ ...labelStyle, marginBottom: 0 }}>
                  {t('templates.fields')} ({draft.fields.length})
                </span>
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, fields: [...draft.fields, emptyField()] })}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                  style={{ background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}
                >
                  <i className="fas fa-plus mr-1.5" />
                  {t('templates.add_field')}
                </button>
              </div>
              {draft.fields.length === 0 ? (
                <p className="text-xs py-2" style={{ color: 'var(--text-tertiary)' }}>
                  {t('templates.no_fields')}
                </p>
              ) : (
                <div className="space-y-3">
                  {draft.fields.map((field, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl p-3 space-y-2"
                      style={{ background: 'var(--bg-tertiary)' }}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className={labelClass} style={labelStyle}>{t('templates.field_key')}</label>
                          <input
                            type="text"
                            value={field.key}
                            onChange={(e) => updateField(idx, { key: e.target.value })}
                            aria-label={t('templates.field_key')}
                            className={inputClass}
                            style={{ ...inputStyle, background: 'var(--surface)' }}
                          />
                        </div>
                        <div>
                          <label className={labelClass} style={labelStyle}>{t('templates.field_label')}</label>
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) => updateField(idx, { label: e.target.value })}
                            aria-label={t('templates.field_label')}
                            className={inputClass}
                            style={{ ...inputStyle, background: 'var(--surface)' }}
                          />
                        </div>
                        <div>
                          <label className={labelClass} style={labelStyle}>{t('templates.field_type')}</label>
                          <select
                            value={field.type}
                            onChange={(e) => updateField(idx, { type: e.target.value as FieldType })}
                            aria-label={t('templates.field_type')}
                            className={inputClass}
                            style={{ ...inputStyle, background: 'var(--surface)' }}
                          >
                            {FIELD_TYPES.map((ft) => (
                              <option key={ft} value={ft}>
                                {t(`templates.type_${ft}`)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {(field.type === 'unit' ||
                        SELECT_TYPES.includes(field.type) ||
                        NUMERIC_TYPES.includes(field.type)) && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {field.type === 'unit' && (
                            <div>
                              <label className={labelClass} style={labelStyle}>{t('templates.field_unit')}</label>
                              <input
                                type="text"
                                value={field.unit}
                                onChange={(e) => updateField(idx, { unit: e.target.value })}
                                aria-label={t('templates.field_unit')}
                                className={inputClass}
                                style={{ ...inputStyle, background: 'var(--surface)' }}
                              />
                            </div>
                          )}
                          {SELECT_TYPES.includes(field.type) && (
                            <div className="sm:col-span-3">
                              <label className={labelClass} style={labelStyle}>{t('templates.field_options')}</label>
                              <input
                                type="text"
                                value={field.options}
                                onChange={(e) => updateField(idx, { options: e.target.value })}
                                placeholder={t('templates.field_options')}
                                aria-label={t('templates.field_options')}
                                className={inputClass}
                                style={{ ...inputStyle, background: 'var(--surface)' }}
                              />
                            </div>
                          )}
                          {NUMERIC_TYPES.includes(field.type) && (
                            <>
                              <div>
                                <label className={labelClass} style={labelStyle}>{t('templates.field_min')}</label>
                                <input
                                  type="number"
                                  value={field.min}
                                  onChange={(e) => updateField(idx, { min: e.target.value })}
                                  aria-label={t('templates.field_min')}
                                  className={inputClass}
                                  style={{ ...inputStyle, background: 'var(--surface)' }}
                                />
                              </div>
                              <div>
                                <label className={labelClass} style={labelStyle}>{t('templates.field_max')}</label>
                                <input
                                  type="number"
                                  value={field.max}
                                  onChange={(e) => updateField(idx, { max: e.target.value })}
                                  aria-label={t('templates.field_max')}
                                  className={inputClass}
                                  style={{ ...inputStyle, background: 'var(--surface)' }}
                                />
                              </div>
                            </>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) => updateField(idx, { required: e.target.checked })}
                          />
                          {t('templates.field_required')}
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({ ...draft, fields: draft.fields.filter((_, i) => i !== idx) })
                          }
                          className="rounded-lg px-2.5 py-1 text-xs font-semibold"
                          style={{ color: 'var(--status-bad, #dc2626)' }}
                        >
                          <i className="fas fa-trash mr-1" />
                          {t('templates.remove_field')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap pt-2">
              <button
                type="button"
                onClick={handleSave}
                className="rounded-lg px-4 py-2 text-sm font-semibold"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                <i className="fas fa-floppy-disk mr-1.5" />
                {t('common.save')}
              </button>
              {selectedId && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="rounded-lg px-3 py-2 text-sm font-semibold"
                  style={{ background: 'var(--bg-tertiary)', color: 'var(--status-bad, #dc2626)' }}
                >
                  <i className="fas fa-trash mr-1.5" />
                  {t('common.delete')}
                </button>
              )}
              {saved && (
                <span className="text-xs font-semibold" style={{ color: 'var(--status-good-solid, #16a34a)' }}>
                  <i className="fas fa-check mr-1" />
                  {t('templates.saved')}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
