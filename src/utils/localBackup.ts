// Enhanced local backup system with ZIP export/import

import JSZip from 'jszip';

export interface LocalBackup {
  id: string;
  name: string;
  timestamp: string;
  size: number;
  data: Record<string, any>;
}

const BACKUP_KEY = 'omni_backup_history';

// All localStorage keys that should be backed up
const ALL_OMNI_KEYS = [
  'omni_glucose', 'omni_bp', 'omni_water', 'omni_meals',
  'omni_sleep', 'omni_activity', 'omni_habits', 'omni_dental',
  'omni_weight', 'omni_vision_prescriptions', 'omni_vision_exams',
  'omni_hearing_tests', 'omni_tinnitus', 'omni_noise_exposure',
  'omni_skin_wounds', 'omni_skin_daily',
  'omni_cycles', 'omni_sexual', 'omni_urination', 'omni_uti',
  'omni_nails', 'omni_fungal', 'omni_liver', 'omni_intestines',
  'omni_lungs', 'omni_spleen', 'omni_gallbladder',
  'omni_small_intestine', 'omni_large_intestine',
  'omni_pills', 'omni_pill_logs', 'omni_appointments',
  'omni_foot_diary', 'omni_lab_results', 'omni_voice_commands',
  'omni_voice_recordings',
  'omni_insulin_sites', 'omni_meditation_sessions',
  'omni_readings', 'omni_writings', 'omni_fun_activities',
  'omni_social_interactions', 'omni_hair', 'omni_bone_cracking',
  'omni_caffeine', 'omni_salt_sugar', 'omni_forgetfulness',
  'omni_barbershop', 'omni_hand_gesture', 'omni_hygiene',
  'omni_custom_habits', 'omni_custom_foods',
  'omni_user_name', 'omni_user_height', 'omni_settings',
  'omni_cloud_config', 'theme', 'omni_core_v1',
  'omni_health_ingest_v1', 'omni_health_mapping',
];

// Get all saved backups
export const getAllLocalBackups = (): LocalBackup[] => {
  const saved = localStorage.getItem(BACKUP_KEY);
  if (saved) return JSON.parse(saved);
  return [];
};

// Collect all data from localStorage
const collectAllData = (): Record<string, any> => {
  const allData: Record<string, any> = {};
  ALL_OMNI_KEYS.forEach((key) => {
    const data = localStorage.getItem(key);
    if (data) {
      try {
        allData[key] = JSON.parse(data);
      } catch {
        allData[key] = data; // Store as string if not JSON
      }
    }
  });
  return allData;
};

// Restore data to localStorage
const restoreAllData = (data: Record<string, any>) => {
  Object.entries(data).forEach(([key, value]) => {
    if (value !== null && value !== undefined) {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    }
  });
};

// Save a new backup
export const saveLocalBackup = (name: string): LocalBackup | null => {
  const allData = collectAllData();

  const backup: LocalBackup = {
    id: Date.now().toString(),
    name: name || `Backup_${new Date().toLocaleDateString()}`,
    timestamp: new Date().toISOString(),
    size: JSON.stringify(allData).length,
    data: allData,
  };

  const existingBackups = getAllLocalBackups();
  existingBackups.unshift(backup);
  const trimmed = existingBackups.slice(0, 20);
  localStorage.setItem(BACKUP_KEY, JSON.stringify(trimmed));

  return backup;
};

// Restore from a specific backup
export const restoreLocalBackup = (backupId: string): boolean => {
  const backups = getAllLocalBackups();
  const backup = backups.find((b) => b.id === backupId);
  if (!backup) return false;

  restoreAllData(backup.data);
  return true;
};

// Delete a backup
export const deleteLocalBackup = (backupId: string): boolean => {
  const backups = getAllLocalBackups();
  const filtered = backups.filter((b) => b.id !== backupId);
  localStorage.setItem(BACKUP_KEY, JSON.stringify(filtered));
  return true;
};

// Export backup as ZIP file
export const exportBackupToZip = async (backupId: string): Promise<boolean> => {
  const backups = getAllLocalBackups();
  const backup = backups.find((b) => b.id === backupId);
  if (!backup) return false;

  const zip = new JSZip();

  // Add metadata
  zip.file('metadata.json', JSON.stringify({
    name: backup.name,
    timestamp: backup.timestamp,
    version: '3.0.0',
    keys: Object.keys(backup.data),
  }, null, 2));

  // Add each data category as separate JSON file
  const categories: Record<string, string[]> = {
    'vitals': ['omni_glucose', 'omni_bp', 'omni_water'],
    'food': ['omni_meals', 'omni_custom_foods'],
    'sleep_activity': ['omni_sleep', 'omni_activity', 'omni_habits', 'omni_custom_habits'],
    'dental_weight': ['omni_dental', 'omni_weight'],
    'vision_hearing': ['omni_vision_prescriptions', 'omni_vision_exams', 'omni_hearing_tests', 'omni_tinnitus', 'omni_noise_exposure'],
    'organs': ['omni_liver', 'omni_intestines', 'omni_lungs', 'omni_spleen', 'omni_gallbladder', 'omni_small_intestine', 'omni_large_intestine'],
    'reproductive_bladder': ['omni_cycles', 'omni_sexual', 'omni_urination', 'omni_uti'],
    'skin_nails': ['omni_skin_wounds', 'omni_skin_daily', 'omni_nails', 'omni_fungal'],
    'medications': ['omni_pills', 'omni_pill_logs', 'omni_appointments', 'omni_insulin_sites', 'omni_lab_results', 'omni_foot_diary'],
    'lifestyle': ['omni_caffeine', 'omni_salt_sugar', 'omni_hygiene', 'omni_barbershop', 'omni_meditation_sessions', 'omni_hand_gesture', 'omni_hair', 'omni_bone_cracking', 'omni_forgetfulness'],
    'growth': ['omni_readings', 'omni_writings', 'omni_fun_activities', 'omni_social_interactions'],
    'voice': ['omni_voice_commands', 'omni_voice_recordings'],
    'notes_tasks': ['omni_core_v1'],
    'settings': ['omni_user_name', 'omni_user_height', 'omni_settings', 'omni_cloud_config', 'theme'],
  };

  for (const [catName, keys] of Object.entries(categories)) {
    const catData: Record<string, any> = {};
    keys.forEach(key => {
      if (backup.data[key] !== undefined) {
        catData[key] = backup.data[key];
      }
    });
    if (Object.keys(catData).length > 0) {
      zip.file(`${catName}.json`, JSON.stringify(catData, null, 2));
    }
  }

  // Also add a full dump
  zip.file('full_dump.json', JSON.stringify(backup.data, null, 2));

  // Generate ZIP
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `omni_backup_${backup.name.replace(/[^a-zA-Z0-9]/g, '_')}.zip`;
  a.click();
  URL.revokeObjectURL(url);

  return true;
};

// Export latest backup as ZIP
export const exportLatestBackupAsZip = async (): Promise<boolean> => {
  const backups = getAllLocalBackups();
  if (backups.length === 0) return false;
  return exportBackupToZip(backups[0].id);
};

// Create and immediately export a fresh backup as ZIP
export const createAndExportZip = async (name: string): Promise<boolean> => {
  const backup = saveLocalBackup(name);
  if (!backup) return false;
  return exportBackupToZip(backup.id);
};

// Import backup from ZIP file
export const importBackupFromZip = async (file: File): Promise<{ success: boolean; message: string }> => {
  try {
    const zip = await JSZip.loadAsync(file);

    // Try to read the full dump first
    const fullDumpFile = zip.file('full_dump.json');
    if (fullDumpFile) {
      const content = await fullDumpFile.async('string');
      const data = JSON.parse(content);
      restoreAllData(data);

      // Also save as a local backup
      const metaFile = zip.file('metadata.json');
      let backupName = `Imported_${new Date().toLocaleDateString()}`;
      if (metaFile) {
        const meta = JSON.parse(await metaFile.async('string'));
        backupName = `Imported_${meta.name || backupName}`;
      }

      const newBackup: LocalBackup = {
        id: Date.now().toString(),
        name: backupName,
        timestamp: new Date().toISOString(),
        size: JSON.stringify(data).length,
        data,
      };
      const existingBackups = getAllLocalBackups();
      existingBackups.unshift(newBackup);
      localStorage.setItem(BACKUP_KEY, JSON.stringify(existingBackups.slice(0, 20)));

      return { success: true, message: `Backup imported successfully! Restored ${Object.keys(data).length} data categories.` };
    }

    // If no full dump, try to combine category files
    const allData: Record<string, any> = {};
    const files = Object.keys(zip.files);
    for (const fileName of files) {
      if (fileName.endsWith('.json') && fileName !== 'metadata.json') {
        const fileData = zip.file(fileName);
        if (fileData) {
          const content = await fileData.async('string');
          const parsed = JSON.parse(content);
          Object.assign(allData, parsed);
        }
      }
    }

    if (Object.keys(allData).length > 0) {
      restoreAllData(allData);

      const newBackup: LocalBackup = {
        id: Date.now().toString(),
        name: `Imported_${new Date().toLocaleDateString()}`,
        timestamp: new Date().toISOString(),
        size: JSON.stringify(allData).length,
        data: allData,
      };
      const existingBackups = getAllLocalBackups();
      existingBackups.unshift(newBackup);
      localStorage.setItem(BACKUP_KEY, JSON.stringify(existingBackups.slice(0, 20)));

      return { success: true, message: `Backup imported! Restored ${Object.keys(allData).length} data categories from ${files.length} files.` };
    }

    return { success: false, message: 'No valid data found in the ZIP file.' };
  } catch (error) {
    return { success: false, message: `Failed to import: ${error instanceof Error ? error.message : 'Unknown error'}` };
  }
};

// Legacy JSON import
export const importBackupFromFile = (file: File): Promise<boolean> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const backup = JSON.parse(e.target?.result as string);
        if (backup.data) {
          restoreAllData(backup.data);

          const newBackup: LocalBackup = {
            id: Date.now().toString(),
            name: `Imported_${backup.name || new Date().toLocaleDateString()}`,
            timestamp: new Date().toISOString(),
            size: JSON.stringify(backup.data).length,
            data: backup.data,
          };
          const existingBackups = getAllLocalBackups();
          existingBackups.unshift(newBackup);
          localStorage.setItem(BACKUP_KEY, JSON.stringify(existingBackups.slice(0, 20)));
          resolve(true);
        } else {
          reject(new Error('Invalid backup file'));
        }
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
};

// Schedule automatic backups
let autoBackupInterval: ReturnType<typeof setInterval> | null = null;

export const startAutoLocalBackup = (intervalMinutes: number, onBackup?: () => void) => {
  if (autoBackupInterval) clearInterval(autoBackupInterval);
  if (intervalMinutes > 0) {
    autoBackupInterval = setInterval(() => {
      const backup = saveLocalBackup(`Auto_${new Date().toLocaleDateString()}`);
      if (backup && onBackup) onBackup();
    }, intervalMinutes * 60 * 1000);
  }
};

export const stopAutoLocalBackup = () => {
  if (autoBackupInterval) {
    clearInterval(autoBackupInterval);
    autoBackupInterval = null;
  }
};

// Get backup statistics
export const getBackupStats = () => {
  const backups = getAllLocalBackups();
  const totalSize = backups.reduce((sum, b) => sum + b.size, 0);
  return {
    count: backups.length,
    totalSize: (totalSize / 1024).toFixed(2),
    lastBackup: backups[0]?.timestamp || null,
  };
};
