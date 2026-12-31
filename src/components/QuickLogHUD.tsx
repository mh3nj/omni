import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { saveOmniData } from '../utils/desktopStorage';
import { getTodayLocalDate, getUserPrefs, glucoseToMgDl, safeJsonParse } from '../utils/omniStore';

interface QuickLogHUDProps {
  isOpen: boolean;
  onClose: () => void;
  onLogged?: (type: string, details: string) => void;
}

export const QuickLogHUD: React.FC<QuickLogHUDProps> = ({ isOpen, onClose, onLogged }) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';

  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackKind, setFeedbackKind] = useState<'success' | 'error'>('success');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setFeedback(null);
      setFeedbackKind('success');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'O' || e.key === 'o')) {
        e.preventDefault();
        if (isOpen) onClose();
      }
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim().toLowerCase();
    if (!q) return;

    const parts = q.split(/\s+/);
    const cmd = parts[0];
    const today = getTodayLocalDate();
    const nowIso = new Date().toISOString();
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    const prefs = getUserPrefs();

    try {
      // 1. Water: "w 500"
      if (cmd === 'w' || cmd === 'water') {
        const amt = Math.max(1, parseInt(parts[1], 10) || 250);
        const current = safeJsonParse<any[]>(localStorage.getItem('omni_water'), []);
        current.push({ id: `${Date.now()}`, amount: amt, date: today, time, timestamp: nowIso, updatedAt: nowIso });
        await saveOmniData('omni_water', current);
        flashSuccess(`+${amt}ml ${t('quick_log.water_logged')}`);
        onLogged?.('water', `${amt}ml`);
        return;
      }

      // 2. Blood Pressure: "bp 120 80" or "bp 118/76"
      if (cmd === 'bp') {
        let sys = 0;
        let dia = 0;
        if (parts[1]?.includes('/')) {
          const [s, d] = parts[1].split('/');
          sys = parseInt(s, 10) || 0;
          dia = parseInt(d, 10) || 0;
        } else {
          sys = parseInt(parts[1], 10) || 0;
          dia = parseInt(parts[2], 10) || 0;
        }
        if (sys < 40 || dia < 20) {
          flashError(t('quick_log.error'));
          return;
        }
        const pulse = parseInt(parts[3], 10) || undefined;
        const current = safeJsonParse<any[]>(localStorage.getItem('omni_bp'), []);
        current.unshift({ id: `${Date.now()}`, systolic: sys, diastolic: dia, pulse, date: today, time, timestamp: nowIso, updatedAt: nowIso });
        await saveOmniData('omni_bp', current);
        flashSuccess(`BP ${sys}/${dia} mmHg ${t('quick_log.bp_logged')}`);
        onLogged?.('bp', `${sys}/${dia}`);
        return;
      }

      // 3. Caffeine: "caf 100", "caf espresso", "caf double"
      if (cmd === 'caf' || cmd === 'caffeine') {
        let mg = 95;
        if (parts[1] === 'espresso') mg = 64;
        else if (parts[1] === 'double') mg = 128;
        else if (parts[1] === 'tea') mg = 47;
        else if (parseInt(parts[1], 10) > 0) mg = parseInt(parts[1], 10);

        const current = safeJsonParse<any[]>(localStorage.getItem('omni_caffeine'), []);
        current.unshift({ id: `${Date.now()}`, amount: mg, timestamp: nowIso, updatedAt: nowIso, date: today, time });
        await saveOmniData('omni_caffeine', current);
        flashSuccess(`+${mg}mg ${t('quick_log.caffeine_logged')}`);
        onLogged?.('caffeine', `${mg}mg`);
        return;
      }

      // 4. Glucose: "glu 95" or "glu 5.3" (respects active glucose unit)
      if (cmd === 'glu' || cmd === 'glucose' || cmd === 'g') {
        const rawVal = parseFloat(parts[1]);
        if (!Number.isFinite(rawVal) || rawVal <= 0) {
          flashError(t('quick_log.error'));
          return;
        }
        const valMgDl = glucoseToMgDl(rawVal, prefs.glucoseUnit);
        const current = safeJsonParse<any[]>(localStorage.getItem('omni_glucose'), []);
        current.unshift({ id: `${Date.now()}`, value: valMgDl, date: today, time, timestamp: nowIso, updatedAt: nowIso });
        await saveOmniData('omni_glucose', current);
        flashSuccess(`Glucose ${rawVal} ${prefs.glucoseUnit} ${t('quick_log.glucose_logged')}`);
        onLogged?.('glucose', `${rawVal} ${prefs.glucoseUnit}`);
        return;
      }

      // 5. Weight: "wt 74.5"
      if (cmd === 'wt' || cmd === 'weight') {
        const rawWt = parseFloat(parts[1]);
        if (!Number.isFinite(rawWt) || rawWt <= 0) {
          flashError(t('quick_log.error'));
          return;
        }
        const weightKg = prefs.unitSystem === 'imperial' ? Number((rawWt / 2.20462).toFixed(1)) : rawWt;
        const current = safeJsonParse<any[]>(localStorage.getItem('omni_weight'), []);
        current.unshift({ id: `${Date.now()}`, weight: weightKg, date: today, time, timestamp: nowIso, updatedAt: nowIso });
        await saveOmniData('omni_weight', current);
        flashSuccess(`Weight ${rawWt} ${prefs.unitSystem === 'imperial' ? 'lbs' : 'kg'} ${t('quick_log.weight_logged')}`);
        onLogged?.('weight', `${rawWt}`);
        return;
      }

      // 6. Sleep: "slp 7.5 85"
      if (cmd === 'slp' || cmd === 'sleep') {
        const dur = parseFloat(parts[1]);
        const qual = parseInt(parts[2], 10) || undefined;
        if (!Number.isFinite(dur) || dur <= 0) {
          flashError(t('quick_log.error'));
          return;
        }
        const current = safeJsonParse<any[]>(localStorage.getItem('omni_sleep'), []);
        current.unshift({ id: `${Date.now()}`, duration: dur, quality: qual, date: today, timestamp: nowIso, updatedAt: nowIso });
        await saveOmniData('omni_sleep', current);
        flashSuccess(`Sleep ${dur}h ${qual ? `(${qual}%)` : ''}`);
        onLogged?.('sleep', `${dur}h`);
        return;
      }

      // 7. Pill / Medication: "med iron", "pill vitamin d"
      if (cmd === 'med' || cmd === 'pill') {
        const name = parts.slice(1).join(' ');
        if (!name) {
          flashError(t('quick_log.error'));
          return;
        }
        const current = safeJsonParse<any[]>(localStorage.getItem('omni_pills'), []);
        current.unshift({ id: `${Date.now()}`, name, date: today, time, taken: true, timestamp: nowIso, updatedAt: nowIso });
        await saveOmniData('omni_pills', current);
        flashSuccess(`Pill "${name}" ${t('quick_log.pill_logged')}`);
        onLogged?.('pills', name);
        return;
      }

      flashError(`${t('quick_log.error')}: "${q}"`);
    } catch {
      flashError(t('quick_log.error'));
    }
  };

  const flashSuccess = (msg: string) => {
    setFeedbackKind('success');
    setFeedback(msg);
    setTimeout(() => {
      onClose();
    }, 900);
  };

  const flashError = (msg: string) => {
    setFeedbackKind('error');
    setFeedback(msg);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[9vh] pb-6 overflow-y-auto"
      style={{ background: 'rgba(0, 0, 0, 0.62)' }}
      dir={isRTL ? 'rtl' : 'ltr'}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-xl rounded-2xl overflow-hidden animate-fade-in"
        style={{
          background: 'var(--surface)',
          color: 'var(--text-primary)',
          border: '1px solid var(--border-medium)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-4 py-3 border-b"
          style={{ borderColor: 'var(--border-light)', background: 'var(--bg-secondary)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <i className="fa-solid fa-bolt text-sm" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{t('quick_log.title')}</div>
              <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                {t('quick_log.shortcuts')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close', { defaultValue: 'Close' })}
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition"
            style={{ background: 'var(--surface)', color: 'var(--text-secondary)', border: '1px solid var(--border-light)' }}
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        {/* Command input */}
        <form onSubmit={handleExecute} className="px-4 pt-4 pb-3">
          <div
            className="flex items-center gap-2 rounded-xl px-3 py-2"
            style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-medium)' }}
          >
            <i className="fa-solid fa-terminal text-xs shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (feedbackKind === 'error') setFeedback(null);
              }}
              placeholder={t('quick_log.placeholder')}
              className="flex-1 min-w-0 bg-transparent text-sm sm:text-base font-medium focus:outline-none border-none"
              style={{ color: 'var(--text-primary)', border: 'none', boxShadow: 'none' }}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="submit"
              disabled={!query.trim()}
              className="px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 disabled:opacity-40 transition"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              {t('quick_log.enter', { defaultValue: 'Run' })}
            </button>
          </div>
        </form>

        {/* Feedback */}
        {feedback && (
          <div
            className="mx-4 mb-3 px-3 py-2 rounded-xl flex items-start gap-2 text-xs font-bold"
            style={{
              background: feedbackKind === 'error' ? 'var(--status-bad-bg)' : 'var(--status-good-bg)',
              color: feedbackKind === 'error' ? 'var(--status-bad-text)' : 'var(--status-good-text)',
              border: `1px solid ${feedbackKind === 'error' ? 'var(--status-bad-text)' : 'var(--status-good-text)'}`,
            }}
            role="status"
          >
            <i className={`fa-solid ${feedbackKind === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check'} mt-0.5 shrink-0`} />
            <span className="break-words">{feedback}</span>
          </div>
        )}

        {/* Shortcuts */}
        <div className="px-4 pb-4">
          <p className="text-[10px] font-bold uppercase tracking-wider mb-2" style={{ color: 'var(--text-muted)' }}>
            {t('quick_log.shortcuts')}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[
              { cmd: 'w 500', icon: 'fa-droplet', label: t('quick_log.water') },
              { cmd: 'bp 120 80', icon: 'fa-heart-pulse', label: t('quick_log.blood_pressure') },
              { cmd: 'caf 120', icon: 'fa-mug-hot', label: t('quick_log.caffeine') },
              { cmd: 'glu 95', icon: 'fa-cube', label: t('quick_log.glucose') },
              { cmd: 'slp 7.5 88', icon: 'fa-bed', label: t('dashboard.sleep') },
              { cmd: 'med iron', icon: 'fa-capsules', label: t('quick_log.medication') },
            ].map((item) => (
              <button
                key={item.cmd}
                type="button"
                onClick={() => {
                  setQuery(item.cmd);
                  setFeedback(null);
                  inputRef.current?.focus();
                }}
                className="p-2.5 rounded-xl border flex items-center gap-2.5 text-start transition hover:opacity-90"
                style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}
              >
                <i className={`fa-solid ${item.icon} text-xs shrink-0`} style={{ color: 'var(--accent)' }} />
                <span className="min-w-0">
                  <span className="font-bold block font-mono text-[11px] truncate" dir="ltr" style={{ color: 'var(--text-primary)' }}>
                    {item.cmd}
                  </span>
                  <span className="text-[10px] block truncate" style={{ color: 'var(--text-muted)' }}>
                    {item.label}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
