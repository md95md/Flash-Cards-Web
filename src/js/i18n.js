// Translations: t() looks a key up in the active language.
import { translations } from './lang.js';
import { state } from './state.js';

export function t(key, ...args) {
  const val = translations[state.lang][key];
  if (!val) return key;
  return typeof val === 'function' ? val(...args) : val;
}

export const langs = [
  { code: 'en', label: 'EN' },
  { code: 'ru', label: 'RU' },
  { code: 'es', label: 'ES' },
];
