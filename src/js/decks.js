// Deck list, the deck form (create / edit / delete) and the card-manager panel that belongs to a deck.
import { deleteCheckedCards, deleteSelectedCard, enterSelectMode, exitSelectMode, hideAddCardForm, renderCardsList, selectAllCards, showAddCardForm, showEditCardForm } from './cards.js';
import { deleteDeckFromDB, saveDeck } from './firebase.js';
import { t } from './i18n.js';
import { triggerExportJSON, triggerImportJSON } from './import-export.js';
import { state, DECK_LIMIT } from './state.js';
import { cleanText, closeDialog, getSelectedDeck, openDialog, showLimitDialog } from './utils.js';

export function renderDecks() {
  const list = document.getElementById('decks-list');
  list.innerHTML = '';


state.decks.forEach(deck => {
  const div = document.createElement('div');
  div.className = 'deck-card' + (state.selectedDeckId === deck.id ? ' selected' : '');
  div.onclick = () => selectDeck(deck.id);

  const name = document.createElement('div');
  name.className = 'deck-name';
  name.textContent = deck.name;

  const count = document.createElement('div');
  count.className = 'deck-progress';
  count.textContent = deck.cards.length + ' ' + t('cards_count');

  if (deck.description) {
    const desc = document.createElement('div');
    desc.className = 'deck-description';
    desc.textContent = deck.description;
    div.append(name, desc, count);
  } else {
    div.append(name, count);
  }
  list.appendChild(div);
});


  renderDeckControls();
}

export function selectDeck(id) {
  hideDeckForm();        // the create / edit deck form and the card manager never show together
  hideAddCardForm();
  state.selectedDeckId = state.selectedDeckId === id ? null : id;
  state.selectedCardIdx = null;
  state.editingCardIdx = null;
  state.cardSelectMode = false;
  state.checkedCards.clear();
  state.cardSearchQuery = '';
  renderDecks();
}

export function renderDeckControls() {
  const controls = document.getElementById('deck-controls');
  const noDeck = document.getElementById('no-deck-selected');
  
  if (!state.selectedDeckId) {
    controls.style.display = 'none';
    noDeck.style.display = 'block';
    return;
  }

  controls.style.display = 'block';
  noDeck.style.display = 'none';

  const deck = getSelectedDeck();
  const isCardSelected = renderCardToolbar(deck);

  renderCardsList(deck);

  const manageDeckSection = document.createElement('div');
  manageDeckSection.id = 'deck-action-btns';

  const manageDeckTitle = document.createElement('h3');
  manageDeckTitle.textContent = t('manage_deck') || 'Manage deck';
  manageDeckTitle.className = 'manage-deck-title';

  const actionBtns = document.createElement('div');
  actionBtns.className = 'button-row';

  const editDeckBtn = document.createElement('button');
  editDeckBtn.textContent = t('edit_deck_btn');
  editDeckBtn.onclick = showEditDeckForm;

  const delDeckBtn = document.createElement('button');
  delDeckBtn.className = 'btn-danger';
  delDeckBtn.textContent = t('delete_deck');
  delDeckBtn.onclick = deleteDeck;

  actionBtns.append(editDeckBtn, delDeckBtn);
  manageDeckSection.append(manageDeckTitle, actionBtns);
  document.getElementById('deck-controls').appendChild(manageDeckSection);
  manageDeckSection.style.display = isCardSelected || state.cardSelectMode ? 'none' : 'block';
}

/** Buttons above the card list: add / import / export / select, or edit / delete for one card, or bulk actions. */
export function renderCardToolbar(deck) {
  const toolbar = document.getElementById('card-toolbar');
  toolbar.innerHTML = '';

  const isCardSelected = !state.cardSelectMode && state.selectedCardIdx !== null && state.selectedCardIdx < deck.cards.length;

  if (state.cardSelectMode) {
    const allBtn = document.createElement('button');
    allBtn.textContent = t('select_all_btn');
    allBtn.onclick = selectAllCards;

    const n = state.checkedCards.size;
    const delBtn = document.createElement('button');
    delBtn.className = 'btn-danger';
    delBtn.textContent = t('delete_selected_btn') + (n ? ' (' + n + ')' : '');
    delBtn.disabled = n === 0;
    delBtn.onclick = () => {
      openDialog('confirm-dialog');
      state.confirmCallback = deleteCheckedCards;
    };

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = t('cancel');
    cancelBtn.onclick = exitSelectMode;

    toolbar.append(allBtn, delBtn, cancelBtn);
  } else if (isCardSelected) {
    const editBtn = document.createElement('button');
    editBtn.textContent = t('edit_card_btn');
    editBtn.onclick = showEditCardForm;

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-danger';
    delBtn.textContent = t('delete_card_btn');
    delBtn.onclick = () => {
      openDialog('confirm-dialog');
      state.confirmCallback = deleteSelectedCard;
    };

    toolbar.append(editBtn, delBtn);
  } else {
    state.selectedCardIdx = null;
    const addBtn = document.createElement('button');
    addBtn.textContent = t('add_card_btn');
    addBtn.onclick = showAddCardForm;

    const importBtn = document.createElement('button');
    importBtn.textContent = t('import_json_btn');
    importBtn.onclick = triggerImportJSON;

    const exportBtn = document.createElement('button');
    exportBtn.textContent = t('export_json_btn');
    exportBtn.onclick = triggerExportJSON;

    toolbar.append(addBtn, importBtn, exportBtn);
    if (deck.cards.length) {
      const selectBtn = document.createElement('button');
      selectBtn.textContent = t('select_cards_btn');
      selectBtn.onclick = enterSelectMode;
      toolbar.append(selectBtn);
    }
  }
  return isCardSelected;
}

function closeDeckPanel() {
  state.selectedDeckId = null;
  state.selectedCardIdx = null;
  state.editingCardIdx = null;
  state.cardSelectMode = false;
  state.checkedCards.clear();
  state.cardSearchQuery = '';
  renderDecks();
}

/** Live character counters / limit messages of the deck form (create and edit share them). */
function updateDeckFormCounters() {
  const fields = [
    { input: 'deckNameInput', counter: 'deckNameCounter', error: 'deck-name-error', max: 20, msg: 'deck_name_limit' },
    { input: 'deckDescInput', counter: 'deckDescCounter', error: 'deck-desc-limit-error', max: 60, msg: 'deck_desc_limit' },
  ];
  for (const f of fields) {
    const len = document.getElementById(f.input).value.length;
    const counter = document.getElementById(f.counter);
    const error = document.getElementById(f.error);
    counter.textContent = `${len}/${f.max}`;
    counter.classList.toggle('char-counter--limit', len === f.max);
    error.style.display = len === f.max ? 'block' : 'none';
    error.textContent = t(f.msg);
  }
}

function bindDeckFormInputs() {
  document.getElementById('deckNameInput').oninput = updateDeckFormCounters;
  document.getElementById('deckDescInput').oninput = updateDeckFormCounters;
  updateDeckFormCounters();
}

export function showCreateDeckForm() {
  if (state.decks.length >= DECK_LIMIT) {
    showLimitDialog(t('deck_limit'));
    return;
  }

  // creating a deck is a mode of its own: drop the current selection and hide the card manager
  hideAddCardForm();
  state.selectedDeckId = null;
  state.selectedCardIdx = null;
  state.editingCardIdx = null;
  state.cardSelectMode = false;
  state.checkedCards.clear();
  state.cardSearchQuery = '';
  renderDecks();
  document.getElementById('manage-cards-panel').style.display = 'none';

  const form = document.getElementById('create-deck-form');
  form.querySelector('h3').textContent = t('create_deck');
  const submitBtn = form.querySelector('.btn-primary');
  submitBtn.textContent = t('create');
  submitBtn.onclick = createDeck;

  bindDeckFormInputs();

  form.style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function hideDeckForm() {
  document.getElementById('create-deck-form').style.display = 'none';
  document.getElementById('manage-cards-panel').style.display = '';
  document.getElementById('deckNameInput').value = '';
  document.getElementById('deckDescInput').value = '';
  document.getElementById('deck-name-error').style.display = 'none';
  document.getElementById('deck-desc-limit-error').style.display = 'none';
  document.getElementById('deck-desc-error').style.display = 'none';
  document.getElementById('deckNameCounter').textContent = '0/20';
  document.getElementById('deckDescCounter').textContent = '0/60';
  document.getElementById('deckNameCounter').classList.remove('char-counter--limit');
  document.getElementById('deckDescCounter').classList.remove('char-counter--limit');
}

export function createDeck() {
  const name = cleanText(document.getElementById('deckNameInput').value).slice(0, 20);
  const desc = cleanText(document.getElementById('deckDescInput').value).slice(0, 60);
  const descError = document.getElementById('deck-desc-error');

  if (!name) {
    alert(t('deck_name'));
    return;
  }

  if (!desc) {
    descError.textContent = t('deck_desc_required');
    descError.style.display = 'block';
    return;
  }
  descError.style.display = 'none';

  if (state.decks.length >= DECK_LIMIT) {
    showLimitDialog(t('deck_limit'));
    return;
  }

  const newDeck = { id: Date.now(), name, description: desc, cards: [] };
  state.decks.push(newDeck);
  saveDeck(state.currentUser.uid, newDeck);
  renderDecks();
  hideDeckForm();
}

export function showEditDeckForm() {
  const deck = getSelectedDeck();
  document.getElementById('deckNameInput').value = deck.name;
  document.getElementById('deckDescInput').value = deck.description || '';
  bindDeckFormInputs();   // counters reflect the filled-in values

  // deck editing is a window of its own, outside the card manager, which steps aside
  hideAddCardForm();
  document.getElementById('manage-cards-panel').style.display = 'none';

  const form = document.getElementById('create-deck-form');
  form.querySelector('h3').textContent = t('edit_deck_title');
  const submitBtn = form.querySelector('.btn-primary');
  submitBtn.textContent = t('save');
  submitBtn.onclick = saveEditDeck;
  form.style.display = 'block';
  form.scrollIntoView({ block: 'start', behavior: 'smooth' });   // the start of the form, not the top of the page
}

export function saveEditDeck() {
  const name = cleanText(document.getElementById('deckNameInput').value).slice(0, 20);
  const desc = cleanText(document.getElementById('deckDescInput').value).slice(0, 60);

  if (!name) {
    alert(t('deck_name'));
    return;
  }

  const deck = getSelectedDeck();
  deck.name = name;
  deck.description = desc;
  saveDeck(state.currentUser.uid, deck);
  renderDecks();
  hideDeckForm();
}

export function deleteDeck() {
  const dialog = document.getElementById('confirm-dialog');
  dialog.style.display = 'flex';
  state.confirmCallback = () => {
    const id = state.selectedDeckId;
    state.decks = state.decks.filter(d => d.id !== id);
    state.selectedDeckId = null;
    deleteDeckFromDB(state.currentUser.uid, id);
    renderDecks();
  };
}

export function confirmYes() {
  closeDialog('confirm-dialog');
  if (state.confirmCallback) state.confirmCallback();
  state.confirmCallback = null;
}

export function confirmNo() {
  closeDialog('confirm-dialog');
  state.confirmCallback = null;
}
