import JSZip from 'jszip';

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
  'omni_cloud_config', 'theme',
];

/**
 * Create a ZIP file with all Omni data for email attachment
 */
export const createBackupZip = async (): Promise<Blob> => {
  const zip = new JSZip();
  const now = new Date();

  // Metadata
  zip.file('metadata.json', JSON.stringify({
    appName: 'Omni',
    version: '3.0.0',
    exportedAt: now.toISOString(),
    description: 'Complete Omni health data backup',
  }, null, 2));

  // Collect all data
  const allData: Record<string, any> = {};
  ALL_OMNI_KEYS.forEach((key) => {
    const data = localStorage.getItem(key);
    if (data) {
      try {
        allData[key] = JSON.parse(data);
      } catch {
        allData[key] = data;
      }
    }
  });

  // Categorize and save
  const categories: Record<string, string[]> = {
    '01_vitals': ['omni_glucose', 'omni_bp', 'omni_water'],
    '02_food': ['omni_meals', 'omni_custom_foods'],
    '03_sleep_activity': ['omni_sleep', 'omni_activity', 'omni_habits', 'omni_custom_habits'],
    '04_dental_weight': ['omni_dental', 'omni_weight'],
    '05_vision_hearing': ['omni_vision_prescriptions', 'omni_vision_exams', 'omni_hearing_tests', 'omni_tinnitus', 'omni_noise_exposure'],
    '06_organs': ['omni_liver', 'omni_intestines', 'omni_lungs', 'omni_spleen', 'omni_gallbladder', 'omni_small_intestine', 'omni_large_intestine'],
    '07_reproductive_bladder': ['omni_cycles', 'omni_sexual', 'omni_urination', 'omni_uti'],
    '08_skin_nails': ['omni_skin_wounds', 'omni_skin_daily', 'omni_nails', 'omni_fungal'],
    '09_medications': ['omni_pills', 'omni_pill_logs', 'omni_appointments', 'omni_insulin_sites', 'omni_lab_results', 'omni_foot_diary'],
    '10_lifestyle': ['omni_caffeine', 'omni_salt_sugar', 'omni_hygiene', 'omni_barbershop', 'omni_meditation_sessions', 'omni_hand_gesture', 'omni_hair', 'omni_bone_cracking', 'omni_forgetfulness'],
    '11_growth': ['omni_readings', 'omni_writings', 'omni_fun_activities', 'omni_social_interactions'],
    '12_voice': ['omni_voice_commands', 'omni_voice_recordings'],
    '13_settings': ['omni_user_name', 'omni_user_height', 'omni_settings', 'omni_cloud_config', 'theme'],
  };

  for (const [catName, keys] of Object.entries(categories)) {
    const catData: Record<string, any> = {};
    keys.forEach(key => {
      if (allData[key] !== undefined) catData[key] = allData[key];
    });
    if (Object.keys(catData).length > 0) {
      zip.file(`${catName}.json`, JSON.stringify(catData, null, 2));
    }
  }

  // Full dump for easy restore
  zip.file('full_data.json', JSON.stringify(allData, null, 2));

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
};

/**
 * Send backup via email using the Resend API route
 */
export const sendBackupEmail = async (toEmail: string): Promise<{ success: boolean; message: string }> => {
  try {
    // Create the ZIP
    const zipBlob = await createBackupZip();

    // Convert to base64
    const arrayBuffer = await zipBlob.arrayBuffer();
    const base64 = btoa(
      new Uint8Array(arrayBuffer).reduce((data, byte) => data + String.fromCharCode(byte), '')
    );

    const now = new Date();
    const fileName = `omni_backup_${now.toISOString().split('T')[0]}.zip`;

    // Send email with attachment
    const response = await fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: toEmail,
        subject: `Omni Health Backup — ${now.toLocaleDateString()}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #1a1a1a;">Omni Health Data Backup</h2>
            <p>Your complete health data backup is attached as a ZIP file.</p>
            <p><strong>Exported:</strong> ${now.toLocaleString()}</p>
            <p><strong>Version:</strong> 3.0.0</p>
            <hr style="border: 1px solid #eee; margin: 20px 0;">
            <p style="color: #666; font-size: 12px;">
              This backup contains all your health tracking data including vitals, medications, 
              lifestyle tracking, voice recordings, and settings. To restore, open Omni and 
              use the Import Backup feature.
            </p>
            <p style="color: #999; font-size: 11px;">
              Omni — Life Balance Health Tracker | Your data stays private.
            </p>
          </div>
        `,
        attachments: [{
          filename: fileName,
          content: base64,
        }],
      }),
    });

    // Parse response defensively — the endpoint may be unreachable locally
    // (e.g. no Vercel function running) and return an empty/HTML body.
    let result: { error?: string };
    try {
      result = await response.json();
    } catch {
      if (!response.ok) {
        return {
          success: false,
          message: `The email endpoint is not reachable (HTTP ${response.status}). The /api/send-email function only runs after deploying to Vercel with a RESEND_API_KEY configured. In local dev, run the API route separately or use Export Backup instead.`,
        };
      }
      return { success: false, message: 'Received an unreadable response from the email server.' };
    }

    if (!response.ok) {
      return { success: false, message: result.error || `Failed to send email (HTTP ${response.status})` };
    }

    return { success: true, message: `Backup sent to ${toEmail} successfully!` };
  } catch (error) {
    return { success: false, message: `Error: ${error instanceof Error ? error.message : 'Unknown error'}` };
  }
};
