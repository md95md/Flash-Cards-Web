// Shared constants and the one mutable state object every module reads and writes.
// (ES modules can't reassign each other's `let` variables, so state lives as properties of `state`.)

export const CARD_LIMIT = 100;   // cards per deck
export const DECK_LIMIT = 10;    // decks per user
export const FLIP_MS = 600;      // must match the .flashcard transform transition in styles.css

export const state = {
  // session
  currentUser: null,
  lang: 'en',
  langIndex: 0,

  // decks tab
  decks: [],
  selectedDeckId: null,
  selectedCardIdx: null,
  cardSelectMode: false,         // "Select" mode: tick several cards and delete them at once
  checkedCards: new Set(),       // card indexes ticked in that mode
  editingCardIdx: null,
  cardSearchQuery: '',
  confirmCallback: null,         // what the shared "are you sure?" dialog does on Yes

  // study / repeat session
  currentStudyDeckId: null,
  currentReviewMode: false,      // Repeat: go through the cards that were already learned
  cardSequence: [],              // queue of card indexes; a missed card is appended again
  cardSequenceIndex: 0,
  sessionCorrectCount: 0,
  sessionWrongCount: 0,
  sessionRepeatCount: 0,
  sessionStartTime: 0,

  // card on screen. "Don't know" turns it over to show the answer (isPeeked); after a reading
  // pause it leaves left. A card with a hint can flip once to the hint (isHinting) and back.
  // "Know" shows the answer for a moment (isConfirming) before the card leaves right.
  isFlipped: false,
  isPeeked: false,
  isHinting: false,
  isConfirming: false,
  hintUsed: false,
  peekTimer: null,
  peekStart: 0,
  peekReadMs: 0,                 // how long the answer / hint stays visible after the flip
  animateCardIn: false,          // next rendered card slides in from behind

  // study header
  displayedProgress: null,       // % currently shown in the header bar
  progressAnimFrame: 0,
  celebrateNext: false,          // next render plays the "correct answer" flash
  celebrateStart: 0,             // when the live flash began (0 = none running)
  celebrateElapsed: 0,           // ms of the flash already played before a re-render

  // progress tab
  selectedStatDeckId: null,
  isEditingStats: false,
};
