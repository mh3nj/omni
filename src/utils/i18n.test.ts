import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const LOCALES = ['en', 'fa', 'de', 'tr', 'ar', 'zh', 'ko', 'ja'] as const;

function readLocale(code: string): Record<string, string> {
  const filePath = path.resolve(process.cwd(), 'src', 'locales', code, 'translation.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

test('all 8 locales have 100% key parity with English', () => {
  const en = readLocale('en');
  const enKeys = Object.keys(en).sort();
  assert.ok(enKeys.length >= 2100, `Expected >=2100 keys, got ${enKeys.length}`);

  for (const lang of LOCALES) {
    const dict = readLocale(lang);
    const missing = enKeys.filter((k) => !(k in dict));
    const extra = Object.keys(dict).filter((k) => !(k in en));
    assert.deepEqual(missing, [], `Locale ${lang} missing keys: ${missing.slice(0, 5).join(', ')}`);
    assert.deepEqual(extra, [], `Locale ${lang} has extra keys: ${extra.slice(0, 5).join(', ')}`);
  }
});

test('no locale contains empty string translations', () => {
  for (const lang of LOCALES) {
    const dict = readLocale(lang);
    const emptyKeys = Object.entries(dict)
      .filter(([, v]) => typeof v !== 'string' || v.trim().length === 0)
      .map(([k]) => k);
    assert.deepEqual(emptyKeys, [], `Locale ${lang} has empty values: ${emptyKeys.slice(0, 5).join(', ')}`);
  }
});

test('critical new sections exist in Farsi, Chinese, Korean, and Japanese', () => {
  for (const lang of ['fa', 'zh', 'ko', 'ja']) {
    const dict = readLocale(lang);
    assert.ok(dict['sync.title']);
    assert.ok(dict['synergy.title']);
    assert.ok(dict['synergy.correlations_title']);
    assert.ok(dict['export_doc.title']);
    assert.ok(dict['languages.zh']);
    assert.ok(dict['languages.ko']);
    assert.ok(dict['languages.ja']);
  }
});
