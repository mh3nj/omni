import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface LungsEntry {
  id: string;
  date: string;
  oxygenSaturation?: number;
  restingBreathRate?: number;
  exerciseBreathRate?: number;
  breathingExercises: boolean;
  exerciseMinutes?: number;
  symptoms: string[];
  smokingStatus: 'none' | 'light' | 'moderate' | 'heavy';
  coughType: 'none' | 'dry' | 'chronic';
  notes?: string;
}

interface LungsTrackerProps {
  onBack: () => void;
}

const getLungsSymptoms = (t: (key: string) => string) => [
  t('lungs.symptoms.shortness_of_breath'),
  t('lungs.symptoms.chest_tightness'),
  t('lungs.symptoms.wheezing'),
  t('lungs.symptoms.chronic_cough'),
  t('lungs.symptoms.fatigue'),
  t('lungs.symptoms.chest_pain'),
  t('lungs.symptoms.mucus'),
  t('lungs.symptoms.breath_exertion'),
  t('lungs.symptoms.night_sweats'),
  t('lungs.symptoms.hoarse_voice'),
];

export default function LungsTracker(_props: LungsTrackerProps) {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [lungsLogs, setLungsLogs] = useState<LungsEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [oxygenSaturation, setOxygenSaturation] = useState('');
  const [restingBreathRate, setRestingBreathRate] = useState('');
  const [exerciseBreathRate, setExerciseBreathRate] = useState('');
  const [breathingExercises, setBreathingExercises] = useState(false);
  const [exerciseMinutes, setExerciseMinutes] = useState('');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [smokingStatus, setSmokingStatus] = useState<LungsEntry['smokingStatus']>('none');
  const [coughType, setCoughType] = useState<LungsEntry['coughType']>('chronic');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('omni_lungs');
    if (saved) setLungsLogs(JSON.parse(saved));
  }, []);

  useEffect(() => {
    localStorage.setItem('omni_lungs', JSON.stringify(lungsLogs));
  }, [lungsLogs]);

  const saveEntry = () => {
    const entry: LungsEntry = {
      id: editingId || Date.now().toString(),
      date: selectedDate,
      oxygenSaturation: oxygenSaturation ? parseInt(oxygenSaturation) : undefined,
      restingBreathRate: restingBreathRate ? parseInt(restingBreathRate) : undefined,
      exerciseBreathRate: exerciseBreathRate ? parseInt(exerciseBreathRate) : undefined,
      breathingExercises,
      exerciseMinutes: exerciseMinutes ? parseInt(exerciseMinutes) : undefined,
      symptoms: selectedSymptoms,
      smokingStatus,
      coughType,
      notes: notes || undefined,
    };

    if (editingId) {
      setLungsLogs(lungsLogs.map((l) => (l.id === editingId ? entry : l)));
    } else {
      const existing = lungsLogs.findIndex((l) => l.date === selectedDate);
      if (existing !== -1) {
        const updated = [...lungsLogs];
        updated[existing] = entry;
        setLungsLogs(updated);
      } else {
        setLungsLogs([entry, ...lungsLogs]);
      }
    }
    resetForm();
  };

  const deleteEntry = (id: string) => {
    setLungsLogs(lungsLogs.filter((l) => l.id !== id));
  };

  const editEntry = (entry: LungsEntry) => {
    setEditingId(entry.id);
    setSelectedDate(entry.date);
    setOxygenSaturation(entry.oxygenSaturation?.toString() || '');
    setRestingBreathRate(entry.restingBreathRate?.toString() || '');
    setExerciseBreathRate(entry.exerciseBreathRate?.toString() || '');
    setBreathingExercises(entry.breathingExercises);
    setExerciseMinutes(entry.exerciseMinutes?.toString() || '');
    setSelectedSymptoms(entry.symptoms);
    setSmokingStatus(entry.smokingStatus);
    setCoughType(entry.coughType);
    setNotes(entry.notes || '');
    setShowForm(true);
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setSelectedDate(new Date().toISOString().split('T')[0]);
    setOxygenSaturation('');
    setRestingBreathRate('');
    setExerciseBreathRate('');
    setBreathingExercises(false);
    setExerciseMinutes('');
    setSelectedSymptoms([]);
    setSmokingStatus('none');
    setCoughType('none');
    setNotes('');
  };

  const toggleSymptom = (symptom: string) => {
    if (selectedSymptoms.includes(symptom)) {
      setSelectedSymptoms(selectedSymptoms.filter((s) => s !== symptom));
    } else {
      setSelectedSymptoms([...selectedSymptoms, symptom]);
    }
  };

  const getTodayLog = () => lungsLogs.find((l) => l.date === selectedDate);
  const getNonSmokingStreak = () => {
    let streak = 0;
    const sorted = [...lungsLogs].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
    for (const log of sorted) {
      if (log.smokingStatus === 'none') streak++;
      else break;
    }
    return streak;
  };
  const getAverageO2 = () => {
    const logs = lungsLogs.filter((l) => l.oxygenSaturation);
    if (logs.length === 0) return 0;
    const sum = logs.reduce((acc, l) => acc + (l.oxygenSaturation || 0), 0);
    return Math.round(sum / logs.length);
  };
  const getLungsHealthStatus = () => {
    const lastLog = lungsLogs[0];
    if (!lastLog) return { text: t('lungs.no_data'), color: 'text-gray-500' };
    if (lastLog.oxygenSaturation && lastLog.oxygenSaturation < 94)
      return { text: t('lungs.low_oxygen'), color: 'text-red-600' };
    if (lastLog.symptoms.length > 2)
      return { text: t('lungs.multiple_symptoms'), color: 'text-yellow-600' };
    if (lastLog.smokingStatus !== 'none')
      return { text: t('lungs.smoking_risk'), color: 'text-orange-600' };
    return { text: t('lungs.good'), color: 'text-green-600' };
  };

  const todayLog = getTodayLog();
  const lungsSymptoms = getLungsSymptoms(t);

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
            className='px-4 py-1.5 bg-sky-600 text-white rounded-lg hover:bg-sky-700 flex items-center gap-2 text-sm'
          >
            <i className='fas fa-lungs text-xs'></i> {t('lungs.add_log')}
          </button>
        </div>
      </div>

      <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('lungs.respiratory_health')}
          </div>
          <div
            className={`text-sm font-medium mt-1 ${getLungsHealthStatus().color}`}
          >
            {getLungsHealthStatus().text}
          </div>
        </div>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('lungs.non_smoking_streak')}
          </div>
          <div className='text-2xl font-light text-green-600 mt-1'>
            {getNonSmokingStreak()} {t('common.days')}
          </div>
        </div>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('lungs.avg_oxygen')}
          </div>
          <div className='text-2xl font-light text-blue-600 mt-1'>
            {getAverageO2()}%
          </div>
          <div className='text-xs text-gray-400'>
            {t('lungs.target_oxygen')}
          </div>
        </div>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('lungs.total_logs')}
          </div>
          <div className='text-2xl font-light text-gray-700 mt-1'>
            {lungsLogs.length}
          </div>
        </div>
      </div>

      <div className='bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border'>
        <h3 className='font-medium mb-4 flex items-center gap-2'>
          <i className='fas fa-calendar-day text-gray-400'></i>{' '}
          {t('lungs.respiratory_health')} - {selectedDate}
        </h3>
        {todayLog ? (
          <div className='space-y-4'>
            <div className='grid grid-cols-2 gap-3'>
              <div className='p-3 bg-blue-50 rounded-lg text-center'>
                <i className='fas fa-lungs text-blue-600'></i>
                <div className='text-2xl font-bold text-blue-600 mt-1'>
                  {todayLog.oxygenSaturation || '—'}%
                </div>
                <div className='text-xs text-gray-500'>
                  {t('lungs.oxygen_saturation')}
                </div>
              </div>
              <div className='p-3 bg-green-50 rounded-lg text-center'>
                <i className='fas fa-heartbeat text-green-600'></i>
                <div className='text-2xl font-bold text-green-600 mt-1'>
                  {todayLog.restingBreathRate || '—'} {t('lungs.bpm')}
                </div>
                <div className='text-xs text-gray-500'>
                  {t('lungs.resting_breath_rate')}
                </div>
              </div>
              <div className='p-3 bg-purple-50 rounded-lg text-center'>
                <i className='fas fa-smoking-ban text-purple-600'></i>
                <div className='text-sm font-medium mt-1 capitalize'>
                  {t(`lungs.smoking.${todayLog.smokingStatus}`)}
                </div>
                <div className='text-xs text-gray-500'>
                  {t('lungs.smoking_status')}
                </div>
              </div>
              <div className='p-3 bg-orange-50 rounded-lg text-center'>
                <i className='fas fa-head-side-cough text-orange-600'></i>
                <div className='text-sm font-medium mt-1 capitalize'>
                  {t(`lungs.cough.${todayLog.coughType}`)}
                </div>
                <div className='text-xs text-gray-500'>
                  {t('lungs.cough_type')}
                </div>
              </div>
            </div>
            {todayLog.breathingExercises && (
              <div className='p-2 bg-green-100 text-green-700 rounded-lg text-sm'>
                <i className='fas fa-check-circle mr-2'></i>
                {t('lungs.breathing_exercises_done')}
              </div>
            )}
            {todayLog.exerciseMinutes && (
              <div className='p-2 bg-blue-100 text-blue-700 rounded-lg text-sm'>
                <i className='fas fa-running mr-2'></i>
                {todayLog.exerciseMinutes} {t('common.minutes')} {t('lungs.pulmonary_exercise')}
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
            <i className='fas fa-lungs text-3xl mb-2 opacity-50'></i>
            <p>{t('lungs.no_entries')}</p>
            <button
              onClick={() => setShowForm(true)}
              className='mt-3 text-sm text-sky-600 hover:underline'
            >
              {t('lungs.add_log')} →
            </button>
          </div>
        )}
      </div>

      <div className='bg-white dark:bg-gray-900 rounded-xl shadow-sm border overflow-hidden'>
        <div className='px-6 py-4 border-b'>
          <h3 className='font-medium'>
            {t('lungs.respiratory_health')} {t('lungs.history')} ({lungsLogs.length}{' '}
            {t('lungs.entries')})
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
                  {t('lungs.oxygen_saturation')}
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase'>
                  {t('lungs.smoking_status')}
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase'>
                  {t('lungs.cough_type')}
                </th>
                <th></th>
              </tr>
            </thead>
            <tbody className='divide-y'>
              {lungsLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className='px-6 py-8 text-center text-gray-400'
                  >
                    {t('lungs.no_entries')}
                  </td>
                </tr>
              ) : (
                lungsLogs.map((log) => (
                  <tr key={log.id} className='hover:bg-gray-50 transition'>
                    <td className='px-6 py-3 text-sm text-gray-600'>
                      {log.date}
                    </td>
                    <td className='px-6 py-3 text-sm'>
                      {log.oxygenSaturation ? `${log.oxygenSaturation}%` : '—'}
                    </td>
                    <td className='px-6 py-3 text-sm capitalize'>
                      {t(`lungs.smoking.${log.smokingStatus}`)}
                    </td>
                    <td className='px-6 py-3 text-sm capitalize'>
                      {t(`lungs.cough.${log.coughType}`)}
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
            <h4 className='font-medium text-sm'>{t('lungs.tip_title')}</h4>
            <p className='text-xs text-gray-500'>{t('lungs.tip_text')}</p>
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
                {editingId ? t('lungs.edit_log') : t('lungs.add_log')} -{' '}
                {selectedDate}
              </h3>
              <div className='space-y-4'>
                <div className='grid grid-cols-2 gap-3'>
                  <div>
                    <label className='block text-xs text-gray-500 mb-1'>
                      {t('lungs.oxygen_saturation')} (%)
                    </label>
                    <input
                      type='number'
                      value={oxygenSaturation}
                      onChange={(e) => setOxygenSaturation(e.target.value)}
                      placeholder={t('lungs.oxygen_placeholder')}
                      min='70'
                      max='100'
                      className='w-full px-3 py-2 text-sm border rounded-lg'
                    />
                  </div>
                  <div>
                    <label className='block text-xs text-gray-500 mb-1'>
                      {t('lungs.resting_breath_rate')}
                    </label>
                    <input
                      type='number'
                      value={restingBreathRate}
                      onChange={(e) => setRestingBreathRate(e.target.value)}
                      placeholder={t('lungs.resting_breath_placeholder')}
                      className='w-full px-3 py-2 text-sm border rounded-lg'
                    />
                  </div>
                </div>
                <div>
                  <label className='block text-xs text-gray-500 mb-1'>
                    {t('lungs.exercise_breath_rate')}
                  </label>
                  <input
                    type='number'
                    value={exerciseBreathRate}
                    onChange={(e) => setExerciseBreathRate(e.target.value)}
                    placeholder={t('lungs.exercise_breath_placeholder')}
                    className='w-full px-3 py-2 text-sm border rounded-lg'
                  />
                </div>
                <div>
                  <label className='block text-xs text-gray-500 mb-1'>
                    {t('lungs.smoking_status')}
                  </label>
                  <select
                    value={smokingStatus}
                    onChange={(e) => setSmokingStatus(e.target.value as any)}
                    className='w-full px-3 py-2 text-sm border rounded-lg'
                  >
                    <option value='none'>{t('lungs.smoking.none')}</option>
                    <option value='light'>{t('lungs.smoking.light')}</option>
                    <option value='moderate'>{t('lungs.smoking.moderate')}</option>
                    <option value='heavy'>{t('lungs.smoking.heavy')}</option>
                  </select>
                </div>
                <div>
                  <label className='block text-xs text-gray-500 mb-1'>
                    {t('lungs.cough_type')}
                  </label>
                  <select
                    value={coughType}
                    onChange={(e) => setCoughType(e.target.value as any)}
                    className='w-full px-3 py-2 text-sm border rounded-lg'
                  >
                    <option value='none'>{t('lungs.cough.none')}</option>
                    <option value='dry'>{t('lungs.cough.dry')}</option>
                    <option value='chronic'>{t('lungs.cough.chronic')}</option>
                  </select>
                </div>
                <label className='flex items-center justify-between p-3 bg-gray-50 rounded-lg cursor-pointer'>
                  <span>
                    <i className='fas fa-wind mr-2'></i>
                    {t('lungs.breathing_exercises')}
                  </span>
                  <input
                    type='checkbox'
                    checked={breathingExercises}
                    onChange={(e) => setBreathingExercises(e.target.checked)}
                    className='w-5 h-5'
                  />
                </label>
                <div>
                  <label className='block text-xs text-gray-500 mb-1'>
                    {t('lungs.pulmonary_exercise')} ({t('common.minutes')})
                  </label>
                  <input
                    type='number'
                    value={exerciseMinutes}
                    onChange={(e) => setExerciseMinutes(e.target.value)}
                    placeholder={t('lungs.exercise_minutes_placeholder')}
                    className='w-full px-3 py-2 text-sm border rounded-lg'
                  />
                </div>
                <div>
                  <label className='block text-xs text-gray-500 mb-2'>
                    {t('lungs.symptoms_title')}
                  </label>
                  <div className='flex flex-wrap gap-2'>
                    {lungsSymptoms.map((s) => (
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
                  className='flex-1 px-4 py-2 bg-sky-600 text-white rounded-lg text-sm'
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
