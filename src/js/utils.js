// Small helpers shared by every screen: deck lookup and progress, dialogs, text cleaning, formatting.
import { t } from './i18n.js';
import { state } from './state.js';

export const getSelectedDeck = () => state.decks.find(d => d.id === state.selectedDeckId);

export const getStudyDeck = () => state.decks.find(d => d.id === state.currentStudyDeckId);

/** Learned = answered "know" at least once. The one place that counts it (lists, Progress tab, study header). */
export function deckProgress(deck) {
  const total = deck.cards.length;
  const learned = deck.cards.filter(c => c.correct > 0).length;
  return { learned, total, pct: total ? Math.round((learned / total) * 100) : 0, complete: total > 0 && learned === total };
}

export const openDialog = id => { document.getElementById(id).style.display = 'flex'; };

export const closeDialog = id => { document.getElementById(id).style.display = 'none'; };

export function showLimitDialog(msg) {
  document.getElementById('limit-dialog-text').textContent = msg;
  openDialog('limit-dialog');
}

/** Normalises user text: drops control / zero-width / bidi-override characters and lone surrogates,
 *  collapses runs of spaces and blank lines, trims. Text made only of invisible characters ends up empty. */
export function cleanText(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFFD]/g, '')
    .replace(/[ \t\u00A0\u2000-\u200A\u3000]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function pruneOldSessions(deck) {
  if (!Array.isArray(deck.sessions)) return;
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  deck.sessions = deck.sessions.filter(s => s.date >= cutoff);
}

export function formatDuration(sec) {
  if (!sec) return '0m';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatDate(ts) {
  if (!ts) return t('never');
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
