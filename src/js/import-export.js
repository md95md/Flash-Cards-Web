// JSON import and export of the cards of a deck, with the preview dialogs.
import { CARD_MAX, fillCardRow, setOptionalFields } from './cards.js';
import { renderDeckControls } from './decks.js';
import { saveDeck } from './firebase.js';
import { t } from './i18n.js';
import { state, CARD_LIMIT } from './state.js';
import { cleanText, closeDialog, getSelectedDeck, openDialog, showLimitDialog } from './utils.js';

const JSON_HINT_SKIP_KEY = 'json_hint_skip';

export function triggerImportJSON() {
  if (!state.selectedDeckId) {
    alert(t('select_deck'));
    return;
  }
  if (localStorage.getItem(JSON_HINT_SKIP_KEY) === '1') {
    const input = document.getElementById('json-import-input');
    input.value = '';
    input.click();
  } else {
    showJsonHintDialog();
  }
}

function showJsonHintDialog(showError = false) {
  const example = `[
  {
    "question": "What is the capital of France?",
    "answer": "Paris",
    "subtitle": "Europe",
    "hint": "City on the Seine"
  },
  {
    "question": "2 + 2 = ?",
    "answer": "4"
  }
]`;
  document.getElementById('json-hint-title').textContent = t('import_json_hint_title');
  document.getElementById('json-hint-desc').textContent = t('import_json_hint_desc');
  document.getElementById('json-hint-example').textContent = example;
  document.getElementById('json-hint-ai-label').textContent = t('import_json_hint_ai_label');
  document.getElementById('json-hint-prompt-text').textContent = t('import_json_hint_prompt');
  document.getElementById('json-hint-proceed-btn').textContent = t('import_json_hint_proceed');
  document.getElementById('json-hint-skip-btn').textContent = t('import_json_hint_skip');
  const errorEl = document.getElementById('json-hint-error');
  if (showError) {
    errorEl.textContent = t('import_json_format_error');
    errorEl.style.display = 'block';
    document.getElementById('json-hint-skip-wrap').style.display = 'none';
  } else {
    errorEl.style.display = 'none';
    document.getElementById('json-hint-skip-wrap').style.display = 'block';
  }
  openDialog('json-hint-dialog');
}

export function closeJsonHintDialog() {
  closeDialog('json-hint-dialog');
}

export function proceedImportJSON() {
  closeJsonHintDialog();
  const input = document.getElementById('json-import-input');
  input.value = '';
  input.click();
}

export function proceedImportJSONSkip() {
  localStorage.setItem(JSON_HINT_SKIP_KEY, '1');
  proceedImportJSON();
}

let pendingImportCards = [];

export function importJSON(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = e => {
    let data;
    try {
      data = JSON.parse(e.target.result);
    } catch {
      showJsonHintDialog(true);
      return;
    }

    if (!Array.isArray(data)) {
      showJsonHintDialog(true);
      return;
    }

    const parsed = [];
    const field = (value, max) => cleanText(typeof value === 'object' ? '' : value).slice(0, max);
    for (const item of data) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;   // null, numbers, strings, nested arrays
      const question = field(item.question ?? item.front, CARD_MAX.question);
      const answer = field(item.answer ?? item.back, CARD_MAX.answer);
      if (!question || !answer) continue;
      const subtitle = field(item.subtitle, CARD_MAX.subtitle);
      const hint = field(item.hint, CARD_MAX.hint);
      parsed.push(setOptionalFields({ question, answer }, { subtitle, hint }));
    }

    if (parsed.length === 0) {
      showJsonHintDialog(true);
      return;
    }

    const deck = getSelectedDeck();
    const existingCards = deck?.cards || [];
    const newCards = parsed.filter(c =>
      !existingCards.some(e =>
        (e.question ?? '').trim() === c.question &&
        (e.answer ?? '').trim() === c.answer
      )
    );
    const skipped = parsed.length - newCards.length;

    pendingImportCards = newCards;
    showImportPreview(parsed, skipped, newCards);
  };
  reader.readAsText(file);
}

function showImportPreview(allCards, skipped = 0, newCards = allCards) {
  const title = document.getElementById('import-preview-title');
  const list = document.getElementById('import-preview-list');
  const confirmBtn = document.getElementById('import-confirm-btn');
  const notice = document.getElementById('import-duplicate-notice');

  list.innerHTML = '';

  if (skipped > 0) {
    notice.textContent = t('import_json_skipped', skipped);
    notice.style.display = '';
  } else {
    notice.style.display = 'none';
  }

  allCards.forEach(card => {
    const isDup = !newCards.includes(card);
    const item = document.createElement('div');
    item.className = 'card-list-item' + (isDup ? ' card-duplicate' : '');
    const text = document.createElement('span');
    fillCardRow(text, card);
    item.appendChild(text);
    list.appendChild(item);
  });

  if (newCards.length > 0) {
    title.textContent = newCards.length + ' ' + t('import_json_success');
    title.style.display = 'block';
    confirmBtn.textContent = t('import_json_add_btn');
    confirmBtn.style.display = 'inline-block';
  } else {
    title.style.display = 'none';
    confirmBtn.style.display = 'none';
  }

  openDialog('import-preview-dialog');
}

export function confirmImport() {
  const deck = getSelectedDeck();

  if (deck.cards.length + pendingImportCards.length > CARD_LIMIT) {
    showLimitDialog(t('card_limit_import', pendingImportCards.length, deck.cards.length));
    closeDialog('import-preview-dialog');
    pendingImportCards = [];
    return;
  }

  pendingImportCards.forEach((card, i) => {
    deck.cards.push(setOptionalFields({ id: Date.now() + i, question: card.question, answer: card.answer, correct: 0, total: 0 }, card));
  });
  saveDeck(state.currentUser.uid, deck);
  pendingImportCards = [];
  closeDialog('import-preview-dialog');
  renderDeckControls();
}

export function cancelImport() {
  pendingImportCards = [];
  closeDialog('import-preview-dialog');
}

let pendingExportCards = [];

function renderExportPreviewList() {
  const list = document.getElementById('export-preview-list');
  list.innerHTML = '';

  pendingExportCards.forEach((card, i) => {
    const item = document.createElement('div');
    item.className = 'card-list-item';

    const text = document.createElement('span');
    fillCardRow(text, card);

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-danger export-delete-btn';
    delBtn.textContent = '✕';
    delBtn.onclick = () => {
      pendingExportCards.splice(i, 1);
      document.getElementById('export-preview-title').textContent =
        pendingExportCards.length + ' ' + t('export_json_title');
      renderExportPreviewList();
    };

    item.append(text, delBtn);
    list.appendChild(item);
  });
}

export function triggerExportJSON() {
  if (!state.selectedDeckId) return;
  const deck = getSelectedDeck();
  if (!deck || deck.cards.length === 0) return;

  pendingExportCards = deck.cards.map(c => setOptionalFields({ question: c.question, answer: c.answer }, c));

  document.getElementById('export-preview-title').textContent =
    pendingExportCards.length + ' ' + t('export_json_title');
  document.getElementById('export-confirm-btn').textContent = t('export_json_download_btn');

  renderExportPreviewList();
  openDialog('export-preview-dialog');
}

export function confirmExport() {
  if (pendingExportCards.length === 0) return;
  const deck = getSelectedDeck();
  const blob = new Blob([JSON.stringify(pendingExportCards, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = deck.name.replace(/[^a-z0-9_\-]/gi, '_') + '.json';
  a.click();
  URL.revokeObjectURL(url);
  pendingExportCards = [];
  closeDialog('export-preview-dialog');
}

export function cancelExport() {
  pendingExportCards = [];
  closeDialog('export-preview-dialog');
}
