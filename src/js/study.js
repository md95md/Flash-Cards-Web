// Study / Repeat session logic: card queue, hint and answer reveals, scoring, finishing the deck.
import { saveDeck } from './firebase.js';
import { t } from './i18n.js';
import { switchTab } from './nav.js';
import { state, FLIP_MS } from './state.js';
import { animateProgress, celebrateCorrect, createPeekTimer, renderStudyMode, setBackFace, studyProgress } from './study-view.js';
import { closeDialog, formatDuration, getStudyDeck, openDialog, prefersReducedMotion, pruneOldSessions } from './utils.js';

let congratsTimer = null;

/** Deck finished: green congratulation dialog with the session summary. */
function showCongrats(deck) {
  const repeat = state.currentReviewMode;   // the deck was already learned: this was a repetition
  document.getElementById('congrats-title').textContent = t(repeat ? 'congrats_repeat_title' : 'congrats_title');
  document.getElementById('congrats-text').textContent = repeat
    ? t('congrats_repeat_text', deck.name)
    : t('congrats_text', deck.name, deck.cards.length);
  document.getElementById('congrats-ok').textContent = t('congrats_ok');
  const durationSec = Math.round((Date.now() - state.sessionStartTime) / 1000);
  const stats = document.getElementById('congrats-stats');
  stats.innerHTML = '';
  for (const text of [
    repeat ? `↻ ${t('col_repeated')}: ${state.sessionRepeatCount}` : `✓ ${t('col_learned')}: ${state.sessionCorrectCount}`,
    `✗ ${t('col_not_known')}: ${state.sessionWrongCount}`,
    `⏱ ${formatDuration(durationSec)}`,
  ]) {
    const chip = document.createElement('span');
    chip.textContent = text;
    stats.appendChild(chip);
  }
  openDialog('congrats-dialog');
  document.getElementById('congrats-ok').focus();
}

export function closeCongrats() {
  clearTimeout(congratsTimer);
  congratsTimer = null;
  closeDialog('congrats-dialog');
}

function buildCardSequence(deckId) {
  const deck = state.decks.find(d => d.id === deckId);
  state.cardSequence = [];

  for (let i = 0; i < deck.cards.length; i++) {
    const card = deck.cards[i];
    if (state.currentReviewMode) {
      if (card.correct > 0) state.cardSequence.push(i);
    } else {
      if (card.correct === 0) state.cardSequence.push(i);
    }
  }

  if (state.cardSequence.length === 0) {
    state.cardSequence = deck.cards.map((_, i) => i);
  }

  for (let i = state.cardSequence.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [state.cardSequence[i], state.cardSequence[j]] = [state.cardSequence[j], state.cardSequence[i]];
  }
}

export function startStudy(deckId, reviewMode = false) {
  state.currentStudyDeckId = deckId;
  state.currentReviewMode = reviewMode;

  const deck = state.decks.find(d => d.id === deckId);
  if (!deck || deck.cards.length === 0) {
    alert(t('no_cards'));
    return;
  }

  buildCardSequence(deckId);
  state.cardSequenceIndex = 0;
  cancelPeek();
  state.isFlipped = false;
  state.displayedProgress = null;
  state.celebrateStart = 0;
  state.celebrateElapsed = 0;
  state.sessionCorrectCount = 0;
  state.sessionWrongCount = 0;
  state.sessionRepeatCount = 0;
  state.sessionStartTime = Date.now();
  renderStudyMode();
}

function currentStudyCard() {
  const deck = getStudyDeck();
  return deck?.cards[state.cardSequence[state.cardSequenceIndex]];
}

function readingTime(text) {
  return Math.min(4000, 1200 + text.length * 40);   // longer text gets more time
}

/** Starts a card reveal: flags, timing and the timer that ends it. mode: 'hinting' | 'peeked' | 'confirming'. */
function beginReveal(mode, readMs, onDone) {
  state.peekReadMs = readMs;
  state.isFlipped = true;
  state.isHinting = mode === 'hinting';
  state.isPeeked = mode === 'peeked';
  state.isConfirming = mode === 'confirming';
  state.peekStart = Date.now();
  clearTimeout(state.peekTimer);
  state.peekTimer = setTimeout(onDone, FLIP_MS + readMs);
}

/** Turns the live card over to its back face (the hint or the answer). It edits the DOM in place instead of
 *  re-rendering, so the CSS flip transition plays. Returns false when there is no card on screen. */
function showBackFace(card, mode, { showHint = false, strip = true, wrongOff, knowOff }) {
  const el = document.querySelector('#study-content .flashcard');
  if (!el) return false;
  const back = el.querySelector('.flashcard-back');
  setBackFace(back.querySelector('.card-label'), back.querySelector('.card-text'), card, showHint);
  back.querySelector('.peek-timer')?.remove();
  if (strip) back.appendChild(createPeekTimer());   // countdown strip (not for a correct answer)
  el.classList.remove('hinting');
  el.classList.add('flipped', mode, 'no-hint');
  el.querySelector('.flip-hint')?.remove();
  setStudyButtons(wrongOff, knowOff);
  return true;
}

/** Cards with a hint: flip to the hint once, pause, flip back. Both answers stay disabled meanwhile. */
export function useHint() {
  const card = currentStudyCard();
  if (!card?.hint || state.hintUsed || state.isPeeked || state.isHinting) return;

  state.hintUsed = true;
  beginReveal('hinting', readingTime(card.hint), endHint);
  if (!showBackFace(card, 'hinting', { showHint: true, wrongOff: true, knowOff: true })) renderStudyMode();
}

function endHint() {
  state.peekTimer = null;
  state.isHinting = false;
  state.isFlipped = false;
  const el = document.querySelector('#study-content .flashcard');
  if (!el) return;
  el.classList.remove('flipped');
  setStudyButtons(false, false);
  // swap the back face to the answer only after it has turned away
  setTimeout(() => {
    if (!el.isConnected || state.isHinting || state.isConfirming || state.isPeeked) return;   // another flip took over meanwhile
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
export function dontKnow() {
  if (state.isHinting || state.isConfirming) return;
  if (state.isPeeked) {
    if (Date.now() - state.peekStart < FLIP_MS + 150) return;   // ignore double clicks during the flip
    markWrong();
    return;
  }
  const card = currentStudyCard();
  if (!card) return;

  beginReveal('peeked', readingTime(card.answer), markWrong);
  if (!showBackFace(card, 'peeked', { wrongOff: false, knowOff: true })) renderStudyMode();
}

export function cancelPeek() {
  clearTimeout(state.peekTimer);
  state.peekTimer = null;
  state.isPeeked = false;
  state.isHinting = false;
  state.isConfirming = false;
  state.hintUsed = false;
}

/** Counts one answer: the card's stats, the session totals, and a missed card goes to the back of the queue. */
function recordAnswer(known) {
  const deck = getStudyDeck();
  const idx = state.cardSequence[state.cardSequenceIndex];
  const card = deck.cards[idx];
  card.total++;
  if (known) {
    card.correct++;
    state.sessionCorrectCount++;
  } else {
    state.sessionWrongCount++;
    state.cardSequence.push(idx);
  }
  if (state.currentReviewMode) state.sessionRepeatCount++;
  saveDeck(state.currentUser.uid, deck);
  return card;
}

export function markCorrect() {
  if (state.isPeeked || state.isHinting || state.isConfirming) return;   // answer / hint on screen: can't claim "know"
  state.celebrateNext = true;
  confirmCorrect(recordAnswer(true));
}

function markWrong() {
  recordAnswer(false);
  nextCard('left');
}

/** Correct answer: the card turns over to show the answer, holds briefly, then leaves to the right.
 *  The header (bar / counter and its flash) reacts at once, together with the flip. */
function confirmCorrect(card) {
  if (!document.querySelector('#study-content .flashcard') || prefersReducedMotion()) { nextCard('right'); return; }

  const fill = document.querySelector('#study-content .progress-fill');
  const pct = document.querySelector('#study-content .progress-percent');
  if (fill && pct) {
    const info = studyProgress(getStudyDeck(), state.cardSequenceIndex + 1);
    const from = state.displayedProgress ?? info.pct;
    if (from !== info.pct) animateProgress(pct, fill, from, info.pct, info.label);
    celebrateCorrect(document.querySelector('#study-content .study-header'), fill, pct);
    state.celebrateStart = Date.now();
    state.celebrateNext = false;
  }

  beginReveal('confirming', Math.min(550, 200 + card.answer.length * 8), () => nextCard('right'));
  showBackFace(card, 'confirming', { strip: false, wrongOff: true, knowOff: true });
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

  state.cardSequenceIndex++;
  cancelPeek();
  state.isFlipped = false;
  if (state.celebrateStart) {
    // progress already animated live on the press: show the final value, let the flash finish
    cancelAnimationFrame(state.progressAnimFrame);
    state.displayedProgress = null;
    state.celebrateElapsed = Date.now() - state.celebrateStart;
    state.celebrateNext = state.celebrateElapsed < 1600;
    state.celebrateStart = 0;
  }
  state.animateCardIn = !!ghostCard;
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
  if (state.cardSequenceIndex >= state.cardSequence.length) {
    const deck = getStudyDeck();
    if (deck) {
      clearTimeout(congratsTimer);
      congratsTimer = setTimeout(() => showCongrats(deck), ghostCard ? 450 : 0);
    }
  }
}

export function exitStudy() {
  cancelPeek();
  closeCongrats();
  if (state.currentStudyDeckId) {
    const deck = getStudyDeck();
    if (deck && (state.sessionCorrectCount > 0 || state.sessionWrongCount > 0 || state.sessionRepeatCount > 0)) {
      if (!Array.isArray(deck.sessions)) deck.sessions = [];
      const durationSec = Math.round((Date.now() - state.sessionStartTime) / 1000);
      deck.sessions.push({
        date: Date.now(),
        learned: state.sessionCorrectCount,
        notKnown: state.sessionWrongCount,
        repeated: state.sessionRepeatCount,
        duration: durationSec,
      });
      pruneOldSessions(deck);
      saveDeck(state.currentUser.uid, deck);
    }
  }
  state.currentStudyDeckId = null;
  switchTab('study');
}

document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (!state.currentStudyDeckId) return;
  if (document.getElementById('congrats-dialog').style.display === 'flex') {
    if (e.key === 'Escape' || e.key === 'Enter') closeCongrats();
    return;
  }
  if (state.cardSequenceIndex >= state.cardSequence.length) return;   // finished: no card to answer
  if (e.key === 'ArrowLeft') dontKnow();
  if (e.key === 'ArrowRight') markCorrect();
  if (e.key === 'ArrowUp') { e.preventDefault(); useHint(); }
  if (e.key === 'ArrowDown') { e.preventDefault(); exitStudy(); }
});
