// App chrome: tab switching, interface language and light / dark theme.
import { renderAccount } from './auth.js';
import { renderDecks } from './decks.js';
import { langs, t } from './i18n.js';
import { state } from './state.js';
import { renderStats } from './stats.js';
import { renderStudyDecks } from './study-view.js';
import { cancelPeek } from './study.js';

export function cycleLang() {
  state.langIndex = (state.langIndex + 1) % langs.length;
  const current = langs[state.langIndex];
  state.lang = current.code;
  document.getElementById('lang-label').textContent = current.label;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.dataset.i18n);
  });
  const active = document.querySelector('.tab-btn.active')?.dataset.tab;
  if (active === 'study') renderStudyDecks();
  if (active === 'decks') renderDecks();
  if (active === 'stats') renderStats();
}

export function toggleTheme() {
  const isDark = document.body.classList.toggle('dark');
  const icon = isDark ? '☀️' : '🌙';
  document.getElementById('theme-btn').textContent = icon;
  //document.getElementById('theme-btn-auth').textContent = icon;
  localStorage.setItem('theme', isDark ? 'dark' : 'light');
}

// restore on load
if (localStorage.getItem('theme') === 'dark') {
  document.body.classList.add('dark');
  document.getElementById('theme-btn').textContent = '☀️';
}

/* render account info */

export function switchTab(tab) {
  cancelPeek();
  document.querySelectorAll('.content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
  document.getElementById(tab).classList.add('active');
  document.querySelector(`[data-tab="${tab}"]`).classList.add('active');

  if (tab === 'stats') renderStats();
  if (tab !== 'stats') state.selectedStatDeckId = null;
  if (tab === 'decks') renderDecks();
  if (tab === 'study') renderStudyDecks();
  if (tab === 'account') renderAccount(); 
}
