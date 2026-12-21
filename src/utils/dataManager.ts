// Data structure for all tracker data
export interface OmniData {
  glucose: any[];
  bloodPressure: any[];
  water: any[];
  food: any[];
  sleep: any[];
  activity: any[];
  habits: any[];
  dental: any[];
  weight: any[];
  vision: any[];
  visionExams: any[];
  hearingTests: any[];
  hearingTinnitus: any[];
  hearingNoise: any[];
  skinWounds: any[];
  skinDaily: any[];
  reproductiveCycles: any[];
  reproductiveSexual: any[];
  bladderUrination: any[];
  bladderUTI: any[];
  nails: any[];
  nailsFungal: any[];
  liver: any[];
  intestines: any[];
  lungs: any[];
  spleen: any[];
  gallbladder: any[];
  smallIntestine: any[];
  largeIntestine: any[];
  customHabits: any[];
  customFoods: any[];
  appointments: any[];
  insulinSites: any[];
  footDiary: any[];
  labResults: any[];
  pills: any[];
  pillLogs: any[];
  voiceCommands: any[];
  meditationSessions: any[];
  barbershop: any[];
  boneCracking: any[];
  caffeine: any[];
  forgetfulness: any[];
  growthReadings: any[];
  growthWritings: any[];
  growthFunActivities: any[];
  growthSocialInteractions: any[];
  hair: any[];
  handGesture: any[];
  hygiene: any[];
  saltSugar: any[];
  userName: string;
  userHeight: string;
  lastExport: string;
  version: string;
}

export const STORAGE_KEYS = {
  GLUCOSE: 'omni_glucose',
  BLOOD_PRESSURE: 'omni_bp',
  WATER: 'omni_water',
  FOOD: 'omni_meals',
  SLEEP: 'omni_sleep',
  ACTIVITY: 'omni_activity',
  HABITS: 'omni_habits',
  DENTAL: 'omni_dental',
  WEIGHT: 'omni_weight',
  VISION: 'omni_vision_prescriptions',
  VISION_EXAMS: 'omni_vision_exams',
  HEARING_TESTS: 'omni_hearing_tests',
  HEARING_TINNITUS: 'omni_tinnitus',
  HEARING_NOISE: 'omni_noise_exposure',
  SKIN_WOUNDS: 'omni_skin_wounds',
  SKIN_DAILY: 'omni_skin_daily',
  REPRODUCTIVE_CYCLES: 'omni_cycles',
  REPRODUCTIVE_SEXUAL: 'omni_sexual',
  BLADDER_URINATION: 'omni_urination',
  BLADDER_UTI: 'omni_uti',
  NAILS: 'omni_nails',
  NAILS_FUNGAL: 'omni_fungal',
  LIVER: 'omni_liver',
  INTESTINES: 'omni_intestines',
  LUNGS: 'omni_lungs',
  SPLEEN: 'omni_spleen',
  GALLBLADDER: 'omni_gallbladder',
  SMALL_INTESTINE: 'omni_small_intestine',
  LARGE_INTESTINE: 'omni_large_intestine',
  CUSTOM_HABITS: 'omni_custom_habits',
  CUSTOM_FOODS: 'omni_custom_foods',
  APPOINTMENTS: 'omni_appointments',
  INSULIN_SITES: 'omni_insulin_sites',
  FOOT_DIARY: 'omni_foot_diary',
  LAB_RESULTS: 'omni_lab_results',
  PILLS: 'omni_pills',
  PILL_LOGS: 'omni_pill_logs',
  VOICE_COMMANDS: 'omni_voice_commands',
  MEDITATION_SESSIONS: 'omni_meditation_sessions',
  BARBERSHOP: 'omni_barbershop',
  BONE_CRACKING: 'omni_bone_cracking',
  CAFFEINE: 'omni_caffeine',
  FORGETFULNESS: 'omni_forgetfulness',
  GROWTH_READINGS: 'omni_readings',
  GROWTH_WRITINGS: 'omni_writings',
  GROWTH_FUN: 'omni_fun_activities',
  GROWTH_SOCIAL: 'omni_social_interactions',
  HAIR: 'omni_hair',
  HAND_GESTURE: 'omni_hand_gesture',
  HYGIENE: 'omni_hygiene',
  SALT_SUGAR: 'omni_salt_sugar',
  USER_NAME: 'omni_user_name',
  USER_HEIGHT: 'omni_user_height',
  USER_SETTINGS: 'omni_settings',
};

export const TRACKER_NAMES = {
  glucose: 'trackers.glucose',
  bloodPressure: 'trackers.blood_pressure',
  water: 'trackers.water',
  food: 'trackers.food',
  sleep: 'trackers.sleep',
  activity: 'trackers.activity',
  habits: 'trackers.habits',
  dental: 'trackers.dental',
  weight: 'trackers.weight',
  vision: 'trackers.vision',
  hearing: 'trackers.hearing',
  skin: 'trackers.skin',
  reproductive: 'trackers.reproductive',
  bladder: 'trackers.bladder',
  nails: 'trackers.nails',
  liver: 'trackers.liver',
  intestines: 'trackers.intestines',
  lungs: 'trackers.lungs',
  spleen: 'trackers.spleen',
  gallbladder: 'trackers.gallbladder',
  smallIntestine: 'trackers.small_intestine',
  largeIntestine: 'trackers.large_intestine',
  caffeine: 'trackers.caffeine',
  saltSugar: 'trackers.salt_sugar',
  hygiene: 'trackers.hygiene',
  barber: 'trackers.barbershop',
  meditation: 'trackers.meditation',
  growth: 'trackers.growth',
  forgetfulness: 'trackers.forgetfulness',
  hand: 'trackers.hand_therapy',
  hair: 'trackers.hair',
  boneCracking: 'trackers.bone_cracking',
  pills: 'trackers.pills',
  doctor: 'trackers.doctor_appointments',
  insulin: 'trackers.insulin_rotator',
  foot: 'trackers.foot_diary',
  labs: 'trackers.lab_results',
  voice: 'trackers.voice_log',
};

// Export all data to JSON
export const exportAllData = (_selectedTrackers?: string[]): OmniData => {
  const data: OmniData = {
    glucose: JSON.parse(localStorage.getItem(STORAGE_KEYS.GLUCOSE) || '[]'),
    bloodPressure: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.BLOOD_PRESSURE) || '[]',
    ),
    water: JSON.parse(localStorage.getItem(STORAGE_KEYS.WATER) || '[]'),
    food: JSON.parse(localStorage.getItem(STORAGE_KEYS.FOOD) || '[]'),
    sleep: JSON.parse(localStorage.getItem(STORAGE_KEYS.SLEEP) || '[]'),
    activity: JSON.parse(localStorage.getItem(STORAGE_KEYS.ACTIVITY) || '[]'),
    habits: JSON.parse(localStorage.getItem(STORAGE_KEYS.HABITS) || '[]'),
    dental: JSON.parse(localStorage.getItem(STORAGE_KEYS.DENTAL) || '[]'),
    weight: JSON.parse(localStorage.getItem(STORAGE_KEYS.WEIGHT) || '[]'),
    vision: JSON.parse(localStorage.getItem(STORAGE_KEYS.VISION) || '[]'),
    visionExams: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.VISION_EXAMS) || '[]',
    ),
    hearingTests: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.HEARING_TESTS) || '[]',
    ),
    hearingTinnitus: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.HEARING_TINNITUS) || '[]',
    ),
    hearingNoise: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.HEARING_NOISE) || '[]',
    ),
    skinWounds: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.SKIN_WOUNDS) || '[]',
    ),
    skinDaily: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.SKIN_DAILY) || '[]',
    ),
    reproductiveCycles: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.REPRODUCTIVE_CYCLES) || '[]',
    ),
    reproductiveSexual: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.REPRODUCTIVE_SEXUAL) || '[]',
    ),
    bladderUrination: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.BLADDER_URINATION) || '[]',
    ),
    bladderUTI: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.BLADDER_UTI) || '[]',
    ),
    nails: JSON.parse(localStorage.getItem(STORAGE_KEYS.NAILS) || '[]'),
    nailsFungal: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.NAILS_FUNGAL) || '[]',
    ),
    liver: JSON.parse(localStorage.getItem(STORAGE_KEYS.LIVER) || '[]'),
    intestines: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.INTESTINES) || '[]',
    ),
    lungs: JSON.parse(localStorage.getItem(STORAGE_KEYS.LUNGS) || '[]'),
    spleen: JSON.parse(localStorage.getItem(STORAGE_KEYS.SPLEEN) || '[]'),
    gallbladder: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.GALLBLADDER) || '[]',
    ),
    smallIntestine: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.SMALL_INTESTINE) || '[]',
    ),
    largeIntestine: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.LARGE_INTESTINE) || '[]',
    ),
    customHabits: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.CUSTOM_HABITS) || '[]',
    ),
    customFoods: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.CUSTOM_FOODS) || '[]',
    ),
    appointments: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.APPOINTMENTS) || '[]',
    ),
    insulinSites: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.INSULIN_SITES) || '[]',
    ),
    footDiary: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.FOOT_DIARY) || '[]',
    ),
    labResults: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.LAB_RESULTS) || '[]',
    ),
    pills: JSON.parse(localStorage.getItem(STORAGE_KEYS.PILLS) || '[]'),
    pillLogs: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.PILL_LOGS) || '[]',
    ),
    voiceCommands: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.VOICE_COMMANDS) || '[]',
    ),
    meditationSessions: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.MEDITATION_SESSIONS) || '[]',
    ),
    barbershop: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.BARBERSHOP) || '[]',
    ),
    boneCracking: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.BONE_CRACKING) || '[]',
    ),
    caffeine: JSON.parse(localStorage.getItem(STORAGE_KEYS.CAFFEINE) || '[]'),
    forgetfulness: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.FORGETFULNESS) || '[]',
    ),
    growthReadings: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.GROWTH_READINGS) || '[]',
    ),
    growthWritings: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.GROWTH_WRITINGS) || '[]',
    ),
    growthFunActivities: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.GROWTH_FUN) || '[]',
    ),
    growthSocialInteractions: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.GROWTH_SOCIAL) || '[]',
    ),
    hair: JSON.parse(localStorage.getItem(STORAGE_KEYS.HAIR) || '[]'),
    handGesture: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.HAND_GESTURE) || '[]',
    ),
    hygiene: JSON.parse(localStorage.getItem(STORAGE_KEYS.HYGIENE) || '[]'),
    saltSugar: JSON.parse(
      localStorage.getItem(STORAGE_KEYS.SALT_SUGAR) || '[]',
    ),
    userName: localStorage.getItem(STORAGE_KEYS.USER_NAME) || '',
    userHeight: localStorage.getItem(STORAGE_KEYS.USER_HEIGHT) || '',
    lastExport: new Date().toISOString(),
    version: '1.0.0',
  };
  return data;
};

// Import data from JSON file
export const importAllData = (data: OmniData) => {
  if (data.glucose)
    localStorage.setItem(STORAGE_KEYS.GLUCOSE, JSON.stringify(data.glucose));
  if (data.bloodPressure)
    localStorage.setItem(
      STORAGE_KEYS.BLOOD_PRESSURE,
      JSON.stringify(data.bloodPressure),
    );
  if (data.water)
    localStorage.setItem(STORAGE_KEYS.WATER, JSON.stringify(data.water));
  if (data.food)
    localStorage.setItem(STORAGE_KEYS.FOOD, JSON.stringify(data.food));
  if (data.sleep)
    localStorage.setItem(STORAGE_KEYS.SLEEP, JSON.stringify(data.sleep));
  if (data.activity)
    localStorage.setItem(STORAGE_KEYS.ACTIVITY, JSON.stringify(data.activity));
  if (data.habits)
    localStorage.setItem(STORAGE_KEYS.HABITS, JSON.stringify(data.habits));
  if (data.dental)
    localStorage.setItem(STORAGE_KEYS.DENTAL, JSON.stringify(data.dental));
  if (data.weight)
    localStorage.setItem(STORAGE_KEYS.WEIGHT, JSON.stringify(data.weight));
  if (data.vision)
    localStorage.setItem(STORAGE_KEYS.VISION, JSON.stringify(data.vision));
  if (data.visionExams)
    localStorage.setItem(
      STORAGE_KEYS.VISION_EXAMS,
      JSON.stringify(data.visionExams),
    );
  if (data.hearingTests)
    localStorage.setItem(
      STORAGE_KEYS.HEARING_TESTS,
      JSON.stringify(data.hearingTests),
    );
  if (data.hearingTinnitus)
    localStorage.setItem(
      STORAGE_KEYS.HEARING_TINNITUS,
      JSON.stringify(data.hearingTinnitus),
    );
  if (data.hearingNoise)
    localStorage.setItem(
      STORAGE_KEYS.HEARING_NOISE,
      JSON.stringify(data.hearingNoise),
    );
  if (data.skinWounds)
    localStorage.setItem(
      STORAGE_KEYS.SKIN_WOUNDS,
      JSON.stringify(data.skinWounds),
    );
  if (data.skinDaily)
    localStorage.setItem(
      STORAGE_KEYS.SKIN_DAILY,
      JSON.stringify(data.skinDaily),
    );
  if (data.reproductiveCycles)
    localStorage.setItem(
      STORAGE_KEYS.REPRODUCTIVE_CYCLES,
      JSON.stringify(data.reproductiveCycles),
    );
  if (data.reproductiveSexual)
    localStorage.setItem(
      STORAGE_KEYS.REPRODUCTIVE_SEXUAL,
      JSON.stringify(data.reproductiveSexual),
    );
  if (data.bladderUrination)
    localStorage.setItem(
      STORAGE_KEYS.BLADDER_URINATION,
      JSON.stringify(data.bladderUrination),
    );
  if (data.bladderUTI)
    localStorage.setItem(
      STORAGE_KEYS.BLADDER_UTI,
      JSON.stringify(data.bladderUTI),
    );
  if (data.nails)
    localStorage.setItem(STORAGE_KEYS.NAILS, JSON.stringify(data.nails));
  if (data.nailsFungal)
    localStorage.setItem(
      STORAGE_KEYS.NAILS_FUNGAL,
      JSON.stringify(data.nailsFungal),
    );
  if (data.liver)
    localStorage.setItem(STORAGE_KEYS.LIVER, JSON.stringify(data.liver));
  if (data.intestines)
    localStorage.setItem(
      STORAGE_KEYS.INTESTINES,
      JSON.stringify(data.intestines),
    );
  if (data.lungs)
    localStorage.setItem(STORAGE_KEYS.LUNGS, JSON.stringify(data.lungs));
  if (data.spleen)
    localStorage.setItem(STORAGE_KEYS.SPLEEN, JSON.stringify(data.spleen));
  if (data.gallbladder)
    localStorage.setItem(
      STORAGE_KEYS.GALLBLADDER,
      JSON.stringify(data.gallbladder),
    );
  if (data.smallIntestine)
    localStorage.setItem(
      STORAGE_KEYS.SMALL_INTESTINE,
      JSON.stringify(data.smallIntestine),
    );
  if (data.largeIntestine)
    localStorage.setItem(
      STORAGE_KEYS.LARGE_INTESTINE,
      JSON.stringify(data.largeIntestine),
    );
  if (data.customHabits)
    localStorage.setItem(
      STORAGE_KEYS.CUSTOM_HABITS,
      JSON.stringify(data.customHabits),
    );
  if (data.customFoods)
    localStorage.setItem(
      STORAGE_KEYS.CUSTOM_FOODS,
      JSON.stringify(data.customFoods),
    );
  if (data.appointments)
    localStorage.setItem(
      STORAGE_KEYS.APPOINTMENTS,
      JSON.stringify(data.appointments),
    );
  if (data.insulinSites)
    localStorage.setItem(
      STORAGE_KEYS.INSULIN_SITES,
      JSON.stringify(data.insulinSites),
    );
  if (data.footDiary)
    localStorage.setItem(
      STORAGE_KEYS.FOOT_DIARY,
      JSON.stringify(data.footDiary),
    );
  if (data.labResults)
    localStorage.setItem(
      STORAGE_KEYS.LAB_RESULTS,
      JSON.stringify(data.labResults),
    );
  if (data.pills)
    localStorage.setItem(STORAGE_KEYS.PILLS, JSON.stringify(data.pills));
  if (data.pillLogs)
    localStorage.setItem(
      STORAGE_KEYS.PILL_LOGS,
      JSON.stringify(data.pillLogs),
    );
  if (data.voiceCommands)
    localStorage.setItem(
      STORAGE_KEYS.VOICE_COMMANDS,
      JSON.stringify(data.voiceCommands),
    );
  if (data.meditationSessions)
    localStorage.setItem(
      STORAGE_KEYS.MEDITATION_SESSIONS,
      JSON.stringify(data.meditationSessions),
    );
  if (data.barbershop)
    localStorage.setItem(
      STORAGE_KEYS.BARBERSHOP,
      JSON.stringify(data.barbershop),
    );
  if (data.boneCracking)
    localStorage.setItem(
      STORAGE_KEYS.BONE_CRACKING,
      JSON.stringify(data.boneCracking),
    );
  if (data.caffeine)
    localStorage.setItem(
      STORAGE_KEYS.CAFFEINE,
      JSON.stringify(data.caffeine),
    );
  if (data.forgetfulness)
    localStorage.setItem(
      STORAGE_KEYS.FORGETFULNESS,
      JSON.stringify(data.forgetfulness),
    );
  if (data.growthReadings)
    localStorage.setItem(
      STORAGE_KEYS.GROWTH_READINGS,
      JSON.stringify(data.growthReadings),
    );
  if (data.growthWritings)
    localStorage.setItem(
      STORAGE_KEYS.GROWTH_WRITINGS,
      JSON.stringify(data.growthWritings),
    );
  if (data.growthFunActivities)
    localStorage.setItem(
      STORAGE_KEYS.GROWTH_FUN,
      JSON.stringify(data.growthFunActivities),
    );
  if (data.growthSocialInteractions)
    localStorage.setItem(
      STORAGE_KEYS.GROWTH_SOCIAL,
      JSON.stringify(data.growthSocialInteractions),
    );
  if (data.hair)
    localStorage.setItem(STORAGE_KEYS.HAIR, JSON.stringify(data.hair));
  if (data.handGesture)
    localStorage.setItem(
      STORAGE_KEYS.HAND_GESTURE,
      JSON.stringify(data.handGesture),
    );
  if (data.hygiene)
    localStorage.setItem(
      STORAGE_KEYS.HYGIENE,
      JSON.stringify(data.hygiene),
    );
  if (data.saltSugar)
    localStorage.setItem(
      STORAGE_KEYS.SALT_SUGAR,
      JSON.stringify(data.saltSugar),
    );
  if (data.userName)
    localStorage.setItem(STORAGE_KEYS.USER_NAME, data.userName);
  if (data.userHeight)
    localStorage.setItem(STORAGE_KEYS.USER_HEIGHT, data.userHeight);
};

// Clear all data
export const clearAllData = () => {
  Object.values(STORAGE_KEYS).forEach((key) => {
    localStorage.removeItem(key);
  });
};

// Get settings
export interface OmniSettings {
  language: string;
  theme: string;
  backupInterval: number;
  lastBackup: string;
  autoSave: boolean;
  selectedTrackersForExport: string[];
  version: number;
}

const CURRENT_SETTINGS_VERSION = 2;

const DEFAULT_SETTINGS: OmniSettings = {
  language: 'en',
  theme: 'light',
  backupInterval: 0,
  lastBackup: '',
  autoSave: true,
  selectedTrackersForExport: Object.keys(TRACKER_NAMES),
  version: CURRENT_SETTINGS_VERSION,
};

export const getSettings = (): OmniSettings => {
  const saved = localStorage.getItem(STORAGE_KEYS.USER_SETTINGS);
  if (saved) {
    const parsed = JSON.parse(saved);
    const merged: OmniSettings = { ...DEFAULT_SETTINGS, ...parsed };
    // One-time migration: pick up trackers added after this settings version.
    if (parsed.version !== CURRENT_SETTINGS_VERSION) {
      merged.selectedTrackersForExport = [
        ...new Set([
          ...(parsed.selectedTrackersForExport ?? []),
          ...Object.keys(TRACKER_NAMES),
        ]),
      ];
      merged.version = CURRENT_SETTINGS_VERSION;
    }
    return merged;
  }
  return DEFAULT_SETTINGS;
};

export const saveSettings = (settings: OmniSettings) => {
  localStorage.setItem(STORAGE_KEYS.USER_SETTINGS, JSON.stringify(settings));
};
