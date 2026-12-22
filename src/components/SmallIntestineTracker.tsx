import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface SmallIntestineEntry {
  id: string;
  date: string;
  nutrientAbsorption: 'good' | 'fair' | 'poor';
  digestiveComfort: number;
  foodIntolerances: string[];
  symptoms: string[];
  mealsPerDay: number;
  supplementIntake: boolean;
  notes?: string;
}

interface SmallIntestineTrackerProps {
  onBack: () => void;
}

const getSmallIntestineSymptoms = (t: (key: string) => string) => [
  t('small_intestine.symptoms.bloating'),
  t('small_intestine.symptoms.diarrhea'),
  t('small_intestine.symptoms.bone_pain'),
];

const getCommonIntolerances = (t: (key: string) => string) => [
  t('small_intestine.intolerances.gluten'),
  t('small_intestine.intolerances.lactose'),
  t('small_intestine.intolerances.fodmap'),
  t('small_intestine.intolerances.nuts'),
  t('small_intestine.intolerances.soy'),
  t('small_intestine.intolerances.eggs'),
  t('small_intestine.intolerances.shellfish'),
  t('small_intestine.intolerances.corn'),
];

export default function SmallIntestineTracker(_props: SmallIntestineTrackerProps) {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [logs, setLogs] = useState<SmallIntestineEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [nutrientAbsorption, setNutrientAbsorption] = useState<SmallIntestineEntry['nutrientAbsorption']>('good');
  const [digestiveComfort, setDigestiveComfort] = useState(3);
  const [selectedIntolerances, setSelectedIntolerances] = useState<string[]>([]);
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [mealsPerDay, setMealsPerDay] = useState('');
  const [supplementIntake, setSupplementIntake] = useState(false);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('omni_small_intestine');
    if (saved) setLogs(JSON.parse(saved));
  }, []);

  useEffect(() => {
    localStorage.setItem('omni_small_intestine', JSON.stringify(logs));
  }, [logs]);

  const saveEntry = () => {
    const entry: SmallIntestineEntry = {
      id: editingId || Date.now().toString(),
      date: selectedDate,
      nutrientAbsorption,
      digestiveComfort,
      foodIntolerances: selectedIntolerances,
      symptoms: selectedSymptoms,
      mealsPerDay: parseInt(mealsPerDay) || 0,
      supplementIntake,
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

  const deleteEntry = (id: string) => {
    setLogs(logs.filter((l) => l.id !== id));
  };

  const editEntry = (entry: SmallIntestineEntry) => {
    setEditingId(entry.id);
    setSelectedDate(entry.date);
    setNutrientAbsorption(entry.nutrientAbsorption);
    setDigestiveComfort(entry.digestiveComfort);
    setSelectedIntolerances(entry.foodIntolerances);
    setSelectedSymptoms(entry.symptoms);
    setMealsPerDay(entry.mealsPerDay.toString());
    setSupplementIntake(entry.supplementIntake);
    setNotes(entry.notes || '');
    setShowForm(true);
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setSelectedDate(new Date().toISOString().split('T')[0]);
    setNutrientAbsorption('good');
    setDigestiveComfort(3);
    setSelectedIntolerances([]);
    setSelectedSymptoms([]);
    setMealsPerDay('');
    setSupplementIntake(false);
    setNotes('');
  };

  const toggleIntolerance = (intolerance: string) => {
    if (selectedIntolerances.includes(intolerance)) {
      setSelectedIntolerances(selectedIntolerances.filter((i) => i !== intolerance));
    } else {
      setSelectedIntolerances([...selectedIntolerances, intolerance]);
    }
  };

  const toggleSymptom = (symptom: string) => {
    if (selectedSymptoms.includes(symptom)) {
      setSelectedSymptoms(selectedSymptoms.filter((s) => s !== symptom));
    } else {
      setSelectedSymptoms([...selectedSymptoms, symptom]);
    }
  };

  const getTodayLog = () => logs.find((l) => l.date === selectedDate);
  const getAverageComfort = () => {
    if (logs.length === 0) return 0;
    const sum = logs.reduce((acc, l) => acc + l.digestiveComfort, 0);
    return (sum / logs.length).toFixed(1);
  };
  const getHealthStatus = () => {
    const lastLog = logs[0];
    if (!lastLog) return { text: t('small_intestine.no_data'), color: 'text-gray-500' };
    if (lastLog.nutrientAbsorption === 'poor')
      return { text: t('small_intestine.poor_absorption'), color: 'text-red-600' };
    if (lastLog.nutrientAbsorption === 'fair')
      return { text: t('small_intestine.fair_absorption'), color: 'text-yellow-600' };
    return { text: t('small_intestine.good_absorption'), color: 'text-green-600' };
  };

  const todayLog = getTodayLog();
  const symptoms = getSmallIntestineSymptoms(t);
  const intolerances = getCommonIntolerances(t);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className='space-y-6'
      dir={isRTL ? 'rtl' : 'ltr'}
    >
      <div className='flex items-center justify-between flex-wrap gap-4'>
        <div className='flex items-center gap-3'>
          <input
            type='date'
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className='px-3 py-1.5 text-sm border rounded-lg bg-white dark:bg-gray-900'
          />
          <button
            onClick={() => setShowForm(true)}
            className='px-4 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center gap-2 text-sm'
          >
            <i className='fas fa-utensil-spoon text-xs'></i> {t('small_intestine.add_log')}
          </button>
        </div>
      </div>

      <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('small_intestine.nutrient_absorption')}
          </div>
          <div
            className={`text-sm font-medium mt-1 ${getHealthStatus().color}`}
          >
            {getHealthStatus().text}
          </div>
        </div>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('small_intestine.avg_comfort')}
          </div>
          <div className='text-2xl font-light text-emerald-600 mt-1'>
            {getAverageComfort()}/5
          </div>
        </div>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('small_intestine.active_intolerances')}
          </div>
          <div className='text-2xl font-light text-orange-600 mt-1'>
            {todayLog?.foodIntolerances.length || 0}
          </div>
        </div>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('small_intestine.total_logs')}
          </div>
          <div className='text-2xl font-light text-gray-700 mt-1'>
            {logs.length}
          </div>
        </div>
      </div>

      <div className='bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border'>
        <h3 className='font-medium mb-4 flex items-center gap-2'>
          <i className='fas fa-calendar-day text-gray-400'></i>{' '}
          {t('small_intestine.title')} - {selectedDate}
        </h3>
        {todayLog ? (
          <div className='space-y-4'>
            <div className='grid grid-cols-2 gap-3'>
              <div className='p-3 bg-emerald-50 rounded-lg text-center'>
                <i className='fas fa-utensil-spoon text-emerald-600'></i>
                <div className='text-sm font-medium mt-1 capitalize'>
                  {t(`small_intestine.absorption.${todayLog.nutrientAbsorption}`)}
                </div>
                <div className='text-xs text-gray-500'>
                  {t('small_intestine.nutrient_absorption')}
                </div>
              </div>
              <div className='p-3 bg-blue-50 rounded-lg text-center'>
                <i className='fas fa-heart text-blue-600'></i>
                <div className='text-2xl font-bold text-blue-600 mt-1'>
                  {todayLog.digestiveComfort}/5
                </div>
                <div className='text-xs text-gray-500'>
                  {t('small_intestine.digestive_comfort')}
                </div>
              </div>
              <div className='p-3 bg-purple-50 rounded-lg text-center'>
                <i className='fas fa-utensils text-purple-600'></i>
                <div className='text-2xl font-bold text-purple-600 mt-1'>
                  {todayLog.mealsPerDay}
                </div>
                <div className='text-xs text-gray-500'>
                  {t('small_intestine.meals_per_day')}
                </div>
              </div>
              <div className='p-3 bg-yellow-50 rounded-lg text-center'>
                <i className='fas fa-pills text-yellow-600'></i>
                <div className='text-sm font-medium mt-1'>
                  {todayLog.supplementIntake ? `✓ ${t('small_intestine.yes')}` : `✗ ${t('small_intestine.no')}`}
                </div>
                <div className='text-xs text-gray-500'>
                  {t('small_intestine.supplements')}
                </div>
              </div>
            </div>
            {todayLog.foodIntolerances.length > 0 && (
              <div>
                <div className='text-xs text-gray-400 mb-1'>{t('small_intestine.intolerances_title')}</div>
                <div className='flex flex-wrap gap-1'>
                  {todayLog.foodIntolerances.map((i) => (
                    <span
                      key={i}
                      className='px-2 py-1 text-xs bg-orange-100 text-orange-700 rounded-full'
                    >
                      ⚠️ {i}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {todayLog.symptoms.length > 0 && (
              <div className='flex flex-wrap gap-1'>
                {todayLog.symptoms.map((s) => (
                  <span
                    key={s}
                    className='px-2 py-1 text-xs bg-yellow-100 text-yellow-700 rounded-full'
                  >
                    {s}
                  </span>
                ))}
              </div>
            )}
            {todayLog.notes && (
              <div className='text-sm text-gray-500 italic p-3 bg-gray-50 rounded-lg'>
                "{todayLog.notes}"
              </div>
            )}
            <div className='flex gap-2'>
              <button
                onClick={() => editEntry(todayLog)}
                className='px-3 py-1 text-xs bg-gray-100 rounded-lg'
              >
                {t('common.edit')}
              </button>
              <button
                onClick={() => deleteEntry(todayLog.id)}
                className='px-3 py-1 text-xs bg-gray-100 text-red-600 rounded-lg'
              >
                {t('common.delete')}
              </button>
            </div>
          </div>
        ) : (
          <div className='text-center py-8 text-gray-500'>
            <i className='fas fa-utensil-spoon text-3xl mb-2 opacity-50'></i>
            <p>{t('small_intestine.no_entries')}</p>
            <button
              onClick={() => setShowForm(true)}
              className='mt-3 text-sm text-emerald-600 hover:underline'
            >
              {t('small_intestine.add_log')} →
            </button>
          </div>
        )}
      </div>

      <div className='bg-white dark:bg-gray-900 rounded-xl shadow-sm border overflow-hidden'>
        <div className='px-6 py-4 border-b'>
          <h3 className='font-medium'>
            {t('small_intestine.history')} ({logs.length}{' '}
            {t('small_intestine.entries')})
          </h3>
        </div>
        <div className='overflow-x-auto'>
          <table className='w-full'>
            <thead className='bg-gray-50'>
              <tr>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase'>
                  {t('glucose.date_time')?.split(' ')[0] || 'Date'}
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase'>
                  {t('small_intestine.nutrient_absorption')}
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase'>
                  {t('small_intestine.digestive_comfort')}
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase'>
                  {t('small_intestine.intolerances_title')}
                </th>
                <th></th>
              </tr>
            </thead>
            <tbody className='divide-y'>
              {logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className='px-6 py-8 text-center text-gray-400'
                  >
                    {t('small_intestine.no_entries')}
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className='hover:bg-gray-50 transition'>
                    <td className='px-6 py-3 text-sm text-gray-600'>
                      {log.date}
                    </td>
                    <td className='px-6 py-3 text-sm capitalize'>
                      {t(`small_intestine.absorption.${log.nutrientAbsorption}`)}
                    </td>
                    <td className='px-6 py-3 text-sm'>
                      {log.digestiveComfort}/5
                    </td>
                    <td className='px-6 py-3 text-sm'>
                      {log.foodIntolerances.length > 0
                        ? log.foodIntolerances.join(', ')
                        : '—'}
                    </td>
                    <td className='px-6 py-3 text-sm'>
                      <button
                        onClick={() => editEntry(log)}
                        className='text-blue-500 hover:text-blue-700'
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

      <div className='bg-gray-50 dark:bg-gray-900/50 rounded-xl p-4 border'>
        <div className='flex gap-3'>
          <i className='fas fa-info-circle text-gray-400 text-sm mt-0.5'></i>
          <div>
            <h4 className='font-medium text-sm'>{t('small_intestine.tip_title')}</h4>
            <p className='text-xs text-gray-500'>{t('small_intestine.tip_text')}</p>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className='fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto'
            onClick={resetForm}
          >
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className='bg-white dark:bg-gray-900 rounded-2xl p-6 w-full max-w-md'
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className='font-medium mb-4'>
                {editingId ? t('common.edit') : t('small_intestine.add_log')} -{' '}
                {selectedDate}
              </h3>
              <div className='space-y-4'>
                <div>
                  <label className='block text-xs text-gray-500 mb-1'>
                    {t('small_intestine.nutrient_absorption')}
                  </label>
                  <select
                    value={nutrientAbsorption}
                    onChange={(e) => setNutrientAbsorption(e.target.value as any)}
                    className='w-full px-3 py-2 text-sm border rounded-lg'
                  >
                    <option value='good'>{t('small_intestine.absorption.good')}</option>
                    <option value='fair'>{t('small_intestine.absorption.fair')}</option>
                    <option value='poor'>{t('small_intestine.absorption.poor')}</option>
                  </select>
                </div>
                <div>
                  <label className='block text-xs text-gray-500 mb-2'>
                    {t('small_intestine.digestive_comfort')}: {digestiveComfort}/5
                  </label>
                  <input
                    type='range'
                    min='1'
                    max='5'
                    value={digestiveComfort}
                    onChange={(e) => setDigestiveComfort(parseInt(e.target.value) as any)}
                    className='w-full'
                  />
                </div>
                <div>
                  <label className='block text-xs text-gray-500 mb-1'>
                    {t('small_intestine.meals_per_day')}
                  </label>
                  <input
                    type='number'
                    value={mealsPerDay}
                    onChange={(e) => setMealsPerDay(e.target.value)}
                    placeholder={t('small_intestine.meals_placeholder')}
                    min='0'
                    max='10'
                    className='w-full px-3 py-2 text-sm border rounded-lg'
                  />
                </div>
                <label className='flex items-center justify-between p-3 bg-gray-50 rounded-lg cursor-pointer'>
                  <span>
                    <i className='fas fa-pills mr-2'></i>
                    {t('small_intestine.supplement_intake')}
                  </span>
                  <input
                    type='checkbox'
                    checked={supplementIntake}
                    onChange={(e) => setSupplementIntake(e.target.checked)}
                    className='w-5 h-5'
                  />
                </label>
                <div>
                  <label className='block text-xs text-gray-500 mb-2'>
                    {t('small_intestine.intolerances_title')}
                  </label>
                  <div className='flex flex-wrap gap-2'>
                    {intolerances.map((i) => (
                      <button
                        key={i}
                        type='button'
                        onClick={() => toggleIntolerance(i)}
                        className={`px-2 py-1 text-xs rounded-full ${selectedIntolerances.includes(i) ? 'bg-orange-100 text-orange-700' : 'bg-gray-100'}`}
                      >
                        {i}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className='block text-xs text-gray-500 mb-2'>
                    {t('small_intestine.symptoms_title')}
                  </label>
                  <div className='flex flex-wrap gap-2'>
                    {symptoms.map((s) => (
                      <button
                        key={s}
                        type='button'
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
                  className='w-full px-3 py-2 text-sm border rounded-lg resize-none'
                />
              </div>
              <div className='flex gap-3 mt-6'>
                <button
                  onClick={resetForm}
                  className='flex-1 px-4 py-2 border rounded-lg text-sm'
                >
                  {t('common.cancel')}
                </button>
                <button
                  onClick={saveEntry}
                  className='flex-1 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm'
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
