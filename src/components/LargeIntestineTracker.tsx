import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface LargeIntestineEntry {
  id: string;
  date: string;
  bowelMovements: number;
  fiberIntake: number;
  waterIntake: number;
  symptoms: string[];
  notes?: string;
}

interface LargeIntestineTrackerProps {
  onBack: () => void;
}

const getLargeIntestineSymptoms = (t: (key: string) => string) => [
  t('large_intestine.symptoms.bloating'),
  t('large_intestine.symptoms.diarrhea'),
];

export default function LargeIntestineTracker(_props: LargeIntestineTrackerProps) {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [logs, setLogs] = useState<LargeIntestineEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [bowelMovements, setBowelMovements] = useState('');
  const [fiberIntake, setFiberIntake] = useState('');
  const [waterIntake, setWaterIntake] = useState('');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('omni_large_intestine');
    if (saved) setLogs(JSON.parse(saved));
  }, []);

  useEffect(() => {
    localStorage.setItem('omni_large_intestine', JSON.stringify(logs));
  }, [logs]);

  const saveEntry = () => {
    const entry: LargeIntestineEntry = {
      id: editingId || Date.now().toString(),
      date: selectedDate,
      bowelMovements: parseInt(bowelMovements) || 0,
      fiberIntake: parseInt(fiberIntake) || 0,
      waterIntake: parseInt(waterIntake) || 0,
      symptoms: selectedSymptoms,
      notes: notes || undefined,
    };

    if (editingId) {
      setLogs(logs.map((l) => (l.id === editingId ? entry : l)));
    } else {
      const existing = logs.findIndex((l) => l.date === selectedDate);
      if (existing !== -1) {
        const updated = [...logs];
        updated[existing] = entry;
        setLogs(updated);
      } else {
        setLogs([entry, ...logs]);
      }
    }
    resetForm();
  };

  const deleteEntry = (id: string) => setLogs(logs.filter((l) => l.id !== id));

  const editEntry = (entry: LargeIntestineEntry) => {
    setEditingId(entry.id);
    setSelectedDate(entry.date);
    setBowelMovements(entry.bowelMovements.toString());
    setFiberIntake(entry.fiberIntake.toString());
    setWaterIntake(entry.waterIntake.toString());
    setSelectedSymptoms(entry.symptoms);
    setNotes(entry.notes || '');
    setShowForm(true);
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setSelectedDate(new Date().toISOString().split('T')[0]);
    setBowelMovements('');
    setFiberIntake('');
    setWaterIntake('');
    setSelectedSymptoms([]);
    setNotes('');
  };

  const toggleSymptom = (symptom: string) => {
    setSelectedSymptoms((prev) =>
      prev.includes(symptom) ? prev.filter((s) => s !== symptom) : [...prev, symptom]
    );
  };

  const getAverageBM = () => {
    if (logs.length === 0) return 0;
    return (logs.reduce((acc, l) => acc + l.bowelMovements, 0) / logs.length).toFixed(1);
  };

  const getTodayLog = () => logs.find((l) => l.date === selectedDate);
  const todayLog = getTodayLog();
  const symptoms = getLargeIntestineSymptoms(t);

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="space-y-6" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="px-3 py-1.5 text-sm border rounded-lg bg-white dark:bg-gray-900" />
          <button onClick={() => setShowForm(true)} className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2 text-sm">
            <i className="fas fa-toilet text-xs"></i> {t('large_intestine.add_log')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border">
          <div className="text-xs text-gray-400 uppercase">{t('large_intestine.avg_bowel_movements')}</div>
          <div className="text-2xl font-light text-indigo-600 mt-1">{getAverageBM()}</div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border">
          <div className="text-xs text-gray-400 uppercase">{t('large_intestine.bowel_movements')}</div>
          <div className="text-2xl font-light text-gray-700 mt-1">{todayLog ? todayLog.bowelMovements : '—'}</div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border">
          <div className="text-xs text-gray-400 uppercase">{t('large_intestine.total_logs')}</div>
          <div className="text-2xl font-light text-gray-700 mt-1">{logs.length}</div>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border">
        <h3 className="font-medium mb-4 flex items-center gap-2">
          <i className="fas fa-calendar-day text-gray-400"></i> {t('large_intestine.colon_health')} - {selectedDate}
        </h3>
        {todayLog ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-indigo-50 rounded-lg text-center">
                <i className="fas fa-toilet text-indigo-600"></i>
                <div className="text-2xl font-bold text-indigo-600 mt-1">{todayLog.bowelMovements}</div>
                <div className="text-xs text-gray-500">{t('large_intestine.bowel_movements')}</div>
              </div>
              <div className="p-3 bg-orange-50 rounded-lg text-center">
                <i className="fas fa-leaf text-orange-600"></i>
                <div className="text-2xl font-bold text-orange-600 mt-1">{todayLog.fiberIntake}{t('common.grams')}</div>
                <div className="text-xs text-gray-500">{t('large_intestine.fiber_intake')}</div>
              </div>
            </div>
            {todayLog.symptoms.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {todayLog.symptoms.map((s) => (
                  <span key={s} className="px-2 py-1 text-xs bg-yellow-100 text-yellow-700 rounded-full">{s}</span>
                ))}
              </div>
            )}
            {todayLog.notes && (
              <div className="text-sm text-gray-500 italic p-3 bg-gray-50 rounded-lg">"{todayLog.notes}"</div>
            )}
            <div className="flex gap-2">
              <button onClick={() => editEntry(todayLog)} className="px-3 py-1 text-xs bg-gray-100 rounded-lg">{t('common.edit')}</button>
              <button onClick={() => deleteEntry(todayLog.id)} className="px-3 py-1 text-xs bg-gray-100 text-red-600 rounded-lg">{t('common.delete')}</button>
            </div>
          </div>
        ) : (
          <div className="text-center py-8 text-gray-500">
            <i className="fas fa-toilet text-3xl mb-2 opacity-50"></i>
            <p>{t('large_intestine.no_entries')}</p>
            <button onClick={() => setShowForm(true)} className="mt-3 text-sm text-indigo-600 hover:underline">{t('large_intestine.add_log')} -&gt;</button>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border overflow-hidden">
        <div className="px-6 py-4 border-b">
          <h3 className="font-medium">{t('large_intestine.history')} ({logs.length} {t('large_intestine.entries')})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Date</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">{t('large_intestine.bowel_movements')}</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">{t('large_intestine.fiber_intake')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {logs.length === 0 ? (
                <tr><td colSpan={4} className="px-6 py-8 text-center text-gray-400">{t('large_intestine.no_entries')}</td></tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50 transition">
                    <td className="px-6 py-3 text-sm text-gray-600">{log.date}</td>
                    <td className="px-6 py-3 text-sm">{log.bowelMovements}</td>
                    <td className="px-6 py-3 text-sm">{log.fiberIntake}g</td>
                    <td className="px-6 py-3 text-sm"><button onClick={() => editEntry(log)} className="text-blue-500 hover:text-blue-700">{t('common.edit')}</button></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-gray-50 dark:bg-gray-900/50 rounded-xl p-4 border">
        <div className="flex gap-3">
          <i className="fas fa-info-circle text-gray-400 text-sm mt-0.5"></i>
          <div>
            <h4 className="font-medium text-sm">{t('large_intestine.tip_title')}</h4>
            <p className="text-xs text-gray-500">{t('large_intestine.tip_text')}</p>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showForm && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto" onClick={resetForm}>
            <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }} className="bg-white dark:bg-gray-900 rounded-2xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
              <h3 className="font-medium mb-4">{editingId ? t('common.edit') : t('large_intestine.add_log')} - {selectedDate}</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{t('large_intestine.bowel_movements')}</label>
                  <input type="number" value={bowelMovements} onChange={(e) => setBowelMovements(e.target.value)} placeholder={t('large_intestine.bowel_movements_placeholder')} min="0" className="w-full px-3 py-2 text-sm border rounded-lg" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">{t('large_intestine.fiber_intake')}</label>
                    <input type="number" value={fiberIntake} onChange={(e) => setFiberIntake(e.target.value)} placeholder={t('large_intestine.fiber_placeholder')} className="w-full px-3 py-2 text-sm border rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">{t('large_intestine.water_intake')}</label>
                    <input type="number" value={waterIntake} onChange={(e) => setWaterIntake(e.target.value)} placeholder={t('large_intestine.water_placeholder')} className="w-full px-3 py-2 text-sm border rounded-lg" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-2">{t('large_intestine.symptoms_title')}</label>
                  <div className="flex flex-wrap gap-2">
                    {symptoms.map((s) => (
                      <button key={s} type="button" onClick={() => toggleSymptom(s)} className={`px-2 py-1 text-xs rounded-full ${selectedSymptoms.includes(s) ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100'}`}>{s}</button>
                    ))}
                  </div>
                </div>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('common.notes')} rows={2} className="w-full px-3 py-2 text-sm border rounded-lg resize-none" />
              </div>
              <div className="flex gap-3 mt-6">
                <button onClick={resetForm} className="flex-1 px-4 py-2 border rounded-lg text-sm">{t('common.cancel')}</button>
                <button onClick={saveEntry} className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm">{t('common.save')}</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
