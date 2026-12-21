import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';

import ar from './locales/ar/translation.json';
import de from './locales/de/translation.json';
import en from './locales/en/translation.json';
import fa from './locales/fa/translation.json';
import ja from './locales/ja/translation.json';
import ko from './locales/ko/translation.json';
import tr from './locales/tr/translation.json';
import zh from './locales/zh/translation.json';

const resources = {
  en: { translation: en },
  fa: { translation: fa },
  de: { translation: de },
  tr: { translation: tr },
  ar: { translation: ar },
  zh: { translation: zh },
  ko: { translation: ko },
  ja: { translation: ja },
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
    },
  });

export default i18n;
