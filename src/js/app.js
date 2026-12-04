import { loadDecks, saveDeck, deleteDeckFromDB, auth, registerUser, loginUser, logoutUser, onAuthChange, loginWithGoogle, getSeeded, setSeeded} from './firebase.js';
import { translations } from './lang.js';

let currentUser = null;

// ─── Web Components ───────────────────────────────────────────────────────────

// Brand panel shown next to the auth forms: short pitch + static preview of the study UI
// Bokeh behind the promo text, kept minimal: three soft white discs that swell, blur and settle back.
const BOKEH = [
  '--s:120px;--x:8%;--y:60%;--a:.13;--b:2px;--dur:7s;--delay:-1s',
  '--s:70px;--x:80%;--y:38%;--a:.15;--b:1px;--dur:9s;--delay:-4s',
  '--s:150px;--x:46%;--y:80%;--a:.09;--b:3px;--dur:11s;--delay:-7s',
];

class AuthShowcase extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <aside class="showcase">
        <div class="showcase-orbs" aria-hidden="true">${BOKEH.map(o => `<i class="orb" style="${o}"></i>`).join('')}</div>
        <div class="showcase-copy">
          <h2 data-i18n="landing_title">Learn anything with flashcards</h2>
          <p data-i18n="landing_desc">Create decks, flip cards and see what you actually remember.</p>
        </div>

        <div class="mock">
          <div class="mock-top">
            <span class="mock-deck">French Basics</span>
            <span class="mock-count">3 / 6</span>
          </div>
          <div class="mock-progress"><span></span></div>
          <div class="mock-card" role="button" tabindex="0">
            <small data-i18n="question">Question</small>
            <strong>Bonjour</strong>
            <small data-i18n="answer">Answer</small>
            <span class="mock-answer">
              <span class="mock-hint" data-i18n="tap_to_reveal">Tap to reveal</span>
              <span class="mock-hello">Hello</span>
            </span>
          </div>
          <div class="mock-actions" aria-hidden="true">
            <span data-i18n="dont_know">← don't know</span>
            <span class="mock-know" data-i18n="know">know →</span>
          </div>
        </div>
      </aside>
    `;

    // demo card: click / Enter / Space reveals the answer
    const card = this.querySelector('.mock-card');
    const toggle = () => card.classList.toggle('revealed');
    card.addEventListener('click', toggle);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });
  }
}

customElements.define('auth-showcase', AuthShowcase);


// the interface-colour picker was removed: drop any value it saved earlier
localStorage.removeItem('accent_color');

onAuthChange(user => {
    if (user) {
      currentUser = user;
      localStorage.setItem('hasLoggedIn', 'true');
      document.getElementById('auth-screen').style.display = 'none';
      document.getElementById('signin-screen').style.display = 'none';
      document.getElementById('app').style.display = 'block';
      loadDecks(currentUser.uid).then(async data => {
        decks = data;
        const seeded = await getSeeded(currentUser.uid);
        if (!seeded) await seedDefaultDecks();
        renderDecks();
        switchTab('decks');
      });
    } else {
      currentUser = null;
      document.getElementById('app').style.display = 'none';
      if (localStorage.getItem('hasLoggedIn')) {
        document.getElementById('signin-screen').style.display = 'flex';
        document.getElementById('auth-screen').style.display = 'none';
      } else {
        document.getElementById('auth-screen').style.display = 'flex';
        document.getElementById('signin-screen').style.display = 'none';
      }
    }
  });

async function seedDefaultDecks() {
  const deck = {
    id: Date.now(),
    name: 'French Basics',
    description: 'Beginner French vocabulary',
    cards: [
      { id: 1, question: 'Bonjour', answer: 'Hello', correct: 0, total: 0 },
      { id: 2, question: "Je t'aime", answer: 'I love you', correct: 0, total: 0 },
      { id: 3, question: 'Oui', answer: 'Yes', correct: 0, total: 0 },
      { id: 4, question: 'Non', answer: 'No', correct: 0, total: 0 },
      { id: 5, question: 'Merci', answer: 'Thank you', correct: 0, total: 0 },
      { id: 6, question: 'Au revoir', answer: 'Goodbye', correct: 0, total: 0 },
      { id: 7, question: 'Délicieux', answer: 'Delicious', correct: 0, total: 0 },
      { id: 8, question: 'Froid', answer: 'Cold', correct: 0, total: 0 },
      { id: 9, question: "S'il vous plaît", answer: 'Please', correct: 0, total: 0 },
      { id: 10, question: 'Excusez-moi', answer: 'Excuse me', correct: 0, total: 0 },
    ]
  };
  decks.push(deck);
  await saveDeck(currentUser.uid, deck);
  await setSeeded(currentUser.uid);
}

// ─── Internationalization ────────────────────────────────────────────────────

let lang = 'en';
export function t(key, ...args) {
  const val = translations[lang][key];
  if (!val) return key;
  return typeof val === 'function' ? val(...args) : val;
}

const langs = [
  { code: 'en', label: 'EN' },
  { code: 'ru', label: 'RU' },
  { code: 'es', label: 'ES' },
];
let langIndex = 0;

function cycleLang() {
  langIndex = (langIndex + 1) % langs.length;
  const current = langs[langIndex];
  lang = current.code;
  document.getElementById('lang-label').textContent = current.label;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.dataset.i18n);
  });
  const active = document.querySelector('.tab-btn.active')?.dataset.tab;
  if (active === 'study') renderStudyDecks();
  if (active === 'decks') renderDecks();
  if (active === 'stats') renderStats();
}


// ─── State ────────────────────────────────────────────────────────────────────

const CARD_LIMIT = 100;
const DECK_LIMIT = 10;

let decks = [];
let selectedDeckId = null;
let selectedCardIdx = null;
let editingCardIdx = null;
let cardSearchQuery = '';
let currentStudyDeckId = null;
let currentReviewMode = false;
let isFlipped = false;
let animateCardIn = false;      // next rendered card slides in from behind
let celebrateElapsed = 0;         // ms of the celebration already played before a re-render
let celebrateStart = 0;           // when the live celebration began (0 = none running)
let celebrateNext = false;      // next render plays the "correct answer" effect

// "Don't know" turns the card over to show the answer (isPeeked); after a reading
// pause the card leaves to the left. Cards with a hint field can flip once to show
// the hint (isHinting) and then flip back so the user can still answer.
const FLIP_MS = 600;            // must match the .flashcard transform transition
let isPeeked = false;
let isHinting = false;
let isConfirming = false;       // "know" pressed: the correct answer is shown before the card leaves right
let hintUsed = false;
let peekTimer = null;
let peekStart = 0;
let peekReadMs = 0;             // how long the answer / hint stays visible after the flip
let displayedProgress = null;   // % currently shown in the study header
let progressAnimFrame = 0;
let cardSequence = [];
let cardSequenceIndex = 0;
let sessionCorrectCount = 0;
let sessionWrongCount = 0;
let sessionRepeatCount = 0;
let sessionStartTime = 0;
let selectedStatDeckId = null;
let isEditingStats = false;


// ─── Deck list ────────────────────────────────────────────────────────────────

function renderDecks() {
  const list = document.getElementById('decks-list');
  list.innerHTML = '';


decks.forEach(deck => {
  const div = document.createElement('div');
  div.className = 'deck-card' + (selectedDeckId === deck.id ? ' selected' : '');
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

function selectDeck(id) {
  hideDeckForm();        // the create / edit deck form and the card manager never show together
  hideAddCardForm();
  selectedDeckId = selectedDeckId === id ? null : id;
  selectedCardIdx = null;
  editingCardIdx = null;
  cardSearchQuery = '';
  renderDecks();
}

function renderDeckControls() {
  const controls = document.getElementById('deck-controls');
  const noDeck = document.getElementById('no-deck-selected');
  
  if (!selectedDeckId) {
    controls.style.display = 'none';
    noDeck.style.display = 'block';
    return;
  }

  controls.style.display = 'block';
  noDeck.style.display = 'none';

  const deck = decks.find(d => d.id === selectedDeckId);
  const toolbar = document.getElementById('card-toolbar');
  toolbar.innerHTML = '';

  const existingActionBtns = document.getElementById('deck-action-btns');
  if (existingActionBtns) existingActionBtns.remove();

  const isCardSelected = selectedCardIdx !== null && selectedCardIdx < deck.cards.length;

  if (isCardSelected) {
    const editBtn = document.createElement('button');
    editBtn.textContent = t('edit_card_btn');
    editBtn.onclick = showEditCardForm;

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-danger';
    delBtn.textContent = t('delete_card_btn');
    delBtn.onclick = () => {
      document.getElementById('confirm-dialog').style.display = 'flex';
      confirmCallback = deleteSelectedCard;
    };

    toolbar.append(editBtn, delBtn);
  } else {
    selectedCardIdx = null;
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
  }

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
  manageDeckSection.style.display = isCardSelected ? 'none' : 'block';
}

/** Fills a card row: "question — answer", plus the subtitle and hint when the card has them. */
function fillCardRow(el, card) {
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
  const orderedCards = selectedCardIdx !== null
    ? [...filteredCards.filter(e => e.idx === selectedCardIdx), ...filteredCards.filter(e => e.idx !== selectedCardIdx)]
    : filteredCards;

  orderedCards.forEach(({ card, idx }) => {
    const item = document.createElement('div');
    item.className = 'card-list-item' + (selectedCardIdx === idx ? ' card-selected' : '');
    item.onclick = () => selectCard(idx);

    const text = document.createElement('span');
    fillCardRow(text, card);
    item.appendChild(text);
    grid.appendChild(item);
  });
}

function renderCardsList(deck) {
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
  searchInput.value = cardSearchQuery;

  searchInput.oninput = () => {
    renderCardsGrid(deck, searchInput.value);
  };

  searchInput.onkeydown = (e) => {
    if (e.key === 'Enter') {
      cardSearchQuery = searchInput.value;
      selectedCardIdx = null;
      renderCardsGrid(deck, cardSearchQuery);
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

  renderCardsGrid(deck, cardSearchQuery);
}

function closeDeckPanel() {
  selectedDeckId = null;
  selectedCardIdx = null;
  editingCardIdx = null;
  cardSearchQuery = '';
  renderDecks();
}




// ─── Card selection / edit / delete ──────────────────────────────────────────

function selectCard(idx) {
  selectedCardIdx = selectedCardIdx === idx ? null : idx;
  editingCardIdx = null;
  document.getElementById('add-card-form').style.display = 'none';
  renderDeckControls();
}

function deleteSelectedCard() {
  if (selectedCardIdx === null) return;
  const deck = decks.find(d => d.id === selectedDeckId);
  deck.cards.splice(selectedCardIdx, 1);
  selectedCardIdx = null;
  saveDeck(currentUser.uid, deck);
  renderDeckControls();
}

function showEditCardForm() {
  if (selectedCardIdx === null) return;
  const deck = decks.find(d => d.id === selectedDeckId);
  const card = deck.cards[selectedCardIdx];
  editingCardIdx = selectedCardIdx;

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

  const deck = decks.find(d => d.id === selectedDeckId);
  const card = deck.cards[editingCardIdx];
  card.question = question;
  card.answer = answer;
  setOptionalFields(card, form);

  editingCardIdx = null;
  selectedCardIdx = null;
  saveDeck(currentUser.uid, deck);
  hideAddCardForm();
  renderDeckControls();
}

// ─── Deck create / delete ─────────────────────────────────────────────────────

function showCreateDeckForm() {
  if (decks.length >= DECK_LIMIT) {
    showLimitDialog(t('deck_limit'));
    return;
  }

  // creating a deck is a mode of its own: drop the current selection and hide the card manager
  hideAddCardForm();
  selectedDeckId = null;
  selectedCardIdx = null;
  editingCardIdx = null;
  cardSearchQuery = '';
  renderDecks();
  document.getElementById('manage-cards-panel').style.display = 'none';

  const form = document.getElementById('create-deck-form');
  form.querySelector('h3').textContent = t('create_deck');
  const submitBtn = form.querySelector('.btn-primary');
  submitBtn.textContent = t('create');
  submitBtn.onclick = createDeck;

  const nameInput = document.getElementById('deckNameInput');
  const descInput = document.getElementById('deckDescInput');
  const nameCounter = document.getElementById('deckNameCounter');
  const descCounter = document.getElementById('deckDescCounter');

  const nameError = document.getElementById('deck-name-error');
  const descLimitError = document.getElementById('deck-desc-limit-error');

  nameInput.oninput = () => {
    const len = nameInput.value.length;
    nameCounter.textContent = `${len}/20`;
    nameCounter.classList.toggle('char-counter--limit', len === 20);
    nameError.style.display = len === 20 ? 'block' : 'none';
    nameError.textContent = t('deck_name_limit');
  };

  descInput.oninput = () => {
    const len = descInput.value.length;
    descCounter.textContent = `${len}/60`;
    descCounter.classList.toggle('char-counter--limit', len === 60);
    descLimitError.style.display = len === 60 ? 'block' : 'none';
    descLimitError.textContent = t('deck_desc_limit');
  };

  form.style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function hideDeckForm() {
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

function createDeck() {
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

  if (decks.length >= DECK_LIMIT) {
    showLimitDialog(t('deck_limit'));
    return;
  }

  const newDeck = { id: Date.now(), name, description: desc, cards: [] };
  decks.push(newDeck);
  saveDeck(currentUser.uid, newDeck);
  renderDecks();
  hideDeckForm();
}

function showEditDeckForm() {
  const deck = decks.find(d => d.id === selectedDeckId);
  document.getElementById('deckNameInput').value = deck.name;
  document.getElementById('deckDescInput').value = deck.description || '';

  const form = document.getElementById('create-deck-form');
  form.querySelector('h3').textContent = t('edit_deck_title');
  const submitBtn = form.querySelector('.btn-primary');
  submitBtn.textContent = t('save');
  submitBtn.onclick = saveEditDeck;
  form.style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function saveEditDeck() {
  const name = cleanText(document.getElementById('deckNameInput').value).slice(0, 20);
  const desc = cleanText(document.getElementById('deckDescInput').value).slice(0, 60);

  if (!name) {
    alert(t('deck_name'));
    return;
  }

  const deck = decks.find(d => d.id === selectedDeckId);
  deck.name = name;
  deck.description = desc;
  saveDeck(currentUser.uid, deck);
  renderDecks();
  hideDeckForm();
}

let confirmCallback = null;

function deleteDeck() {
  const dialog = document.getElementById('confirm-dialog');
  dialog.style.display = 'flex';
  confirmCallback = () => {
    const id = selectedDeckId;
    decks = decks.filter(d => d.id !== id);
    selectedDeckId = null;
    deleteDeckFromDB(currentUser.uid, id);
    renderDecks();
  };
}

function confirmYes() {
  document.getElementById('confirm-dialog').style.display = 'none';
  if (confirmCallback) confirmCallback();
  confirmCallback = null;
}

function confirmNo() {
  document.getElementById('confirm-dialog').style.display = 'none';
  confirmCallback = null;
}

let congratsTimer = null;

/** Deck finished: gold congratulation dialog with the session summary. */
function showCongrats(deck) {
  document.getElementById('congrats-title').textContent = t('congrats_title');
  document.getElementById('congrats-text').textContent = t('congrats_text', deck.name, deck.cards.length);
  document.getElementById('congrats-ok').textContent = t('congrats_ok');
  const durationSec = Math.round((Date.now() - sessionStartTime) / 1000);
  const stats = document.getElementById('congrats-stats');
  stats.innerHTML = '';
  for (const text of [
    `✓ ${t('col_learned')}: ${sessionCorrectCount}`,
    `✗ ${t('col_not_known')}: ${sessionWrongCount}`,
    `⏱ ${formatDuration(durationSec)}`,
  ]) {
    const chip = document.createElement('span');
    chip.textContent = text;
    stats.appendChild(chip);
  }
  document.getElementById('congrats-dialog').style.display = 'flex';
  document.getElementById('congrats-ok').focus();
}

function closeCongrats() {
  clearTimeout(congratsTimer);
  congratsTimer = null;
  document.getElementById('congrats-dialog').style.display = 'none';
}
window.closeCongrats = closeCongrats;

function showLimitDialog(msg) {
  document.getElementById('limit-dialog-text').textContent = msg;
  document.getElementById('limit-dialog').style.display = 'flex';
}

// ─── Card form ────────────────────────────────────────────────────────────────

// Limits keep every text inside the card without shrinking the font (the card has a fixed size).
const CARD_FIELDS = [
  { key: 'question', max: 60 },
  { key: 'subtitle', max: 40 },
  { key: 'answer',   max: 60 },
  { key: 'hint',     max: 60 },
];
const CARD_MAX = Object.fromEntries(CARD_FIELDS.map(f => [f.key, f.max]));

/** Normalises user text: drops control / zero-width / bidi-override characters and lone surrogates,
 *  collapses runs of spaces and blank lines, trims. Text made only of invisible characters ends up empty. */
function cleanText(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFFD]/g, '')
    .replace(/[ \t\u00A0\u2000-\u200A\u3000]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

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
function setOptionalFields(card, { subtitle, hint }) {
  if (subtitle) card.subtitle = subtitle; else delete card.subtitle;
  if (hint) card.hint = hint; else delete card.hint;
  return card;
}

function showAddCardForm() {
  if (!selectedDeckId) {
    alert(t('select_deck'));
    return;
  }
  editingCardIdx = null;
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

function hideAddCardForm() {
  document.getElementById('add-card-form').style.display = 'none';
  fillCardForm(null);
  document.getElementById('deck-action-btns')?.style &&
    (document.getElementById('deck-action-btns').style.display = 'flex');
  document.getElementById('card-toolbar').style.display = 'flex';
}

const JSON_HINT_SKIP_KEY = 'json_hint_skip';

function triggerImportJSON() {
  if (!selectedDeckId) {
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
  document.getElementById('json-hint-dialog').style.display = 'flex';
}

function closeJsonHintDialog() {
  document.getElementById('json-hint-dialog').style.display = 'none';
}

function proceedImportJSON() {
  closeJsonHintDialog();
  const input = document.getElementById('json-import-input');
  input.value = '';
  input.click();
}

function proceedImportJSONSkip() {
  localStorage.setItem(JSON_HINT_SKIP_KEY, '1');
  proceedImportJSON();
}


let pendingImportCards = [];

function importJSON(event) {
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

    const deck = decks.find(d => d.id === selectedDeckId);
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

  document.getElementById('import-preview-dialog').style.display = 'flex';
}

function confirmImport() {
  const deck = decks.find(d => d.id === selectedDeckId);

  if (deck.cards.length + pendingImportCards.length > CARD_LIMIT) {
    showLimitDialog(t('card_limit_import', pendingImportCards.length, deck.cards.length));
    document.getElementById('import-preview-dialog').style.display = 'none';
    pendingImportCards = [];
    return;
  }

  pendingImportCards.forEach((card, i) => {
    deck.cards.push(setOptionalFields({ id: Date.now() + i, question: card.question, answer: card.answer, correct: 0, total: 0 }, card));
  });
  saveDeck(currentUser.uid, deck);
  pendingImportCards = [];
  document.getElementById('import-preview-dialog').style.display = 'none';
  renderDeckControls();
}

function cancelImport() {
  pendingImportCards = [];
  document.getElementById('import-preview-dialog').style.display = 'none';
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

function triggerExportJSON() {
  if (!selectedDeckId) return;
  const deck = decks.find(d => d.id === selectedDeckId);
  if (!deck || deck.cards.length === 0) return;

  pendingExportCards = deck.cards.map(c => setOptionalFields({ question: c.question, answer: c.answer }, c));

  document.getElementById('export-preview-title').textContent =
    pendingExportCards.length + ' ' + t('export_json_title');
  document.getElementById('export-confirm-btn').textContent = t('export_json_download_btn');

  renderExportPreviewList();
  document.getElementById('export-preview-dialog').style.display = 'flex';
}

function confirmExport() {
  if (pendingExportCards.length === 0) return;
  const deck = decks.find(d => d.id === selectedDeckId);
  const blob = new Blob([JSON.stringify(pendingExportCards, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = deck.name.replace(/[^a-z0-9_\-]/gi, '_') + '.json';
  a.click();
  URL.revokeObjectURL(url);
  pendingExportCards = [];
  document.getElementById('export-preview-dialog').style.display = 'none';
}

function cancelExport() {
  pendingExportCards = [];
  document.getElementById('export-preview-dialog').style.display = 'none';
}

function addCard() {
  const form = readCardForm();
  const { question, answer } = form;

  if (!question || !answer) {
    alert(t('enter_question_answer'));
    return;
  }

  const deck = decks.find(d => d.id === selectedDeckId);

  if (deck.cards.length >= CARD_LIMIT) {
    showLimitDialog(t('card_limit_add', deck.cards.length));
    return;
  }

  deck.cards.push(setOptionalFields({ id: Date.now(), question, answer, correct: 0, total: 0 }, form));

  saveDeck(currentUser.uid, deck);
  hideAddCardForm();
  renderDeckControls();
}

// ─── Study mode ───────────────────────────────────────────────────────────────

function buildCardSequence(deckId) {
  const deck = decks.find(d => d.id === deckId);
  cardSequence = [];

  for (let i = 0; i < deck.cards.length; i++) {
    const card = deck.cards[i];
    if (currentReviewMode) {
      if (card.correct > 0) cardSequence.push(i);
    } else {
      if (card.correct === 0) cardSequence.push(i);
    }
  }

  if (cardSequence.length === 0) {
    cardSequence = deck.cards.map((_, i) => i);
  }

  for (let i = cardSequence.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cardSequence[i], cardSequence[j]] = [cardSequence[j], cardSequence[i]];
  }
}

function renderStudyDecks() {
  const container = document.getElementById('study-content');
  container.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'study-decks-grid';

  decks.forEach(deck => {
    const hasCards = deck.cards.length > 0;
    const allLearned = hasCards && deck.cards.every(c => c.correct > 0);

    const item = document.createElement('div');
    item.className = 'deck-item';

    const info = document.createElement('div');
    info.className = 'deck-item-info';

    const title = document.createElement('div');
    title.className = 'deck-item-title';
    title.textContent = deck.name;

    const learned = deck.cards.filter(c => c.correct > 0).length;
    const total = deck.cards.length;

    const stats = document.createElement('div');
    stats.className = 'deck-item-stats';
    stats.textContent = total + ' ' + t('cards_count') + ' · ' + learned + ' ' + t('learned_count');

    info.append(title, stats);

    const actions = document.createElement('div');
    actions.className = 'deck-actions';

    if (!hasCards) {
      const noCards = document.createElement('span');
      noCards.className = 'no-cards-label';
      noCards.textContent = t('no_cards');
      actions.appendChild(noCards);
    } else {
      if (!allLearned) {
        const learnBtn = document.createElement('button');
        learnBtn.className = 'btn-primary';
        learnBtn.textContent = t('study');
        learnBtn.onclick = () => startStudy(deck.id);
        actions.appendChild(learnBtn);
      } else {
        const doneBadge = document.createElement('span');   // not a button: just a "100%" mark
        doneBadge.className = 'deck-done-badge';
        doneBadge.textContent = '✓ 100%';
        actions.appendChild(doneBadge);
      }

      const reviewBtn = document.createElement('button');
      reviewBtn.className = 'btn-secondary';
      reviewBtn.textContent = t('repeat');
      reviewBtn.onclick = () => startStudy(deck.id, true);
      actions.appendChild(reviewBtn);
    }

    item.append(info, actions);
    grid.appendChild(item);
  });

  container.appendChild(grid);
}

function startStudy(deckId, reviewMode = false) {
  currentStudyDeckId = deckId;
  currentReviewMode = reviewMode;

  const deck = decks.find(d => d.id === deckId);
  if (!deck || deck.cards.length === 0) {
    alert(t('no_cards'));
    return;
  }

  buildCardSequence(deckId);
  cardSequenceIndex = 0;
  cancelPeek();
  isFlipped = false;
  displayedProgress = null;
  celebrateStart = 0;
  celebrateElapsed = 0;
  sessionCorrectCount = 0;
  sessionWrongCount = 0;
  sessionRepeatCount = 0;
  sessionStartTime = Date.now();
  renderStudyMode();
}

function renderStudyMode() {
  const container = document.getElementById('study-content');
  container.innerHTML = '';

  const deck = decks.find(d => d.id === currentStudyDeckId);

  if (!deck || deck.cards.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = t('no_cards_in_deck');
    container.appendChild(empty);
    return;
  }

  if (cardSequenceIndex >= cardSequence.length) {
    const panel = document.createElement('div');
    panel.className = 'panel-center mastered';

    const badge = document.createElement('div');
    badge.className = 'mastery-badge';
    badge.textContent = '✓';

    const h2 = document.createElement('h2');
    h2.textContent = t('deck_complete_btn');

    const p = document.createElement('p');
    p.textContent = t('deck_done_sub');

    const backBtn = document.createElement('button');
    backBtn.className = 'btn-primary';
    backBtn.textContent = t('back');
    backBtn.onclick = () => switchTab('study');

    panel.append(badge, h2, p, backBtn);
    container.appendChild(panel);
    celebrateNext = false;
    return;
  }

  const currentCardIdx = cardSequence[cardSequenceIndex];
  const currentCard = deck.cards[currentCardIdx];
  const learnedCount = deck.cards.filter(c => c.correct > 0).length;
  const totalCount = deck.cards.length;

 let progress, progressFrom, progressAnimated = false, progressPct, progressFill;

 const header = document.createElement('div');
  header.className = 'study-header';

  const headerTop = document.createElement('div');
  headerTop.className = 'study-header-top';

  const titleEl = document.createElement('div');
  titleEl.className = 'study-title';
  titleEl.textContent = deck.name;

  headerTop.appendChild(titleEl);

  if (currentReviewMode) {
    const counter = document.createElement('div');
    counter.className = 'progress-percent';
    progressPct = counter;
    counter.textContent = `${cardSequenceIndex + 1} / ${cardSequence.length}`;
    headerTop.appendChild(counter);
    header.appendChild(headerTop);
  } else {
    progress = Math.round((learnedCount / totalCount) * 100);
    // when progress grew since the last render, start from the old value and animate up
    progressFrom = displayedProgress ?? progress;
    progressAnimated = progressFrom !== progress && !prefersReducedMotion();
    const shown = progressAnimated ? progressFrom : progress;

    progressPct = document.createElement('div');
    progressPct.className = 'progress-percent';
    progressPct.textContent = Math.round(shown) + '%';
    headerTop.appendChild(progressPct);

    const progressBar = document.createElement('div');
    progressBar.className = 'progress-bar';
    progressFill = document.createElement('div');
    progressFill.className = 'progress-fill';
    progressFill.style.width = shown + '%';
    progressBar.appendChild(progressFill);

    header.append(headerTop, progressBar);
  }

  // Flashcard
  const cardContainer = document.createElement('div');
  cardContainer.className = 'card-container';

  const canHint = !!currentCard.hint && !hintUsed && !isPeeked;

  const flashcard = document.createElement('div');
  flashcard.className = 'flashcard'
    + (isFlipped ? ' flipped' : '')
    + (isPeeked ? ' peeked' : '')
    + (isHinting ? ' hinting' : '')
    + (isConfirming ? ' confirming' : '')
    + (canHint ? '' : ' no-hint')
    + (animateCardIn ? ' card-enter' : '');
  animateCardIn = false;
  flashcard.onclick = useHint;

  const front = document.createElement('div');
  front.className = 'flashcard-content';
  const frontLabel = document.createElement('div');
  frontLabel.className = 'card-label';
  frontLabel.textContent = t('question');
  const frontText = document.createElement('div');
  frontText.className = 'card-text';
  frontText.textContent = currentCard.question;
  front.append(frontLabel, frontText);
  if (currentCard.subtitle) {
    const sub = document.createElement('div');
    sub.className = 'card-subtitle';
    sub.textContent = currentCard.subtitle;
    front.appendChild(sub);
  }
  if (canHint) {
    const h = document.createElement('div');
    h.className = 'flip-hint';
    h.textContent = '↑ ' + t('hint');
    front.appendChild(h);
  }

  const back = document.createElement('div');
  back.className = 'flashcard-content flashcard-back';
  const backLabel = document.createElement('div');
  backLabel.className = 'card-label';
  const backText = document.createElement('div');
  backText.className = 'card-text';
  setBackFace(backLabel, backText, currentCard, isHinting);
  back.append(backLabel, backText);
  if (isPeeked || isHinting) back.appendChild(createPeekTimer());   // confirmation (correct answer) has no strip

  flashcard.append(front, back);
  cardContainer.appendChild(flashcard);

  // Controls
  const controls = document.createElement('div');
  controls.className = 'controls';

  const wrongBtn = document.createElement('button');
  wrongBtn.className = 'btn-wrong';
  wrongBtn.textContent = t('dont_know');
  wrongBtn.onclick = dontKnow;
  wrongBtn.disabled = isHinting || isConfirming;

  const correctBtn = document.createElement('button');
  correctBtn.className = 'btn-correct';
  correctBtn.textContent = t('know');
  correctBtn.onclick = markCorrect;
  correctBtn.disabled = isPeeked || isHinting || isConfirming;   // can't claim "know" while the answer / hint is on screen

  controls.append(wrongBtn, correctBtn);

  const exitWrap = document.createElement('div');
  exitWrap.className = 'exit-wrap';
  const exitBtn = document.createElement('button');
  exitBtn.textContent = t('exit');
  exitBtn.onclick = exitStudy;
  exitWrap.appendChild(exitBtn);

  container.append(header, cardContainer, controls, exitWrap);

  if (progressAnimated) animateProgress(progressPct, progressFill, progressFrom, progress);
  else if (progress !== undefined) displayedProgress = progress;

  if (celebrateNext) {
    celebrateNext = false;
    celebrateCorrect(header, progressFill, progressPct, celebrateElapsed);
    celebrateElapsed = 0;
  }
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** "Correct answer" reward: the bar flashes a brighter, lighter colour and settles back. */
function celebrateCorrect(header, fillEl, pctEl, elapsed = 0) {
  if (prefersReducedMotion()) return;
  for (const el of [header, pctEl, fillEl]) {
    if (!el) continue;
    el.style.animationDelay = elapsed ? `-${elapsed}ms` : '';   // carry on where a re-render cut it
    el.classList.add('celebrate');
  }
}

/** Grow the bar, run a highlight wave across it and count the number up. */
function animateProgress(pctEl, fillEl, from, to) {
  cancelAnimationFrame(progressAnimFrame);
  const duration = 900;
  void fillEl.offsetWidth;            // commit the start width before changing it
  fillEl.classList.add('growing');
  pctEl.classList.add('bump');
  fillEl.style.width = to + '%';

  const start = performance.now();
  const tick = now => {
    const k = Math.min(1, (now - start) / duration);
    displayedProgress = from + (to - from) * (1 - Math.pow(1 - k, 3));
    pctEl.textContent = Math.round(displayedProgress) + '%';
    if (k < 1) {
      progressAnimFrame = requestAnimationFrame(tick);
    } else {
      displayedProgress = to;
      fillEl.classList.remove('growing');
      pctEl.classList.remove('bump');
    }
  };
  progressAnimFrame = requestAnimationFrame(tick);
}

/** Fills the back face with the hint (showHint) or the answer. */
function setBackFace(labelEl, textEl, card, showHint) {
  labelEl.textContent = showHint ? t('hint') : t('answer');
  textEl.textContent = showHint ? card.hint : card.answer;
}

function currentStudyCard() {
  const deck = decks.find(d => d.id === currentStudyDeckId);
  return deck?.cards[cardSequence[cardSequenceIndex]];
}

function readingTime(text) {
  return Math.min(4000, 1200 + text.length * 40);   // longer text gets more time
}

/** Cards with a hint: flip to the hint once, pause, flip back. Both answers stay disabled meanwhile. */
function useHint() {
  const card = currentStudyCard();
  if (!card?.hint || hintUsed || isPeeked || isHinting) return;

  peekReadMs = readingTime(card.hint);
  isHinting = true;
  hintUsed = true;
  isFlipped = true;
  peekStart = Date.now();
  peekTimer = setTimeout(endHint, FLIP_MS + peekReadMs);

  // change the live element (not a re-render) so the CSS flip transition can play
  const el = document.querySelector('#study-content .flashcard');
  if (!el) { renderStudyMode(); return; }
  const back = el.querySelector('.flashcard-back');
  setBackFace(back.querySelector('.card-label'), back.querySelector('.card-text'), card, true);
  back.appendChild(createPeekTimer());
  el.classList.add('flipped', 'hinting', 'no-hint');
  el.querySelector('.flip-hint')?.remove();
  setStudyButtons(true, true);
}

function endHint() {
  peekTimer = null;
  isHinting = false;
  isFlipped = false;
  const el = document.querySelector('#study-content .flashcard');
  if (!el) return;
  el.classList.remove('flipped');
  setStudyButtons(false, false);
  // swap the back face to the answer only after it has turned away
  setTimeout(() => {
    if (!el.isConnected || isHinting || isConfirming || isPeeked) return;   // another flip took over meanwhile
    el.classList.remove('hinting');
    el.querySelector('.peek-timer')?.remove();
    const back = el.querySelector('.flashcard-back');
    const card = currentStudyCard();
    if (back && card) setBackFace(back.querySelector('.card-label'), back.querySelector('.card-text'), card, false);
  }, FLIP_MS + 50);
}

function setStudyButtons(wrongDisabled, correctDisabled) {
  const wrong = document.querySelector('#study-content .btn-wrong');
  const know = document.querySelector('#study-content .btn-correct');
  if (wrong) wrong.disabled = wrongDisabled;
  if (know) know.disabled = correctDisabled;
}

/** "Don't know": show the answer for a reading pause, then the card leaves left. A second press skips the wait. */
function dontKnow() {
  if (isHinting || isConfirming) return;
  if (isPeeked) {
    if (Date.now() - peekStart < FLIP_MS + 150) return;   // ignore double clicks during the flip
    markWrong();
    return;
  }
  const card = currentStudyCard();
  if (!card) return;

  peekReadMs = readingTime(card.answer);
  isFlipped = true;
  isPeeked = true;
  peekStart = Date.now();
  peekTimer = setTimeout(markWrong, FLIP_MS + peekReadMs);

  const el = document.querySelector('#study-content .flashcard');
  if (!el) { renderStudyMode(); return; }
  const back = el.querySelector('.flashcard-back');
  setBackFace(back.querySelector('.card-label'), back.querySelector('.card-text'), card, false);
  back.querySelector('.peek-timer')?.remove();
  back.appendChild(createPeekTimer());
  el.classList.add('flipped', 'peeked', 'no-hint');
  el.classList.remove('hinting');
  el.querySelector('.flip-hint')?.remove();
  setStudyButtons(false, true);
}

function cancelPeek() {
  clearTimeout(peekTimer);
  peekTimer = null;
  isPeeked = false;
  isHinting = false;
  isConfirming = false;
  hintUsed = false;
}

/** Countdown strip on the back face; starts once the flip has finished. */
function createPeekTimer() {
  const bar = document.createElement('div');
  bar.className = 'peek-timer';
  const fill = document.createElement('span');
  // negative delay when re-rendered mid-countdown, so the strip carries on where it was
  fill.style.animationDuration = peekReadMs + 'ms';
  fill.style.animationDelay = (FLIP_MS - (Date.now() - peekStart)) + 'ms';
  bar.appendChild(fill);
  return bar;
}

function markCorrect() {
  if (isPeeked || isHinting || isConfirming) return;   // answer / hint on screen: can't claim "know"
  const idx = cardSequence[cardSequenceIndex];
  const deck = decks.find(d => d.id === currentStudyDeckId);
  deck.cards[idx].correct++;
  deck.cards[idx].total++;
  sessionCorrectCount++;
  if (currentReviewMode) sessionRepeatCount++;
  saveDeck(currentUser.uid, deck);
  celebrateNext = true;
  confirmCorrect(deck.cards[idx]);
}

/** Correct answer: the card turns over to show the answer, holds briefly, then leaves to the right. */
function confirmCorrect(card) {
  const el = document.querySelector('#study-content .flashcard');
  if (!el || prefersReducedMotion()) { nextCard('right'); return; }

  peekReadMs = Math.min(550, 200 + card.answer.length * 8);

  // the progress bar reacts at once, together with the flip
  const deck = decks.find(d => d.id === currentStudyDeckId);
  const fill = document.querySelector('#study-content .progress-fill');
  const pct = document.querySelector('#study-content .study-header .progress-percent');
  if (deck && fill && pct) {
    const progress = Math.round(deck.cards.filter(c => c.correct > 0).length / deck.cards.length * 100);
    const from = displayedProgress ?? progress;
    if (from !== progress) animateProgress(pct, fill, from, progress);
    celebrateCorrect(document.querySelector('#study-content .study-header'), fill, pct);
    celebrateStart = Date.now();
    celebrateNext = false;
  }
  isConfirming = true;
  isFlipped = true;
  peekStart = Date.now();
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => nextCard('right'), FLIP_MS + peekReadMs);

  const back = el.querySelector('.flashcard-back');
  setBackFace(back.querySelector('.card-label'), back.querySelector('.card-text'), card, false);
  back.querySelector('.peek-timer')?.remove();
  el.classList.add('flipped', 'confirming', 'no-hint');
  el.classList.remove('hinting');
  el.querySelector('.flip-hint')?.remove();
  setStudyButtons(true, true);
}

function markWrong() {
  const idx = cardSequence[cardSequenceIndex];
  const deck = decks.find(d => d.id === currentStudyDeckId);
  deck.cards[idx].total++;
  sessionWrongCount++;
  if (currentReviewMode) sessionRepeatCount++;
  saveDeck(currentUser.uid, deck);
  cardSequence.push(idx);
  nextCard('left');
}

/** direction: 'left' (don't know) or 'right' (know) — the old card drifts that way and fades out
 *  while the next card appears from behind it. */
function nextCard(direction) {
  const leaving = direction && !prefersReducedMotion()
    ? document.querySelector('#study-content .flashcard')
    : null;
  const ghostCard = leaving ? leaving.cloneNode(true) : null;
  ghostCard?.classList.remove('card-enter');   // the copy must not replay the entrance
  ghostCard?.querySelector('.peek-timer')?.remove();

  cardSequenceIndex++;
  cancelPeek();
  isFlipped = false;
  if (celebrateStart) {
    // progress already animated live on the press: show the final value, let the flash finish
    cancelAnimationFrame(progressAnimFrame);
    displayedProgress = null;
    celebrateElapsed = Date.now() - celebrateStart;
    celebrateNext = celebrateElapsed < 1600;
    celebrateStart = 0;
  }
  animateCardIn = !!ghostCard;
  renderStudyMode();

  const cardContainer = document.querySelector('#study-content .card-container');
  if (ghostCard && cardContainer) {
    const ghost = document.createElement('div');
    ghost.className = `card-ghost leave-${direction}`;
    ghost.appendChild(ghostCard);
    ghost.addEventListener('animationend', () => ghost.remove());
    setTimeout(() => ghost.remove(), 700);   // safety net (e.g. background tab)
    cardContainer.appendChild(ghost);
  }

  // last card done → congratulate (after the card has left the screen)
  if (cardSequenceIndex >= cardSequence.length) {
    const deck = decks.find(d => d.id === currentStudyDeckId);
    if (deck) {
      clearTimeout(congratsTimer);
      congratsTimer = setTimeout(() => showCongrats(deck), ghostCard ? 450 : 0);
    }
  }
}

function pruneOldSessions(deck) {
  if (!Array.isArray(deck.sessions)) return;
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  deck.sessions = deck.sessions.filter(s => s.date >= cutoff);
}

function exitStudy() {
  cancelPeek();
  closeCongrats();
  if (currentStudyDeckId) {
    const deck = decks.find(d => d.id === currentStudyDeckId);
    if (deck && (sessionCorrectCount > 0 || sessionWrongCount > 0 || sessionRepeatCount > 0)) {
      if (!Array.isArray(deck.sessions)) deck.sessions = [];
      const durationSec = Math.round((Date.now() - sessionStartTime) / 1000);
      deck.sessions.push({
        date: Date.now(),
        learned: sessionCorrectCount,
        notKnown: sessionWrongCount,
        repeated: sessionRepeatCount,
        duration: durationSec,
      });
      pruneOldSessions(deck);
      saveDeck(currentUser.uid, deck);
    }
  }
  currentStudyDeckId = null;
  switchTab('study');
}

document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (!currentStudyDeckId) return;
  if (document.getElementById('congrats-dialog').style.display === 'flex') {
    if (e.key === 'Escape' || e.key === 'Enter') closeCongrats();
    return;
  }
  if (cardSequenceIndex >= cardSequence.length) return;   // finished: no card to answer
  if (e.key === 'ArrowLeft') dontKnow();
  if (e.key === 'ArrowRight') markCorrect();
  if (e.key === 'ArrowUp') { e.preventDefault(); useHint(); }
  if (e.key === 'ArrowDown') { e.preventDefault(); exitStudy(); }
});

// ─── Stats ────────────────────────────────────────────────────────────────────

function formatDuration(sec) {
  if (!sec) return '0m';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatDate(ts) {
  if (!ts) return t('never');
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function renderStats() {
  const container = document.getElementById('stats-content');
  container.innerHTML = '';

  decks.forEach(deck => pruneOldSessions(deck));

  const deckList = document.createElement('div');
  deckList.className = 'decks-grid';

  decks.forEach(deck => {
    const learned = deck.cards.filter(c => c.correct > 0).length;
    const total = deck.cards.length;
    const pct = total > 0 ? Math.round((learned / total) * 100) : 0;
    const isSelected = selectedStatDeckId === deck.id;

    const card = document.createElement('div');
    card.className = 'deck-card' + (isSelected ? ' selected' : '') + (total > 0 && learned === total ? ' mastered' : '');
    card.style.cursor = 'pointer';
    card.onclick = () => {
      selectedStatDeckId = isSelected ? null : deck.id;
      isEditingStats = false;
      renderStats();
    };

    const name = document.createElement('div');
    name.className = 'deck-name';
    name.textContent = deck.name;

    const percent = document.createElement('div');
    percent.className = 'stat-deck-percent' + (pct === 0 ? ' zero' : '');
    percent.textContent = (pct === 100 ? '✓ ' : '') + pct + '%';

    const count = document.createElement('div');
    count.className = 'stat-deck-count' + (learned > 0 ? ' earned' : '');
    count.textContent = learned + '/' + total + ' ' + t('learned_count');

    card.append(name, percent, count);
    deckList.appendChild(card);
  });

  container.appendChild(deckList);

  if (!selectedStatDeckId) return;

  const deck = decks.find(d => d.id === selectedStatDeckId);
  if (!deck) return;

  const panel = document.createElement('div');
  panel.className = 'panel stat-history-panel';

  const panelHeader = document.createElement('div');
  panelHeader.className = 'stat-history-header';

  const heading = document.createElement('h3');
  heading.textContent = t('sessions_history');

  panelHeader.appendChild(heading);
  panel.appendChild(panelHeader);

  const colHeaderTable = document.createElement('table');
  colHeaderTable.className = 'stat-history-table stat-history-col-header';
  const colHeaderThead = document.createElement('thead');
  const colHeaderRow = document.createElement('tr');
  [[t('col_date'), null], ['✓', t('col_learned')], ['✕', t('col_not_known')], ['↺', t('col_repeated')], ['⏱', t('col_duration')], [null, null]].forEach(([label, tooltip]) => {
    const th = document.createElement('th');
    if (label === null) {
      const editBtn = document.createElement('button');
      editBtn.className = 'stat-table-edit-btn' + (isEditingStats ? ' active' : '');
      editBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
      editBtn.onclick = () => {
        isEditingStats = !isEditingStats;
        renderStats();
      };
      th.appendChild(editBtn);
    } else {
      th.textContent = label;
      if (tooltip) {
        th.dataset.tooltip = tooltip;
        th.tabIndex = 0;
      }
    }
    colHeaderRow.appendChild(th);
  });
  colHeaderThead.appendChild(colHeaderRow);
  colHeaderTable.appendChild(colHeaderThead);

  const scrollArea = document.createElement('div');
  scrollArea.className = 'stat-history-scroll';
  scrollArea.appendChild(colHeaderTable);

  const sessions = deck.sessions || [];

  if (sessions.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'stat-history-empty';
    empty.textContent = t('no_sessions');
    scrollArea.appendChild(empty);
  } else {
    const byDay = new Map();
    [...sessions].reverse().forEach((s, i) => {
      const originalIdx = sessions.length - 1 - i;
      const day = new Date(s.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push({ s, originalIdx });
    });

    byDay.forEach((entries, day) => {
      const tableWrap = document.createElement('div');
      tableWrap.className = 'stat-table-wrap';

      const table = document.createElement('table');
      table.className = 'stat-history-table';

      const tbody = document.createElement('tbody');
      entries.forEach(({ s, originalIdx }, rowIdx) => {
        const tr = document.createElement('tr');

        const tdDate = document.createElement('td');
        tdDate.className = 'stat-history-date-cell';
        if (rowIdx === 0) {
          const d = new Date(s.date);
          const shortDate = `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getFullYear()).slice(-2)}`;
          const spanFull = document.createElement('span');
          spanFull.className = 'date-full';
          spanFull.textContent = day;
          const spanShort = document.createElement('span');
          spanShort.className = 'date-short';
          spanShort.textContent = shortDate;
          tdDate.append(spanFull, spanShort);
        }
        tr.appendChild(tdDate);

        [s.learned, s.notKnown, s.repeated ?? 0, formatDuration(s.duration)].forEach(val => {
          const td = document.createElement('td');
          td.textContent = val;
          tr.appendChild(td);
        });

        const tdDel = document.createElement('td');

        const delBtn = document.createElement('button');
        delBtn.className = 'btn-danger stat-session-del-btn';
        delBtn.textContent = '✕';
        delBtn.style.visibility = isEditingStats ? 'visible' : 'hidden';
        delBtn.onclick = () => {
          deck.sessions.splice(originalIdx, 1);
          saveDeck(currentUser.uid, deck);
          renderStats();
        };
        tdDel.appendChild(delBtn);
        tr.appendChild(tdDel);

        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      tableWrap.appendChild(table);
      scrollArea.appendChild(tableWrap);
    });
  }

  panel.appendChild(scrollArea);
  container.appendChild(panel);
}


function toggleTheme() {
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



/*** Authentication Functions */
/* ------------------------- */

/** Handle Login */

async function handleLogin()
{
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value.trim();
  const errorEl = document.getElementById('auth-error');

  if (!email || !password) {
    errorEl.textContent = t('enter_emailAndPassword');
    return;
  }

  try {
    await loginUser(email, password);
  } catch (e) {
    if (e.code === 'auth/invalid-credential' || e.code === 'auth/wrong-password') {
      errorEl.textContent = t('incorrect_email_or_password');
    } else {
      errorEl.textContent = t('something_went_wrong');
    }
  }
}


/* Handle Register ------ */

async function handleRegister()
{
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value.trim();
  const errorEl = document.getElementById('auth-error');

  if (!email.includes('@')) {
    errorEl.textContent = t('valid_emailAndPassword');
    return;
  }

  if (password.length < 6) {
    errorEl.textContent = t('password_length');
    return;
  }

  try {
    await registerUser(email, password);
  } catch (e) {
    if (e.code === 'auth/email-already-in-use') {
      errorEl.textContent = t('email_already_in_use');
    } else {
      errorEl.textContent = t('something_went_wrong');
    }
  }
}

async function handleSignIn() {
  const email = document.getElementById('signinEmail').value.trim();
  const password = document.getElementById('signinPassword').value.trim();
  const errorEl = document.getElementById('signin-error');

  if (!email.includes('@')) {
    errorEl.textContent = t('valid_emailAndPassword');
    return;
  }

  if (password.length < 6) {
    errorEl.textContent = t('password_length');
    return;
  }

  try {
    await loginUser(email, password);
  } catch (e) {
    if (e.code === 'auth/invalid-credential' || e.code === 'auth/wrong-password') {
      errorEl.textContent = t('incorrect_email_or_password');
    } else {
      errorEl.textContent = t('something_went_wrong');
    }
  }
}

function showRegisterScreen() {
  document.getElementById('signin-screen').style.display = 'none';
  document.getElementById('auth-screen').style.display = 'flex';
}

function handleLogout()
{
  logoutUser();
}


/* render account info */

function switchTab(tab) {
  cancelPeek();
  document.querySelectorAll('.content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
  document.getElementById(tab).classList.add('active');
  document.querySelector(`[data-tab="${tab}"]`).classList.add('active');

  if (tab === 'stats') renderStats();
  if (tab !== 'stats') selectedStatDeckId = null;
  if (tab === 'decks') renderDecks();
  if (tab === 'study') renderStudyDecks();
  if (tab === 'account') renderAccount(); 
}

function renderAccount() {
  const container = document.getElementById('account-content');
  container.innerHTML = '';

  const panel = document.createElement('div');
  panel.className = 'panel';

  const title = document.createElement('h2');
  title.textContent = 'Account Info';

  const email = document.createElement('div');
  email.className = 'form-group';
  email.innerHTML = `<label>Email</label><p>${currentUser.email}</p>`;

  const provider = currentUser.providerData[0]?.providerId;
  const isGoogle = provider === 'google.com';

  const passRow = document.createElement('div');
  passRow.className = 'form-group';
  passRow.innerHTML = isGoogle
    ? `<label>Password</label><p>Signed in with Google</p>`
    : `<label>Password</label><p>••••••••</p>`;

  const logoutBtn = document.createElement('button');
  logoutBtn.className = 'btn-danger';
  logoutBtn.textContent = 'Sign Out';
  logoutBtn.onclick = handleLogout;

  panel.append(title, email, passRow, logoutBtn);
  container.appendChild(panel);
}

function goToSignIn() {
  document.getElementById('app').style.display = 'none';
  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('signin-screen').style.display = 'flex';
}


function goToLanding() {
  if (currentUser) return;

  document.getElementById('app').style.display = 'none';
  document.getElementById('signin-screen').style.display = 'none';
  document.getElementById('auth-screen').style.display = 'flex';
}





// ─── Expose to window (required for onclick in HTML with type="module") ───────


window.handleSignIn = handleSignIn;
window.showRegisterScreen = showRegisterScreen;

window.handleGoogleLogin = async function() {
  try {
    await loginWithGoogle();
  } catch (e) {
    if (e.code === 'auth/popup-closed-by-user') return;
    const errEl = document.getElementById('signin-screen')?.style.display === 'flex'
      ? document.getElementById('signin-error')
      : document.getElementById('auth-error');
    if (errEl) errEl.textContent = e.message;
  }
}

window.cycleLang = cycleLang;
window.renderAccount = renderAccount;
window.handleLogin = handleLogin;
window.handleRegister = handleRegister;
window.handleLogout = handleLogout;
window.switchTab = switchTab;
window.showCreateDeckForm = showCreateDeckForm;
window.hideDeckForm = hideDeckForm;
window.createDeck = createDeck;
window.deleteDeck = deleteDeck;
window.showAddCardForm = showAddCardForm;
window.hideAddCardForm = hideAddCardForm;
window.addCard = addCard;
window.confirmYes = confirmYes;
window.confirmNo = confirmNo;
window.showEditDeckForm = showEditDeckForm;
window.saveEditDeck = saveEditDeck;
window.toggleTheme = toggleTheme;
window.goToSignIn = goToSignIn;
window.goToLanding = goToLanding;
window.triggerImportJSON = triggerImportJSON;
window.importJSON = importJSON;
window.confirmImport = confirmImport;
window.cancelImport = cancelImport;
window.closeJsonHintDialog = closeJsonHintDialog;
window.proceedImportJSON = proceedImportJSON;
window.proceedImportJSONSkip = proceedImportJSONSkip;
window.triggerExportJSON = triggerExportJSON;
window.confirmExport = confirmExport;
window.cancelExport = cancelExport;
window.selectDeck = selectDeck;
Object.defineProperty(window, 'selectedDeckId', { get: () => selectedDeckId });


