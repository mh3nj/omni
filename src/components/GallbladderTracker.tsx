import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface GallbladderEntry {
  id: string;
  date: string;
  fattyFoodIntake: 'none' | 'low' | 'moderate' | 'high';
  gallstonePain: boolean;
  painLevel: number;
  painLocation: string;
  nauseaAfterEating: boolean;
  bileProduction: 'normal' | 'reduced' | 'excess';
  symptoms: string[];
  notes?: string;
}

interface GallbladderTrackerProps {
  onBack: () => void;
}

const getGallbladderSymptoms = (t: (key: string) => string) => [
  t('gallbladder.symptoms.abdominal_pain'),
  t('gallbladder.symptoms.nausea'),
  t('gallbladder.symptoms.vomiting'),
  t('gallbladder.symptoms.bloating'),
  t('gallbladder.symptoms.indigestion'),
  t('gallbladder.symptoms.fever'),
  t('gallbladder.symptoms.jaundice'),
  t('gallbladder.symptoms.dark_urine'),
  t('gallbladder.symptoms.pale_stool'),
  t('gallbladder.symptoms.chills'),
];

export default function GallbladderTracker(_props: GallbladderTrackerProps) {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';
  const [gallbladderLogs, setGallbladderLogs] = useState<GallbladderEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [fattyFoodIntake, setFattyFoodIntake] = useState<GallbladderEntry['fattyFoodIntake']>('none');
  const [gallstonePain, setGallstonePain] = useState(false);
  const [painLevel, setPainLevel] = useState(3);
  const [painLocation, setPainLocation] = useState('');
  const [nauseaAfterEating, setNauseaAfterEating] = useState(false);
  const [bileProduction, setBileProduction] = useState<GallbladderEntry['bileProduction']>('normal');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('omni_gallbladder');
    if (saved) setGallbladderLogs(JSON.parse(saved));
  }, []);

  useEffect(() => {
    localStorage.setItem('omni_gallbladder', JSON.stringify(gallbladderLogs));
  }, [gallbladderLogs]);

  const saveEntry = () => {
    const entry: GallbladderEntry = {
      id: editingId || Date.now().toString(),
      date: selectedDate,
      fattyFoodIntake,
      gallstonePain,
      painLevel: gallstonePain ? painLevel : 1,
      painLocation: painLocation || '',
      nauseaAfterEating,
      bileProduction,
      symptoms: selectedSymptoms,
      notes: notes || undefined,
    };

    if (editingId) {
      setGallbladderLogs(gallbladderLogs.map((l) => (l.id === editingId ? entry : l)));
    } else {
      const existing = gallbladderLogs.findIndex((l) => l.date === selectedDate);
      if (existing !== -1) {
        const updated = [...gallbladderLogs];
        updated[existing] = entry;
        setGallbladderLogs(updated);
      } else {
        setGallbladderLogs([entry, ...gallbladderLogs]);
      }
    }
    resetForm();
  };

  const deleteEntry = (id: string) => {
    setGallbladderLogs(gallbladderLogs.filter((l) => l.id !== id));
  };

  const editEntry = (entry: GallbladderEntry) => {
    setEditingId(entry.id);
    setSelectedDate(entry.date);
    setFattyFoodIntake(entry.fattyFoodIntake);
    setGallstonePain(entry.gallstonePain);
    setPainLevel(entry.painLevel);
    setPainLocation(entry.painLocation || '');
    setNauseaAfterEating(entry.nauseaAfterEating);
    setBileProduction(entry.bileProduction);
    setSelectedSymptoms(entry.symptoms);
    setNotes(entry.notes || '');
    setShowForm(true);
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setSelectedDate(new Date().toISOString().split('T')[0]);
    setFattyFoodIntake('none');
    setGallstonePain(false);
    setPainLevel(3);
    setPainLocation('');
    setNauseaAfterEating(false);
    setBileProduction('normal');
    setSelectedSymptoms([]);
    setNotes('');
  };

  const toggleSymptom = (symptom: string) => {
    if (selectedSymptoms.includes(symptom)) {
      setSelectedSymptoms(selectedSymptoms.filter((s) => s !== symptom));
    } else {
      setSelectedSymptoms([...selectedSymptoms, symptom]);
    }
  };

  const getTodayLog = () => gallbladderLogs.find((l) => l.date === selectedDate);
  const getPainFreeStreak = () => {
    let streak = 0;
    const sorted = [...gallbladderLogs].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
    for (const log of sorted) {
      if (!log.gallstonePain) streak++;
      else break;
    }
    return streak;
  };
  const getGallbladderHealthStatus = () => {
    const lastLog = gallbladderLogs[0];
    if (!lastLog) return { text: t('gallbladder.no_data'), color: 'text-gray-500' };
    if (lastLog.gallstonePain && lastLog.painLevel >= 4)
      return { text: t('gallbladder.severe_pain'), color: 'text-red-600' };
    if (lastLog.gallstonePain)
      return { text: t('gallbladder.pain_present'), color: 'text-yellow-600' };
    if (lastLog.fattyFoodIntake === 'high')
      return { text: t('gallbladder.high_fat_diet'), color: 'text-orange-600' };
    return { text: t('gallbladder.good'), color: 'text-green-600' };
  };

  const todayLog = getTodayLog();
  const gallbladderSymptoms = getGallbladderSymptoms(t);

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
            className='px-4 py-1.5 bg-amber-600 text-white rounded-lg hover:bg-amber-700 flex items-center gap-2 text-sm'
          >
            <i className='fas fa-droplet text-xs'></i> {t('gallbladder.add_log')}
          </button>
        </div>
      </div>

      <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('gallbladder.gallbladder_health')}
          </div>
          <div
            className={`text-sm font-medium mt-1 ${getGallbladderHealthStatus().color}`}
          >
            {getGallbladderHealthStatus().text}
          </div>
        </div>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('gallbladder.pain_free_streak')}
          </div>
          <div className='text-2xl font-light text-green-600 mt-1'>
            {getPainFreeStreak()} {t('common.days')}
          </div>
        </div>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('gallbladder.bile_status')}
          </div>
          <div className='text-2xl font-light text-amber-600 mt-1 capitalize'>
            {todayLog ? t(`gallbladder.bile.${todayLog.bileProduction}`) : '—'}
          </div>
        </div>
        <div className='bg-white dark:bg-gray-900 rounded-xl p-4 shadow-sm border'>
          <div className='text-xs text-gray-400 uppercase'>
            {t('gallbladder.total_logs')}
          </div>
          <div className='text-2xl font-light text-gray-700 mt-1'>
            {gallbladderLogs.length}
          </div>
        </div>
      </div>

      <div className='bg-white dark:bg-gray-900 rounded-xl p-6 shadow-sm border'>
        <h3 className='font-medium mb-4 flex items-center gap-2'>
          <i className='fas fa-calendar-day text-gray-400'></i>{' '}
          {t('gallbladder.gallbladder_health')} - {selectedDate}
        </h3>
        {todayLog ? (
          <div className='space-y-4'>
            <div className='grid grid-cols-2 gap-3'>
              <div
                className={`p-3 rounded-lg text-center ${!todayLog.gallstonePain ? 'bg-green-100' : 'bg-red-100'}`}
              >
                <i className='fas fa-bolt text-lg'></i>
                <div className='text-sm mt-1'>{t('gallbladder.gallstone_pain')}</div>
                <div className='text-xs'>
                  {todayLog.gallstonePain
                    ? `✓ ${t('gallbladder.pain_level')}: ${todayLog.painLevel}/5`
                    : `✗ ${t('gallbladder.none')}`}
                </div>
              </div>
              <div className='p-3 rounded-lg text-center bg-amber-50'>
                <i className='fas fa-utensils text-amber-600'></i>
                <div className='text-sm mt-1'>
                  {t('gallbladder.fatty_food_intake')}
                </div>
                <div className='text-xs capitalize'>
                  {t(`gallbladder.fat.${todayLog.fattyFoodIntake}`)}
                </div>
              </div>
              <div className='p-3 rounded-lg text-center bg-blue-50'>
                <i className='fas fa-droplet text-blue-600'></i>
                <div className='text-sm mt-1'>
                  {t('gallbladder.bile_status')}
                </div>
                <div className='text-xs capitalize'>
                  {t(`gallbladder.bile.${todayLog.bileProduction}`)}
                </div>
              </div>
              <div className='p-3 rounded-lg text-center bg-purple-50'>
                <i className='fas fa-utensil-spoon text-purple-600'></i>
                <div className='text-sm mt-1'>
                  {t('gallbladder.nausea_after_eating')}
                </div>
                <div className='text-xs'>
                  {todayLog.nauseaAfterEating ? `✓ ${t('gallbladder.yes')}` : `✗ ${t('gallbladder.no')}`}
                </div>
              </div>
            </div>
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
            <i className='fas fa-droplet text-3xl mb-2 opacity-50'></i>
            <p>{t('gallbladder.no_entries')}</p>
            <button
              onClick={() => setShowForm(true)}
              className='mt-3 text-sm text-amber-600 hover:underline'
            >
              {t('gallbladder.add_log')} →
            </button>
          </div>
        )}
      </div>

      <div className='bg-white dark:bg-gray-900 rounded-xl shadow-sm border overflow-hidden'>
        <div className='px-6 py-4 border-b'>
          <h3 className='font-medium'>
            {t('gallbladder.gallbladder_health')} {t('gallbladder.history')} ({gallbladderLogs.length}{' '}
            {t('gallbladder.entries')})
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
                  {t('gallbladder.gallstone_pain')}
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase'>
                  {t('gallbladder.fatty_food_intake')}
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase'>
                  {t('gallbladder.bile_status')}
                </th>
                <th></th>
              </tr>
            </thead>
            <tbody className='divide-y'>
              {gallbladderLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className='px-6 py-8 text-center text-gray-400'
                  >
                    {t('gallbladder.no_entries')}
                  </td>
                </tr>
              ) : (
                gallbladderLogs.map((log) => (
                  <tr key={log.id} className='hover:bg-gray-50 transition'>
                    <td className='px-6 py-3 text-sm text-gray-600'>
                      {log.date}
                    </td>
                    <td className='px-6 py-3 text-sm'>
                      {log.gallstonePain ? `${t('gallbladder.pain_level')}: ${log.painLevel}/5` : `✗ ${t('gallbladder.none')}`}
                    </td>
                    <td className='px-6 py-3 text-sm capitalize'>
                      {t(`gallbladder.fat.${log.fattyFoodIntake}`)}
                    </td>
                    <td className='px-6 py-3 text-sm capitalize'>
                      {t(`gallbladder.bile.${log.bileProduction}`)}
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
            <h4 className='font-medium text-sm'>{t('gallbladder.tip_title')}</h4>
            <p className='text-xs text-gray-500'>{t('gallbladder.tip_text')}</p>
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
                {editingId ? t('gallbladder.edit_log') : t('gallbladder.add_log')} -{' '}
                {selectedDate}
              </h3>
              <div className='space-y-4'>
                <div>
                  <label className='block text-xs text-gray-500 mb-1'>
                    {t('gallbladder.fatty_food_intake')}
                  </label>
                  <select
                    value={fattyFoodIntake}
                    onChange={(e) => setFattyFoodIntake(e.target.value as any)}
                    className='w-full px-3 py-2 text-sm border rounded-lg'
                  >
                    <option value='none'>{t('gallbladder.fat.none')}</option>
                    <option value='low'>{t('gallbladder.fat.low')}</option>
                    <option value='moderate'>{t('gallbladder.fat.moderate')}</option>
                    <option value='high'>{t('gallbladder.fat.high')}</option>
                  </select>
                </div>
                <label className='flex items-center justify-between p-3 bg-gray-50 rounded-lg cursor-pointer'>
                  <span>
                    <i className='fas fa-bolt mr-2'></i>
                    {t('gallbladder.gallstone_pain_today')}
                  </span>
                  <input
                    type='checkbox'
                    checked={gallstonePain}
                    onChange={(e) => setGallstonePain(e.target.checked)}
                    className='w-5 h-5'
                  />
                </label>
                {gallstonePain && (
                  <>
                    <div>
                      <label className='block text-xs text-gray-500 mb-2'>
                        {t('gallbladder.pain_level')}: {painLevel}/5
                      </label>
                      <input
                        type='range'
                        min='1'
                        max='5'
                        value={painLevel}
                        onChange={(e) => setPainLevel(parseInt(e.target.value) as any)}
                        className='w-full'
                      />
                    </div>
                    <div>
                      <label className='block text-xs text-gray-500 mb-1'>
                        {t('gallbladder.pain_location')}
                      </label>
                      <input
                        type='text'
                        value={painLocation}
                        onChange={(e) => setPainLocation(e.target.value)}
                        placeholder={t('gallbladder.pain_location_placeholder')}
                        className='w-full px-3 py-2 text-sm border rounded-lg'
                      />
                    </div>
                  </>
                )}
                <label className='flex items-center justify-between p-3 bg-gray-50 rounded-lg cursor-pointer'>
                  <span>
                    <i className='fas fa-utensil-spoon mr-2'></i>
                    {t('gallbladder.nausea_after_eating')}
                  </span>
                  <input
                    type='checkbox'
                    checked={nauseaAfterEating}
                    onChange={(e) => setNauseaAfterEating(e.target.checked)}
                    className='w-5 h-5'
                  />
                </label>
                <div>
                  <label className='block text-xs text-gray-500 mb-1'>
                    {t('gallbladder.bile_status')}
                  </label>
                  <select
                    value={bileProduction}
                    onChange={(e) => setBileProduction(e.target.value as any)}
                    className='w-full px-3 py-2 text-sm border rounded-lg'
                  >
                    <option value='normal'>{t('gallbladder.bile.normal')}</option>
                    <option value='reduced'>{t('gallbladder.bile.reduced')}</option>
                    <option value='excess'>{t('gallbladder.bile.excess')}</option>
                  </select>
                </div>
                <div>
                  <label className='block text-xs text-gray-500 mb-2'>
                    {t('gallbladder.symptoms_title')}
                  </label>
                  <div className='flex flex-wrap gap-2'>
                    {gallbladderSymptoms.map((s) => (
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
                  className='flex-1 px-4 py-2 bg-amber-600 text-white rounded-lg text-sm'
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
