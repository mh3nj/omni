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
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setFeedback(null);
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
          flashSuccess(t('quick_log.error'));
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
          flashSuccess(t('quick_log.error'));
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
          flashSuccess(t('quick_log.error'));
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
          flashSuccess(t('quick_log.error'));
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
          flashSuccess(t('quick_log.error'));
          return;
        }
        const current = safeJsonParse<any[]>(localStorage.getItem('omni_pills'), []);
        current.unshift({ id: `${Date.now()}`, name, date: today, time, taken: true, timestamp: nowIso, updatedAt: nowIso });
        await saveOmniData('omni_pills', current);
        flashSuccess(`Pill "${name}" ${t('quick_log.pill_logged')}`);
        onLogged?.('pills', name);
        return;
      }

      flashSuccess(`${t('quick_log.executed')}: "${q}"`);
    } catch {
      flashSuccess(t('quick_log.error'));
    }
  };

  const flashSuccess = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => {
      onClose();
    }, 900);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-24 sm:pt-32 p-4 backdrop-blur-md animate-fade-in"
      style={{ background: 'rgba(0,0,0,0.58)' }}
      dir={isRTL ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border overflow-hidden"
        style={{
          background: 'var(--surface)',
          color: 'var(--text-primary)',
          borderColor: 'var(--border-medium)',
          boxShadow: 'var(--shadow-xl)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <form
          onSubmit={handleExecute}
          className="flex items-center px-4 py-3 border-b"
          style={{ borderColor: 'var(--border-light)', background: 'var(--bg-secondary)' }}
        >
          <i className="fa-solid fa-bolt text-lg mr-3 rtl:mr-0 rtl:ml-3" style={{ color: 'var(--accent)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('quick_log.placeholder')}
            className="w-full bg-transparent text-sm sm:text-base font-medium focus:outline-none border-none"
            style={{ color: 'var(--text-primary)', border: 'none', boxShadow: 'none' }}
          />
          <kbd
            dir="ltr"
            className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono font-semibold border rounded"
            style={{ color: 'var(--text-muted)', background: 'var(--surface)', borderColor: 'var(--border-light)' }}
          >
            {t('quick_log.enter')}
          </kbd>
        </form>

        {feedback && (
          <div
            className="px-4 py-2.5 border-b flex items-center gap-2 text-xs font-bold"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--border-light)', color: 'var(--accent)' }}
          >
            <i className="fa-solid fa-circle-check" />
            {feedback}
          </div>
        )}

        <div className="p-4 space-y-3" style={{ background: 'var(--surface)' }}>
          <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            {t('quick_log.shortcuts')}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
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
                  inputRef.current?.focus();
                }}
                className="p-2.5 rounded-xl border text-left rtl:text-right flex items-center gap-2.5 transition"
                style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}
              >
                <i className={`fa-solid ${item.icon}`} style={{ color: 'var(--accent)' }} />
                <div>
                  <span className="font-bold block font-mono text-[11px]" dir="ltr" style={{ color: 'var(--text-primary)' }}>
                    {item.cmd}
                  </span>
                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {item.label}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
