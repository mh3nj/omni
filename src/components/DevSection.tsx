import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { OmniLogo } from './OmniLogo';

// ─────────────────────────────────────────────────────────────
// Dev hub — a footer that lives inside the app, not at the
// bottom of a page. Everything below is authored in source so
// the whole team can update it without needing edit UI.
// ─────────────────────────────────────────────────────────────

const VERSION = '2.0.0';

const LINKS = [
  { label: 'GitHub', url: 'https://github.com/mh3nj', icon: 'fab fa-github' },
  { label: 'Twitter / X', url: 'https://x.com/mh3nj', icon: 'fab fa-x-twitter' },
  { label: 'Xing', url: 'https://www.xing.com/profile/Mohsen_Jafari093223/', icon: 'fab fa-xing' },
  { label: 'Website', url: 'https://mh3n.com', icon: 'fas fa-globe' },
];

const CHANGELOG: { version: string; date: string; changes: string[] }[] = [
  {
    version: '2.0.0',
    date: '2026-08-19',
    changes: ['dev.chlog.1', 'dev.chlog.2', 'dev.chlog.3', 'dev.chlog.4'],
  },
  {
    version: '1.1.0',
    date: '2025-06-01',
    changes: ['dev.chlog.5', 'dev.chlog.6', 'dev.chlog.7'],
  },
  {
    version: '1.0.0',
    date: '2025-01-01',
    changes: ['dev.chlog.8', 'dev.chlog.9'],
  },
];

const SPONSORS = [
  { tier: 'dev.tiers.gold', name: '1st', icon: 'fas fa-crown', since: '2026' },
  { tier: 'dev.tiers.silver', name: '2nd', icon: 'fas fa-medal', since: '2026' },
  { tier: 'dev.tiers.bronze', name: '3rd', icon: 'fas fa-award', since: '2026' },
];

const TECH_STACK = [
  { name: 'React 19', icon: 'fab fa-react' },
  { name: 'TypeScript', icon: 'fab fa-js' },
  { name: 'Tailwind CSS', icon: 'fas fa-wind' },
  { name: 'i18next', icon: 'fas fa-language' },
  { name: 'Framer Motion', icon: 'fas fa-magic' },
  { name: 'Vite', icon: 'fas fa-bolt' },
  { name: 'Capacitor', icon: 'fas fa-mobile-screen' },
];

export default function DevSection() {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.language === 'fa' || i18n.language === 'ar';

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="space-y-5"
      dir={isRTL ? 'rtl' : 'ltr'}
    >
      {/* Header */}
      <div className="text-center mb-6">
        <div className="text-xs font-semibold tracking-wide uppercase mb-1.5" style={{ color: 'var(--text-tertiary)' }}>
          {t('dev.title')}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
          {t('dev.subtitle')}
        </h1>
      </div>

      {/* Brand strip — looks like a footer's top brand block */}
      <div
        className="rounded-2xl px-5 py-6 sm:p-8 text-center"
        style={{ background: 'linear-gradient(135deg, var(--accent) 0%, var(--accent-hover) 100%)', boxShadow: 'var(--shadow-brand)' }}
      >
        <div className="w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center mx-auto mb-3">
          <OmniLogo className="w-full h-full" color="var(--accent-text)" title={t('app.name')} />
        </div>
        <div className="text-lg sm:text-xl font-bold" style={{ color: 'var(--accent-text)' }}>{t('app.name')}</div>
        <div className="text-sm opacity-90" style={{ color: 'var(--accent-text)' }}>{t('app.tagline')}</div>
        <div className="text-xs opacity-80 mt-2" style={{ color: 'var(--accent-text)' }}>
          {t('dev.version')} {VERSION} · © {new Date().getFullYear()}
        </div>
      </div>

      {/* Footer-style columns */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* About */}
        <Section title={t('dev.about_title')} icon="fas fa-circle-info">
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
            {t('dev.about_text')}
          </p>
        </Section>

        {/* Developer */}
        <Section title={t('dev.developer_title')} icon="fas fa-code">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 p-2" style={{ background: 'var(--accent-soft)' }}>
              <OmniLogo className="w-full h-full" color="var(--accent)" title={t('app.name')} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{t('dev.developer_name')}</div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--accent)' }}>{t('dev.developer_role')}</div>
              <p className="text-xs mt-1.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {t('dev.developer_bio')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-3.5">
            {LINKS.map((link) => (
              <a
                key={link.label}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition hover:-translate-y-0.5"
                style={{ background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}
              >
                <i className={`${link.icon} text-[11px]`} style={{ color: 'var(--accent)' }} />
                {link.label}
              </a>
            ))}
          </div>
        </Section>

        {/* Sponsors */}
        <Section title={t('dev.sponsors_title')} icon="fas fa-handshake">
          <div className="space-y-2.5">
            {SPONSORS.map((sponsor) => (
              <div
                key={sponsor.tier}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl"
                style={{ background: 'var(--bg-tertiary)' }}
              >
                <i className={`${sponsor.icon} text-base`} style={{ color: 'var(--accent)' }} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{sponsor.name}</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{t(sponsor.tier)} · {sponsor.since}</div>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs mt-3 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {t('dev.sponsors_note')}
          </p>
          <a
            href="https://github.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 mt-2 text-xs font-semibold transition"
            style={{ color: 'var(--accent)' }}
          >
            <i className="fas fa-heart text-[10px]" />
            {t('dev.become_sponsor')}
          </a>
        </Section>

        {/* Changelog */}
        <Section title={t('dev.changelog_title')} icon="fas fa-code-branch">
          <div className="space-y-3.5">
            {CHANGELOG.map((entry) => (
              <div key={entry.version}>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}>
                    v{entry.version}
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{entry.date}</span>
                </div>
                <ul className="space-y-1">
                  {entry.changes.map((changeKey, i) => (
                    <li key={i} className="text-xs flex items-start gap-1.5 leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
                      <i className="fas fa-check text-[9px] mt-1 flex-shrink-0" style={{ color: 'var(--accent)' }} />
                      {t(changeKey)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>
      </div>

      {/* Behind the scenes — tech stack */}
      <div className="rounded-2xl p-5 sm:p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border-light)' }}>
        <h3 className="text-sm font-semibold mb-4 flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
          <i className="fas fa-microchip text-xs" style={{ color: 'var(--accent)' }} />
          {t('dev.tech_title')}
        </h3>
        <div className="flex flex-wrap gap-2 mb-4">
          {TECH_STACK.map((tech) => (
            <span
              key={tech.name}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium"
              style={{ background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}
            >
              <i className={`${tech.icon} text-[11px]`} style={{ color: 'var(--accent)' }} />
              {tech.name}
            </span>
          ))}
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {t('dev.privacy_note')}
        </p>
      </div>

      {/* The "footer" bottom bar — inside the window, not the page footer */}
      <div className="pt-4 text-center text-xs border-t" style={{ borderColor: 'var(--border-light)', color: 'var(--text-muted)' }}>
        <p>
          <i className="fas fa-chart-line mr-1.5" style={{ color: 'var(--accent)' }} />
          {t('app.name')} – {t('app.tagline')} · {t('dev.footer_made_with')}
        </p>
        <p className="mt-1.5">
          {t('dev.version')} {VERSION} · © {new Date().getFullYear()} {t('dev.copyright')}
        </p>
      </div>
    </motion.div>
  );
}

function Section({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl p-5 sm:p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border-light)' }}>
      <h3 className="text-sm font-semibold mb-4 flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
        <i className={`${icon} text-xs`} style={{ color: 'var(--accent)' }} />
        {title}
      </h3>
      {children}
    </div>
  );
}