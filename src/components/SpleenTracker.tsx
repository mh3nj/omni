import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface SpleenEntry {
  id: string;
  date: string;
  plateletCount?: number;
  whiteBloodCellCount?: number;
  hemoglobinLevel?: number;
  symptoms: string[];
  immuneStatus: 'normal' | 'weakened' | 'compromised';
  recentInfection: boolean;
  bruisingEasy: boolean;
  fatigueLevel: number;
  notes?: string;
}

interface SpleenTrackerProps {
  onBack: () => void;
}

const getSpleenSymptoms = (t: (key: string) => string) => [
  t('spleen.symptoms.fatigue'),
  t('spleen.symptoms.easy_bruising'),
  t('spleen.symptoms.frequent_infections'),
  t('spleen.symptoms.abdominal_pain'),
  t('spleen.symptoms.early_fullness'),
  t('spleen.symptoms.anemia'),
  t('spleen.symptoms.pale_skin'),
  t('spleen.symptoms.night_sweats'),
  t('spleen.symptoms.unexplained_weight_loss'),
];

export default function SpleenTracker(_props: SpleenTrackerProps) {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [spleenLogs, setSpleenLogs] = useState<SpleenEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [plateletCount, setPlateletCount] = useState('');
  const [whiteBloodCellCount, setWhiteBloodCellCount] = useState('');
  const [hemoglobinLevel, setHemoglobinLevel] = useState('');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [immuneStatus, setImmuneStatus] = useState<SpleenEntry['immuneStatus']>('normal');
  const [recentInfection, setRecentInfection] = useState(false);
  const [bruisingEasy, setBruisingEasy] = useState(false);
  const [fatigueLevel, setFatigueLevel] = useState(3);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('omni_spleen');
    if (saved) setSpleenLogs(JSON.parse(saved));
  }, []);

  useEffect(() => {
    localStorage.setItem('omni_spleen', JSON.stringify(spleenLogs));
  }, [spleenLogs]);

  const saveEntry = () => {
    const entry: SpleenEntry = {
      id: editingId || Date.now().toString(),
      date: selectedDate,
      plateletCount: plateletCount ? parseInt(plateletCount) : undefined,
      whiteBloodCellCount: whiteBloodCellCount ? parseInt(whiteBloodCellCount) : undefined,
      hemoglobinLevel: hemoglobinLevel ? parseFloat(hemoglobinLevel) : undefined,
      symptoms: selectedSymptoms,
      immuneStatus,
      recentInfection,
      bruisingEasy,
      fatigueLevel,
      notes: notes || undefined,
    };

    if (editingId) {
      setSpleenLogs(spleenLogs.map((l) => (l.id === editingId ? entry : l)));
    } else {
      const existing = spleenLogs.findIndex((l) => l.date === selectedDate);
      if (existing !== -1) {
        const updated = [...spleenLogs];
        updated[existing] = entry;
        setSpleenLogs(updated);
      } else {
        setSpleenLogs([entry, ...spleenLogs]);
      }
    }
    resetForm();
  };

  const deleteEntry = (id: string) => {
    setSpleenLogs(spleenLogs.filter((l) => l.id !== id));
  };

  const editEntry = (entry: SpleenEntry) => {
    setEditingId(entry.id);
    setSelectedDate(entry.date);
    setPlateletCount(entry.plateletCount?.toString() || '');
    setWhiteBloodCellCount(entry.whiteBloodCellCount?.toString() || '');
    setHemoglobinLevel(entry.hemoglobinLevel?.toString() || '');
    setSelectedSymptoms(entry.symptoms);
    setImmuneStatus(entry.immuneStatus);
    setRecentInfection(entry.recentInfection);
    setBruisingEasy(entry.bruisingEasy);
    setFatigueLevel(entry.fatigueLevel);
    setNotes(entry.notes || '');
    setShowForm(true);
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setSelectedDate(new Date().toISOString().split('T')[0]);
    setPlateletCount('');
    setWhiteBloodCellCount('');
    setHemoglobinLevel('');
    setSelectedSymptoms([]);
    setImmuneStatus('normal');
    setRecentInfection(false);
    setBruisingEasy(false);
    setFatigueLevel(3);
    setNotes('');
  };

  const toggleSymptom = (symptom: string) => {
    if (selectedSymptoms.includes(symptom)) {
      setSelectedSymptoms(selectedSymptoms.filter((s) => s !== symptom));
    } else {
      setSelectedSymptoms([...selectedSymptoms, symptom]);
    }
  };

  const getTodayLog = () => spleenLogs.find((l) => l.date === selectedDate);
  const getAveragePlatelets = () => {
    const logs = spleenLogs.filter((l) => l.plateletCount);
    if (logs.length === 0) return 0;
    const sum = logs.reduce((acc, l) => acc + (l.plateletCount || 0), 0);
    return Math.round(sum / logs.length);
  };
  const getSpleenHealthStatus = () => {
    const lastLog = spleenLogs[0];
    if (!lastLog) return { text: t('spleen.no_data'), color: 'text-gray-500' };
    if (lastLog.immuneStatus === 'compromised')
      return { text: t('spleen.immune_compromised'), color: 'text-red-600' };
    if (lastLog.immuneStatus === 'weakened')
      return { text: t('spleen.immune_weakened'), color: 'text-yellow-600' };
    if (lastLog.plateletCount && lastLog.plateletCount < 150)
      return { text: t('spleen.low_platelets'), color: 'text-orange-600' };
    return { text: t('spleen.good'), color: 'text-green-600' };
  };

  const todayLog = getTodayLog();
  const spleenSymptoms = getSpleenSymptoms(t);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-6"
      dir={isRTL ? 'rtl' : 'ltr'}
    >
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 text-sm border rounded-lg bg-white dark:bg-gray-900"
          />
          <button
            onClick={() => setShowForm(true)}
            className="px-4 py-1.5 bg-rose-600 text-white rounded-lg hover:bg-rose-700 flex items-center gap-2 text-sm"
          >
            <i className="fas fa-shield-virus text-xs"></i> {t('spleen.add_log')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border">
          <div className="text-xs text-gray-400 uppercase">
            {t('spleen.blood_health')}
          </div>
          <div className={`text-sm font-medium mt-1 ${getSpleenHealthStatus().color}`}>
            {getSpleenHealthStatus().text}
          </div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border">
          <div className="text-xs text-gray-400 uppercase">
            {t('spleen.avg_platelets')}
          </div>
          <div className="text-2xl font-light text-rose-600 mt-1">
            {getAveragePlatelets()} {t('spleen.k_ul')}
          </div>
          <div className="text-xs text-gray-400">
            {t('spleen.normal_range')}
          </div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border">
          <div className="text-xs text-gray-400 uppercase">
            {t('spleen.immune_status')}
          </div>
          <div className="text-2xl font-light text-purple-600 mt-1 capitalize">
            {todayLog ? t('spleen.immune.' + todayLog.immuneStatus) : '—'}
          </div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border">
          <div className="text-xs text-gray-400 uppercase">
            {t('spleen.total_logs')}
          </div>
          <div className="text-2xl font-light text-gray-700 mt-1">
            {spleenLogs.length}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border">
        <h3 className="font-medium mb-4 flex items-center gap-2">
          <i className="fas fa-calendar-day text-gray-400"></i>{' '}
          {t('spleen.blood_health')} - {selectedDate}
        </h3>
        {todayLog ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-red-50 rounded-lg text-center">
                <i className="fas fa-tint text-red-600"></i>
                <div className="text-2xl font-bold text-red-600 mt-1">
                  {todayLog.plateletCount || '—'}
                </div>
                <div className="text-xs text-gray-500">
                  {t('spleen.platelets')}
                </div>
              </div>
              <div className="p-3 bg-blue-50 rounded-lg text-center">
                <i className="fas fa-shield-virus text-blue-600"></i>
                <div className="text-2xl font-bold text-blue-600 mt-1">
                  {todayLog.whiteBloodCellCount || '—'}
                </div>
                <div className="text-xs text-gray-500">
                  {t('spleen.wbc')}
                </div>
              </div>
              <div className="p-3 bg-pink-50 rounded-lg text-center">
                <i className="fas fa-heart text-pink-600"></i>
                <div className="text-2xl font-bold text-pink-600 mt-1">
                  {todayLog.hemoglobinLevel || '—'}
                </div>
                <div className="text-xs text-gray-500">
                  {t('spleen.hemoglobin')}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg text-center bg-purple-50">
                <div className="text-sm mt-1 capitalize">
                  {t('spleen.immune.' + todayLog.immuneStatus)}
                </div>
                <div className="text-xs text-gray-500">
                  {t('spleen.immune_status')}
                </div>
              </div>
              <div className="p-3 rounded-lg text-center bg-yellow-50">
                <div className="text-sm mt-1">
                  {todayLog.fatigueLevel}/5
                </div>
                <div className="text-xs text-gray-500">
                  {t('spleen.fatigue_level')}
                </div>
              </div>
            </div>
            {(todayLog.recentInfection || todayLog.bruisingEasy) && (
              <div className="flex flex-wrap gap-2">
                {todayLog.recentInfection && (
                  <span className="px-2 py-1 text-xs bg-red-100 text-red-700 rounded-full">
                    {t('spleen.recent_infection')}
                  </span>
                )}
                {todayLog.bruisingEasy && (
                  <span className="px-2 py-1 text-xs bg-yellow-100 text-yellow-700 rounded-full">
                    {t('spleen.easy_bruising')}
                  </span>
                )}
              </div>
            )}
            {todayLog.symptoms.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {todayLog.symptoms.map((s) => (
                  <span
                    key={s}
                    className="px-2 py-1 text-xs bg-yellow-100 text-yellow-700 rounded-full"
                  >
                    {s}
                  </span>
                ))}
              </div>
            )}
            {todayLog.notes && (
              <div className="text-sm text-gray-500 italic p-3 bg-gray-50 rounded-lg">
                "{todayLog.notes}"
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => editEntry(todayLog)}
                className="px-3 py-1 text-xs bg-gray-100 rounded-lg"
              >
                {t('common.edit')}
              </button>
              <button
                onClick={() => deleteEntry(todayLog.id)}
                className="px-3 py-1 text-xs bg-gray-100 text-red-600 rounded-lg"
              >
                {t('common.delete')}
              </button>
            </div>
          </div>
        ) : (
          <div className="text-center py-8 text-gray-500">
            <i className="fas fa-shield-virus text-3xl mb-2 opacity-50"></i>
            <p>{t('spleen.no_entries')}</p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-3 text-sm text-rose-600 hover:underline"
            >
              {t('spleen.add_log')} -&gt;
            </button>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border overflow-hidden">
        <div className="px-6 py-4 border-b">
          <h3 className="font-medium">
            {t('spleen.blood_health')} {t('spleen.history')} ({spleenLogs.length}{' '}
            {t('spleen.entries')})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">
                  Date
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">
                  {t('spleen.platelets')}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">
                  {t('spleen.wbc')}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">
                  {t('spleen.immune_status')}
                </th>
                <th></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {spleenLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-gray-400">
                    {t('spleen.no_entries')}
                  </td>
                </tr>
              ) : (
                spleenLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50 transition">
                    <td className="px-6 py-3 text-sm text-gray-600">
                      {log.date}
                    </td>
                    <td className="px-6 py-3 text-sm">
                      {log.plateletCount ? String(log.plateletCount) : '—'}
                    </td>
                    <td className="px-6 py-3 text-sm">
                      {log.whiteBloodCellCount ? String(log.whiteBloodCellCount) : '—'}
                    </td>
                    <td className="px-6 py-3 text-sm capitalize">
                      {t('spleen.immune.' + log.immuneStatus)}
                    </td>
                    <td className="px-6 py-3 text-sm">
                      <button
                        onClick={() => editEntry(log)}
                        className="text-blue-500 hover:text-blue-700"
                      >
                        {t('common.edit')}
                      </button>
                    </td>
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
            <h4 className="font-medium text-sm">{t('spleen.tip_title')}</h4>
            <p className="text-xs text-gray-500">{t('spleen.tip_text')}</p>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto"
            onClick={resetForm}
          >
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="bg-white dark:bg-gray-900 rounded-2xl p-6 w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-medium mb-4">
                {editingId ? t('spleen.edit_log') : t('spleen.add_log')} -{' '}
                {selectedDate}
              </h3>
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">
                      {t('spleen.platelets')}
                    </label>
                    <input
                      type="number"
                      value={plateletCount}
                      onChange={(e) => setPlateletCount(e.target.value)}
                      placeholder={t('spleen.platelets_placeholder')}
                      className="w-full px-2 py-2 text-sm border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">
                      {t('spleen.wbc')}
                    </label>
                    <input
                      type="number"
                      value={whiteBloodCellCount}
                      onChange={(e) => setWhiteBloodCellCount(e.target.value)}
                      placeholder={t('spleen.wbc_placeholder')}
                      className="w-full px-2 py-2 text-sm border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">
                      {t('spleen.hemoglobin')}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={hemoglobinLevel}
                      onChange={(e) => setHemoglobinLevel(e.target.value)}
                      placeholder={t('spleen.hemoglobin_placeholder')}
                      className="w-full px-2 py-2 text-sm border rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">
                    {t('spleen.immune_status')}
                  </label>
                  <select
                    value={immuneStatus}
                    onChange={(e) => setImmuneStatus(e.target.value as SpleenEntry['immuneStatus'])}
                    className="w-full px-3 py-2 text-sm border rounded-lg"
                  >
                    <option value="normal">{t('spleen.immune.normal')}</option>
                    <option value="weakened">{t('spleen.immune.weakened')}</option>
                    <option value="compromised">{t('spleen.immune.compromised')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-2">
                    {t('spleen.fatigue_level')}: {fatigueLevel}/5
                  </label>
                  <input
                    type="range"
                    min="1"
                    max="5"
                    value={fatigueLevel}
                    onChange={(e) => setFatigueLevel(parseInt(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                    className="w-full"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 p-2 bg-gray-50 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recentInfection}
                      onChange={(e) => setRecentInfection(e.target.checked)}
                    />
                    <span className="text-sm">{t('spleen.recent_infection')}</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-gray-50 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bruisingEasy}
                      onChange={(e) => setBruisingEasy(e.target.checked)}
                    />
                    <span className="text-sm">{t('spleen.easy_bruising')}</span>
                  </label>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-2">
                    {t('spleen.symptoms_title')}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {spleenSymptoms.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => toggleSymptom(s)}
                        className={`px-2 py-1 text-xs rounded-full ${selectedSymptoms.includes(s) ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100'}`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('common.notes')}
                  rows={2}
                  className="w-full px-3 py-2 text-sm border rounded-lg resize-none"
                />
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={resetForm}
                  className="flex-1 px-4 py-2 border rounded-lg text-sm"
                >
                  {t('common.cancel')}
                </button>
                <button
                  onClick={saveEntry}
                  className="flex-1 px-4 py-2 bg-rose-600 text-white rounded-lg text-sm"
                >
                  {t('common.save')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
