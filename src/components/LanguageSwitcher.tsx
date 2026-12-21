import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const languages = [
  { code: 'en', name: 'English', flag: '🇬🇧', dir: 'ltr' },
  { code: 'fa', name: 'فارسی', flag: '🇮🇷', dir: 'rtl' },
  { code: 'de', name: 'Deutsch', flag: '🇩🇪', dir: 'ltr' },
  { code: 'tr', name: 'Türkçe', flag: '🇹🇷', dir: 'ltr' },
  { code: 'ar', name: 'العربية', flag: '🇸🇦', dir: 'rtl' },
  { code: 'zh', name: '中文', flag: '🇨🇳', dir: 'ltr' },
  { code: 'ko', name: '한국어', flag: '🇰🇷', dir: 'ltr' },
  { code: 'ja', name: '日本語', flag: '🇯🇵', dir: 'ltr' },
];

interface LanguageSwitcherProps {
  onLanguageChange?: (langCode: string) => void;
}

export default function LanguageSwitcher({ onLanguageChange }: LanguageSwitcherProps) {
  const { t, i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [touchStart, setTouchStart] = useState(0);
  const [touchEnd, setTouchEnd] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const currentLang = languages.find((l) => l.code === i18n.language) || languages[0];
  const currentIndex = languages.findIndex((l) => l.code === i18n.language);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const changeLanguage = (langCode: string, dir: string) => {
    i18n.changeLanguage(langCode);
    document.documentElement.dir = dir;
    document.documentElement.lang = langCode;
    setIsOpen(false);
    if (onLanguageChange) {
      onLanguageChange(langCode);
    }
  };

  const nextLanguage = () => {
    const nextIndex = (currentIndex + 1) % languages.length;
    const nextLang = languages[nextIndex];
    changeLanguage(nextLang.code, nextLang.dir);
  };

  const prevLanguage = () => {
    const prevIndex = (currentIndex - 1 + languages.length) % languages.length;
    const prevLang = languages[prevIndex];
    changeLanguage(prevLang.code, prevLang.dir);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStart(e.targetTouches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    const diff = touchStart - touchEnd;
    if (diff > 50) nextLanguage();
    if (diff < -50) prevLanguage();
    setTouchStart(0);
    setTouchEnd(0);
  };

  // Desktop dropdown
  if (!isMobile) {
    return (
      <div className='relative' ref={dropdownRef}>
        <button
          onClick={() => setIsOpen(!isOpen)}
          className='flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition'
          style={{ background: 'var(--surface-hover)', color: 'var(--text-secondary)' }}
        >
          <span>{currentLang.flag}</span>
          <span>{currentLang.name}</span>
          <i className={`fas fa-chevron-${isOpen ? 'up' : 'down'} text-xs`}></i>
        </button>

        {isOpen && (
          <div
            className='absolute top-full right-0 mt-2 w-36 rounded-lg overflow-hidden z-50'
            style={{ background: 'var(--surface)', border: '1px solid var(--border-light)', boxShadow: 'var(--shadow-lg)' }}
          >
            {languages.map((lang) => (
              <button
                key={lang.code}
                onClick={() => changeLanguage(lang.code, lang.dir)}
                className='w-full flex items-center gap-2 px-3 py-2 text-sm transition'
                style={{
                  background: i18n.language === lang.code ? 'var(--surface-active)' : 'transparent',
                  color: i18n.language === lang.code ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                <span>{lang.flag}</span>
                <span>{lang.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Mobile: compact trigger button + swipe card dropdown
  return (
    <div className='relative' ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className='w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-transform hover:scale-105'
        style={{ background: 'var(--surface-hover)', color: 'var(--text-secondary)' }}
        aria-label={t('language.switch_language')}
        aria-expanded={isOpen}
      >
        <span className='text-base leading-none'>{currentLang.flag}</span>
      </button>

      {isOpen && (
        <div
          className='absolute top-full right-0 mt-2 rounded-xl overflow-hidden z-50'
          style={{ background: 'var(--surface)', border: '1px solid var(--border-light)', boxShadow: 'var(--shadow-lg)' }}
        >
          <div
            className='relative overflow-hidden cursor-grab active:cursor-grabbing'
            style={{ background: 'var(--surface)' }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            <div className='flex flex-col items-center justify-center py-4 px-8'>
              <span className='text-4xl mb-2 drop-shadow-sm'>{currentLang.flag}</span>
              <span className='font-semibold text-base' style={{ color: 'var(--text-primary)' }}>
                {currentLang.name}
              </span>
              <span className='text-xs flex items-center gap-1 mt-2' style={{ color: 'var(--text-muted)' }}>
                <i className='fas fa-arrows-alt-h text-[10px]'></i>
                {t('language.swipe_to_change')}
              </span>
            </div>
          </div>

          <div className='flex justify-center gap-2 pb-3'>
            {languages.map((lang) => (
              <button
                key={lang.code}
                onClick={() => changeLanguage(lang.code, lang.dir)}
                className={`transition-all duration-200 ${
                  i18n.language === lang.code
                    ? 'w-8 h-1.5 rounded-full'
                    : 'w-1.5 h-1.5 rounded-full'
                }`}
                style={{
                  background: i18n.language === lang.code ? 'var(--accent)' : 'var(--border-medium)'
                }}
                aria-label={t('language.switch_to', { language: lang.name })}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}