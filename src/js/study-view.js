// Rendering of the study screen: deck list, header progress (bar or counter), card and controls.
import { t } from './i18n.js';
import { switchTab } from './nav.js';
import { state, FLIP_MS } from './state.js';
import { dontKnow, exitStudy, markCorrect, startStudy, useHint } from './study.js';
import { deckProgress, getStudyDeck, prefersReducedMotion } from './utils.js';

export function renderStudyDecks() {
  const container = document.getElementById('study-content');
  container.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'study-decks-grid';

  state.decks.forEach(deck => {
    const hasCards = deck.cards.length > 0;
    const allLearned = deckProgress(deck).complete;

    const item = document.createElement('div');
    item.className = 'deck-item';

    const info = document.createElement('div');
    info.className = 'deck-item-info';

    const title = document.createElement('div');
    title.className = 'deck-item-title';
    title.textContent = deck.name;

    info.append(title);
    if (deck.description) {
      const subtitle = document.createElement('div');
      subtitle.className = 'deck-item-stats';
      subtitle.textContent = deck.description;
      info.append(subtitle);
    }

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

export function renderStudyMode() {
  const container = document.getElementById('study-content');
  container.innerHTML = '';

  const deck = getStudyDeck();

  if (!deck || deck.cards.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = t('no_cards_in_deck');
    container.appendChild(empty);
    return;
  }

  if (state.cardSequenceIndex >= state.cardSequence.length) {
    const panel = document.createElement('div');
    panel.className = 'panel-center';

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
    state.celebrateNext = false;
    return;
  }

  const currentCard = deck.cards[state.cardSequence[state.cardSequenceIndex]];
  // One header for Study and Repeat: title, a counter and a bar. Only the numbers differ (see studyProgress).
  const info = studyProgress(deck, state.cardSequenceIndex);
  // when the value changed since the last render, start from the old one and animate to the new one
  const progressFrom = state.displayedProgress ?? info.pct;
  const progressAnimated = progressFrom !== info.pct && !prefersReducedMotion();
  const shown = progressAnimated ? progressFrom : info.pct;

  const header = document.createElement('div');
  header.className = 'study-header';

  const headerTop = document.createElement('div');
  headerTop.className = 'study-header-top';

  const titleEl = document.createElement('div');
  titleEl.className = 'study-title';
  titleEl.textContent = deck.name;

  const progressPct = document.createElement('div');
  progressPct.className = 'progress-percent';
  progressPct.textContent = info.label(shown);
  headerTop.append(titleEl, progressPct);

  const progressBar = document.createElement('div');
  progressBar.className = 'progress-bar';
  const progressFill = document.createElement('div');
  progressFill.className = 'progress-fill';
  progressFill.style.width = shown + '%';
  progressBar.appendChild(progressFill);

  header.append(headerTop, progressBar);

  // Flashcard
  const cardContainer = document.createElement('div');
  cardContainer.className = 'card-container';

  const canHint = !!currentCard.hint && !state.hintUsed && !state.isPeeked;

  const flashcard = document.createElement('div');
  flashcard.className = 'flashcard'
    + (state.isFlipped ? ' flipped' : '')
    + (state.isPeeked ? ' peeked' : '')
    + (state.isHinting ? ' hinting' : '')
    + (state.isConfirming ? ' confirming' : '')
    + (canHint ? '' : ' no-hint')
    + (state.animateCardIn ? ' card-enter' : '');
  state.animateCardIn = false;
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
  setBackFace(backLabel, backText, currentCard, state.isHinting);
  back.append(backLabel, backText);
  if (state.isPeeked || state.isHinting) back.appendChild(createPeekTimer());   // confirmation (correct answer) has no strip

  flashcard.append(front, back);
  cardContainer.appendChild(flashcard);

  // Controls
  const controls = document.createElement('div');
  controls.className = 'controls';

  const wrongBtn = document.createElement('button');
  wrongBtn.className = 'btn-wrong';
  wrongBtn.textContent = t('dont_know');
  wrongBtn.onclick = dontKnow;
  wrongBtn.disabled = state.isHinting || state.isConfirming;

  const correctBtn = document.createElement('button');
  correctBtn.className = 'btn-correct';
  correctBtn.textContent = t('know');
  correctBtn.onclick = markCorrect;
  correctBtn.disabled = state.isPeeked || state.isHinting || state.isConfirming;   // can't claim "know" while the answer / hint is on screen

  controls.append(wrongBtn, correctBtn);

  const exitWrap = document.createElement('div');
  exitWrap.className = 'exit-wrap';
  const exitBtn = document.createElement('button');
  exitBtn.textContent = t('exit');
  exitBtn.onclick = exitStudy;
  exitWrap.appendChild(exitBtn);

  container.append(header, cardContainer, controls, exitWrap);

  if (progressAnimated) animateProgress(progressPct, progressFill, progressFrom, info.pct, info.label);
  else state.displayedProgress = info.pct;

  if (state.celebrateNext) {
    state.celebrateNext = false;
    celebrateCorrect(header, progressFill, progressPct, state.celebrateElapsed);
    state.celebrateElapsed = 0;
  }
}

/** What the study header shows. Study: share of learned cards. Repeat: place in the current pass.
 *  `position` is the index of the card on screen; `pct` fills the bar, `label(p)` is the counter text for a bar value p. */
export function studyProgress(deck, position) {
  if (state.currentReviewMode) {
    const total = state.cardSequence.length;
    const at = Math.min(position + 1, total);
    return {
      pct: total ? (at / total) * 100 : 0,
      label: p => `${Math.min(total, Math.round((p / 100) * total))} / ${total}`,
    };
  }
  return { pct: deckProgress(deck).pct, label: p => `${Math.round(p)}%` };
}

/** "Correct answer" reward: the bar flashes a brighter, lighter colour and settles back. */
export function celebrateCorrect(header, fillEl, pctEl, elapsed = 0) {
  if (prefersReducedMotion()) return;
  for (const el of [header, pctEl, fillEl]) {
    if (!el) continue;
    el.style.animationDelay = elapsed ? `-${elapsed}ms` : '';   // carry on where a re-render cut it
    el.classList.add('celebrate');
  }
}

/** Grow the bar, run a highlight wave across it and count the number up. */
export function animateProgress(pctEl, fillEl, from, to, label) {
  cancelAnimationFrame(state.progressAnimFrame);
  const duration = 900;
  void fillEl.offsetWidth;            // commit the start width before changing it
  fillEl.classList.add('growing');
  pctEl.classList.add('bump');
  fillEl.style.width = to + '%';

  const start = performance.now();
  const tick = now => {
    const k = Math.min(1, (now - start) / duration);
    state.displayedProgress = from + (to - from) * (1 - Math.pow(1 - k, 3));
    pctEl.textContent = label(state.displayedProgress);
    if (k < 1) {
      state.progressAnimFrame = requestAnimationFrame(tick);
    } else {
      state.displayedProgress = to;
      fillEl.classList.remove('growing');
      pctEl.classList.remove('bump');
    }
  };
  state.progressAnimFrame = requestAnimationFrame(tick);
}

/** Fills the back face with the hint (showHint) or the answer. */
export function setBackFace(labelEl, textEl, card, showHint) {
  labelEl.textContent = showHint ? t('hint') : t('answer');
  textEl.textContent = showHint ? card.hint : card.answer;
}

/** Countdown strip on the back face; starts once the flip has finished. */
export function createPeekTimer() {
  const bar = document.createElement('div');
  bar.className = 'peek-timer';
  const fill = document.createElement('span');
  // negative delay when re-rendered mid-countdown, so the strip carries on where it was
  fill.style.animationDuration = state.peekReadMs + 'ms';
  fill.style.animationDelay = (FLIP_MS - (Date.now() - state.peekStart)) + 'ms';
  bar.appendChild(fill);
  return bar;
}
