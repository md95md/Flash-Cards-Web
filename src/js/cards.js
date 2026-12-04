// Cards inside a deck: list and search, the add / edit form, field limits and input cleaning rules.
import { renderCardToolbar, renderDeckControls } from './decks.js';
import { saveDeck } from './firebase.js';
import { t } from './i18n.js';
import { state, CARD_LIMIT } from './state.js';
import { cleanText, getSelectedDeck, showLimitDialog } from './utils.js';

/** Fills a card row: "question — answer", plus the subtitle and hint when the card has them. */
export function fillCardRow(el, card) {
  const q = document.createElement('strong');
  q.textContent = card.question;
  el.append(q, ' — ' + card.answer);
  if (card.subtitle) {
    const sub = document.createElement('span');
    sub.className = 'card-row-subtitle';
    sub.textContent = card.subtitle;
    el.append(' ', sub);
  }
  if (card.hint) {
    const hint = document.createElement('span');
    hint.className = 'card-row-hint';
    hint.textContent = '💡 ' + card.hint;
    el.append(' ', hint);
  }
}

function filterCards(deck, query) {
  const q = query.trim().toLowerCase();
  const all = deck.cards.map((card, idx) => ({ card, idx }));
  return q
    ? all.filter(({ card }) => [card.question, card.answer, card.subtitle, card.hint]
        .some(v => (v ?? '').toLowerCase().includes(q)))
    : all;
}

function renderCardsGrid(deck, query) {
  const grid = document.getElementById('cards-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const filteredCards = filterCards(deck, query);
  const orderedCards = state.selectedCardIdx !== null
    ? [...filteredCards.filter(e => e.idx === state.selectedCardIdx), ...filteredCards.filter(e => e.idx !== state.selectedCardIdx)]
    : filteredCards;

  orderedCards.forEach(({ card, idx }) => {
    const item = document.createElement('div');
    item.dataset.idx = idx;

    if (state.cardSelectMode) {
      item.onclick = () => toggleChecked(idx);
      const box = document.createElement('span');
      box.className = 'card-check';
      item.appendChild(box);
    } else {
      item.onclick = () => selectCard(idx);
    }

    const text = document.createElement('span');
    fillCardRow(text, card);
    item.appendChild(text);
    grid.appendChild(item);
  });
  syncCardRows();
}

/** Marks the rows that are selected (one card) or ticked (select mode). */
function syncCardRows() {
  document.querySelectorAll('#cards-grid .card-list-item, #cards-grid > div').forEach(item => {
    const idx = Number(item.dataset.idx);
    const on = state.cardSelectMode ? state.checkedCards.has(idx) : state.selectedCardIdx === idx;
    item.className = 'card-list-item' + (on ? ' card-selected' : '');
  });
}

export function renderCardsList(deck) {
  const cardsList = document.getElementById('cards-list');
  cardsList.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.className = 'cards-list-wrapper';

  const searchWrapper = document.createElement('div');
  searchWrapper.id = 'cards-search-wrapper';

  const searchIcon = document.createElement('span');
  searchIcon.className = 'cards-search-icon';
  searchIcon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';

  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.id = 'cards-search';
  searchInput.placeholder = t('search_cards') || 'Search';
  searchInput.value = state.cardSearchQuery;

  searchInput.oninput = () => {
    renderCardsGrid(deck, searchInput.value);
  };

  searchInput.onkeydown = (e) => {
    if (e.key === 'Enter') {
      state.cardSearchQuery = searchInput.value;
      state.selectedCardIdx = null;
      renderCardsGrid(deck, state.cardSearchQuery);
    }
  };

  searchWrapper.append(searchIcon, searchInput);
  wrapper.appendChild(searchWrapper);

  const heading = document.createElement('h4');
  wrapper.appendChild(heading);

  const grid = document.createElement('div');
  grid.className = 'cards-grid';
  grid.id = 'cards-grid';

  wrapper.appendChild(grid);
  cardsList.appendChild(wrapper);

  renderCardsGrid(deck, state.cardSearchQuery);
}

function selectCard(idx) {
  state.selectedCardIdx = state.selectedCardIdx === idx ? null : idx;
  state.editingCardIdx = null;
  document.getElementById('add-card-form').style.display = 'none';
  renderDeckControls();
}

/** Select mode: tick cards one by one (or all at once) and delete them together. */
export function enterSelectMode() {
  state.cardSelectMode = true;
  state.checkedCards.clear();
  state.selectedCardIdx = null;
  renderDeckControls();
}

export function exitSelectMode() {
  state.cardSelectMode = false;
  state.checkedCards.clear();
  renderDeckControls();
}

function toggleChecked(idx) {
  if (state.checkedCards.has(idx)) state.checkedCards.delete(idx); else state.checkedCards.add(idx);
  syncCardRows();            // no full re-render: the list keeps its scroll position
  renderCardToolbar(getSelectedDeck());
}

export function selectAllCards() {
  const query = document.getElementById('cards-search')?.value ?? state.cardSearchQuery;
  filterCards(getSelectedDeck(), query).forEach(({ idx }) => state.checkedCards.add(idx));
  syncCardRows();
  renderCardToolbar(getSelectedDeck());
}

export function deleteCheckedCards() {
  if (!state.checkedCards.size) return;
  const deck = getSelectedDeck();
  deck.cards = deck.cards.filter((_, idx) => !state.checkedCards.has(idx));
  state.cardSelectMode = false;
  state.checkedCards.clear();
  saveDeck(state.currentUser.uid, deck);
  renderDeckControls();
}

export function deleteSelectedCard() {
  if (state.selectedCardIdx === null) return;
  const deck = getSelectedDeck();
  deck.cards.splice(state.selectedCardIdx, 1);
  state.selectedCardIdx = null;
  saveDeck(state.currentUser.uid, deck);
  renderDeckControls();
}

export function showEditCardForm() {
  if (state.selectedCardIdx === null) return;
  const deck = getSelectedDeck();
  const card = deck.cards[state.selectedCardIdx];
  state.editingCardIdx = state.selectedCardIdx;

  fillCardForm(card);
  document.getElementById('card-form-title').textContent = t('edit_card_btn');

  const submitBtn = document.getElementById('card-form-submit');
  submitBtn.textContent = t('save');
  submitBtn.onclick = saveEditCard;

  initCardFieldCounters();

  document.getElementById('add-card-form').style.display = 'block';
  document.getElementById('deck-action-btns').style.display = 'none';
  document.getElementById('card-toolbar').style.display = 'none';
}

function saveEditCard() {
  const form = readCardForm();
  const { question, answer } = form;

  if (!question || !answer) {
    alert(t('enter_question_answer'));
    return;
  }

  const deck = getSelectedDeck();
  const card = deck.cards[state.editingCardIdx];
  card.question = question;
  card.answer = answer;
  setOptionalFields(card, form);

  state.editingCardIdx = null;
  state.selectedCardIdx = null;
  saveDeck(state.currentUser.uid, deck);
  hideAddCardForm();
  renderDeckControls();
}

// Limits keep every text inside the card without shrinking the font (the card has a fixed size).
const CARD_FIELDS = [
  { key: 'question', max: 60 },
  { key: 'subtitle', max: 40 },
  { key: 'answer',   max: 60 },
  { key: 'hint',     max: 60 },
];

export const CARD_MAX = Object.fromEntries(CARD_FIELDS.map(f => [f.key, f.max]));

function initCardFieldCounters() {
  CARD_FIELDS.forEach(({ key, max }) => {
    const input = document.getElementById(key + 'Input');
    const counter = document.getElementById(key + 'Counter');
    const error = document.getElementById(key + '-limit-error');
    input.oninput = () => {
      const len = input.value.length;
      counter.textContent = `${len}/${max}`;
      counter.classList.toggle('char-counter--limit', len === max);
      error.style.display = len === max ? 'block' : 'none';
      error.textContent = t('card_field_limit').replace('100', max);
    };
  });
}

// Fills the card form (empty when card is null) and refreshes counters / errors.
function fillCardForm(card) {
  CARD_FIELDS.forEach(({ key, max }) => {
    const value = card?.[key] ?? '';
    document.getElementById(key + 'Input').value = value;
    const counter = document.getElementById(key + 'Counter');
    counter.textContent = `${value.length}/${max}`;
    counter.classList.remove('char-counter--limit');
    document.getElementById(key + '-limit-error').style.display = 'none';
  });
}

function readCardForm() {
  const read = key => cleanText(document.getElementById(key + 'Input').value).slice(0, CARD_MAX[key]);
  return { question: read('question'), answer: read('answer'), subtitle: read('subtitle'), hint: read('hint') };
}

// Optional fields are stored only when filled (the database rejects undefined).
export function setOptionalFields(card, { subtitle, hint }) {
  if (subtitle) card.subtitle = subtitle; else delete card.subtitle;
  if (hint) card.hint = hint; else delete card.hint;
  return card;
}

export function showAddCardForm() {
  if (!state.selectedDeckId) {
    alert(t('select_deck'));
    return;
  }
  state.editingCardIdx = null;
  fillCardForm(null);
  document.getElementById('card-form-title').textContent = t('add_card');

  const submitBtn = document.getElementById('card-form-submit');
  submitBtn.textContent = t('add_card');
  submitBtn.onclick = addCard;

  initCardFieldCounters();

  document.getElementById('add-card-form').style.display = 'block';
  document.getElementById('deck-action-btns').style.display = 'none';
  document.getElementById('card-toolbar').style.display = 'none';
}

export function hideAddCardForm() {
  document.getElementById('add-card-form').style.display = 'none';
  fillCardForm(null);
  document.getElementById('deck-action-btns')?.style &&
    (document.getElementById('deck-action-btns').style.display = 'flex');
  document.getElementById('card-toolbar').style.display = 'flex';
}

export function addCard() {
  const form = readCardForm();
  const { question, answer } = form;

  if (!question || !answer) {
    alert(t('enter_question_answer'));
    return;
  }

  const deck = getSelectedDeck();

  if (deck.cards.length >= CARD_LIMIT) {
    showLimitDialog(t('card_limit_add', deck.cards.length));
    return;
  }

  deck.cards.push(setOptionalFields({ id: Date.now(), question, answer, correct: 0, total: 0 }, form));

  saveDeck(state.currentUser.uid, deck);
  hideAddCardForm();
  renderDeckControls();
}
