// Browser tests for the "basic bad input" cases: empty / whitespace-only / invisible / numeric text,
// over-long values, broken JSON imports, and the study flow (hint, don't know).
// Run: serve the repo root and open /tests/harness.html (see tests/README.md).

const $ = id => document.getElementById(id);
// field limits (must match CARD_FIELDS in app.js)
const LIM = { question: 60, subtitle: 40, answer: 60, hint: 60 };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
window.__results = results;

async function waitFor(fn, timeout = 4000, label = 'condition') {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const v = fn();
    if (v) return v;
    await sleep(25);
  }
  throw new Error('timed out waiting for ' + label);
}

function assert(cond, msg) { if (!cond) throw new Error(msg); }
function eq(actual, expected, msg) {
  if (actual !== expected) throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

async function test(group, name, fn) {
  const entry = { group, name, ok: true, error: '' };
  try { await fn(); } catch (e) { entry.ok = false; entry.error = e.message; }
  results.push(entry);
  render();
}

function render() {
  const failed = results.filter(r => !r.ok);
  const lines = [`${results.length - failed.length}/${results.length} passed`];
  let group = '';
  for (const r of results) {
    if (r.group !== group) { group = r.group; lines.push('', '▸ ' + group); }
    lines.push(`  ${r.ok ? '✔' : '✘'} ${r.name}${r.ok ? '' : '\n      → ' + r.error}`);
  }
  const el = $('test-report');
  if (el) el.textContent = lines.join('\n');
}

// ─── helpers around the real UI ────────────────────────────────────────────────

const alerts = [];
window.alert = m => { alerts.push(String(m)); };

function setInput(id, value) {
  const el = $(id);
  el.value = value;                                   // bypasses maxlength, like a script / odd paste would
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function deckCards() { return Object.values(window.__db).find(d => d.id === currentDeckId)?.cards ?? []; }
let currentDeckId = null;

function savedDecks() { return Object.values(window.__db); }

async function selectDeckByName(name) {
  const card = await waitFor(() => [...document.querySelectorAll('#decks-list .deck-card')]
    .find(c => c.querySelector('.deck-name')?.textContent === name), 3000, 'deck card ' + name);
  if (!card.classList.contains('selected')) card.click();
  await waitFor(() => $('deck-controls').style.display === 'block', 2000, 'deck controls');
  currentDeckId = savedDecks().find(d => d.name === name)?.id ?? null;
}

/** Fill the add-card form like a user would and press the button. Returns what happened. */
function submitCard(fields) {
  const before = window.__saveCount;
  const alertsBefore = alerts.length;
  showAddCardForm();
  setInput('questionInput', fields.question ?? '');
  setInput('subtitleInput', fields.subtitle ?? '');
  setInput('answerInput', fields.answer ?? '');
  setInput('hintInput', fields.hint ?? '');
  $('card-form-submit').click();
  return { saved: window.__saveCount > before, alerted: alerts.length > alertsBefore };
}

function lastCard() { const c = deckCards(); return c[c.length - 1]; }

let lastDeckTs = 0;
function submitDeck(name, desc) {
  while (Date.now() === lastDeckTs) { /* deck ids are Date.now(): never create two in one millisecond */ }
  lastDeckTs = Date.now();
  const before = window.__saveCount;
  const alertsBefore = alerts.length;
  showCreateDeckForm();
  setInput('deckNameInput', name);
  setInput('deckDescInput', desc);
  document.querySelector('#create-deck-form .btn-primary').click();
  return {
    saved: window.__saveCount > before,
    alerted: alerts.length > alertsBefore,
    descError: $('deck-desc-error').style.display === 'block',
  };
}

async function importText(text) {
  const input = { target: { files: [new File([text], 'cards.json', { type: 'application/json' })] } };
  importJSON(input);
  await waitFor(() => $('import-preview-dialog').style.display === 'flex' || $('json-hint-dialog').style.display === 'flex', 3000, 'import dialog');
  const preview = $('import-preview-dialog').style.display === 'flex';
  const rows = preview ? [...document.querySelectorAll('#import-preview-list .card-list-item')].length : 0;
  return { preview, hintDialog: !preview, rows, notice: $('import-duplicate-notice').textContent };
}

function closeDialogs() {
  cancelImport();
  $('json-hint-dialog').style.display = 'none';
  $('limit-dialog').style.display = 'none';
}

// ─── tests ─────────────────────────────────────────────────────────────────────

async function run() {
  await waitFor(() => document.querySelector('#decks-list .deck-card'), 6000, 'seeded deck list');

  const INVISIBLE = '​‌‍﻿⁠\u0001\u0007‮­';

  // ── card form ────────────────────────────────────────────────────────────────
  await selectDeckByName('French Basics');
  const baseline = deckCards().length;

  await test('Card form', 'empty fields are rejected with a message', () => {
    const r = submitCard({ question: '', answer: '' });
    assert(!r.saved && r.alerted, JSON.stringify(r));
  });

  await test('Card form', 'spaces / tabs / nbsp / ideographic spaces only are rejected', () => {
    for (const blank of ['     ', '\t\t', '   ', '　　', ' \n \n ']) {
      const r = submitCard({ question: blank, answer: blank });
      assert(!r.saved, `blank ${JSON.stringify(blank)} was saved`);
    }
  });

  await test('Card form', 'a real question with a blank answer (and vice versa) is rejected', () => {
    assert(!submitCard({ question: 'Hello', answer: '    ' }).saved, 'blank answer saved');
    assert(!submitCard({ question: '    ', answer: 'Hi' }).saved, 'blank question saved');
  });

  await test('Card form', 'zero-width / control / bidi-override characters only are rejected', () => {
    const r = submitCard({ question: INVISIBLE, answer: INVISIBLE });
    assert(!r.saved, 'invisible-only card was saved');
    assert(!submitCard({ question: 'Real question', answer: '​​' }).saved, 'invisible answer saved');
  });

  await test('Card form', 'a lone surrogate (broken emoji) is not a valid text', () => {
    assert(!submitCard({ question: '\uD83D', answer: '\uDE00' }).saved, 'lone surrogates saved');
  });

  await test('Card form', 'digits-only question and answer are valid and kept as text', () => {
    const r = submitCard({ question: '2024', answer: '0123456789' });
    assert(r.saved, 'digits-only card rejected');
    eq(lastCard().question, '2024', 'question');
    eq(lastCard().answer, '0123456789', 'answer (leading zero kept)');
    assert(typeof lastCard().answer === 'string', 'answer is not a string');
  });

  await test('Card form', '"0" is a valid answer (not treated as empty)', () => {
    assert(submitCard({ question: '1 - 1', answer: '0' }).saved, '"0" rejected');
  });

  await test('Card form', 'whitespace-only subtitle / hint → fields are not stored at all', () => {
    const r = submitCard({ question: 'Plain card', answer: 'Plain', subtitle: '    ', hint: '​ \t' });
    assert(r.saved, 'card not saved');
    assert(!('subtitle' in lastCard()), 'subtitle key stored');
    assert(!('hint' in lastCard()), 'hint key stored');
    eq(window.__saveErrors.length, 0, 'database rejected the deck: ' + window.__saveErrors.join('; '));
  });

  await test('Card form', 'subtitle and hint are saved when filled', () => {
    submitCard({ question: 'Bonsoir', answer: 'Good evening', subtitle: '[bɔ̃swaʁ]', hint: 'said after 6 pm' });
    eq(lastCard().subtitle, '[bɔ̃swaʁ]', 'subtitle');
    eq(lastCard().hint, 'said after 6 pm', 'hint');
  });

  await test('Card form', 'inner whitespace is collapsed and edges trimmed', () => {
    submitCard({ question: '  hello      world \t again  ', answer: ' x ' });
    eq(lastCard().question, 'hello world again', 'question');
    eq(lastCard().answer, 'x', 'answer');
  });

  await test('Card form', 'control / invisible characters inside a word are stripped', () => {
    submitCard({ question: 'a\u0000b‮c​d', answer: 'ok' });
    eq(lastCard().question, 'abcd', 'question');
  });

  await test('Card form', 'values over the limit (script / odd paste) are cut to 60 / 40 / 60 / 60', () => {
    submitCard({ question: 'q'.repeat(500), answer: 'a'.repeat(500), subtitle: 's'.repeat(200), hint: 'h'.repeat(300) });
    const c = lastCard();
    eq(c.question.length, LIM.question, 'question length');
    eq(c.answer.length, LIM.answer, 'answer length');
    eq(c.subtitle.length, LIM.subtitle, 'subtitle length');
    eq(c.hint.length, LIM.hint, 'hint length');
  });

  await test('Card form', 'inputs carry maxlength, counters follow typing, limit error appears at the limit', () => {
    showAddCardForm();
    const limits = { questionInput: LIM.question, subtitleInput: LIM.subtitle, answerInput: LIM.answer, hintInput: LIM.hint };
    for (const [id, max] of Object.entries(limits)) {
      eq(Number($(id).maxLength), max, id + ' maxlength');
      const key = id.replace('Input', '');
      setInput(id, 'x'.repeat(max));
      eq($(key + 'Counter').textContent, `${max}/${max}`, key + ' counter');
      eq($(key + '-limit-error').style.display, 'block', key + ' limit error');
      assert($(key + '-limit-error').textContent.includes(String(max)), key + ' error text should name the limit');
      setInput(id, 'x');
      eq($(key + '-limit-error').style.display, 'none', key + ' limit error hides again');
    }
    hideAddCardForm();
  });

  await test('Card form', 'cancelling clears every field, counter and error', () => {
    showAddCardForm();
    setInput('questionInput', 'x'.repeat(LIM.question));
    setInput('hintInput', 'y'.repeat(LIM.hint));
    hideAddCardForm();
    for (const id of ['questionInput', 'subtitleInput', 'answerInput', 'hintInput']) eq($(id).value, '', id);
    eq($('hintCounter').textContent, '0/' + LIM.hint, 'hint counter');
    eq($('hint-limit-error').style.display, 'none', 'hint error');
    showAddCardForm();                                 // re-opening must not show old text either
    eq($('questionInput').value, '', 'question after reopen');
    hideAddCardForm();
  });

  await test('Card form', 'markup in text is shown as text, never as HTML', () => {
    const payload = '<img src=x onerror="window.__xss=1"><b>bold</b>';
    submitCard({ question: payload, answer: '<script>window.__xss=2</script>', subtitle: '<i>i</i>', hint: '<u>u</u>' });
    assert(!window.__xss, 'script ran');
    assert(!document.querySelector('#cards-list img, #cards-list b, #cards-list script'), 'HTML got injected into the card list');
    eq(lastCard().question, payload, 'text stored as typed');
  });

  await test('Card form', 'emoji (surrogate pairs) survive', () => {
    submitCard({ question: '😀 smile 🇫🇷', answer: '👍' });
    eq(lastCard().question, '😀 smile 🇫🇷', 'question');
  });

  await test('Card form', 'editing: blanking the question is rejected; clearing the hint removes it', () => {
    const idx = deckCards().findIndex(c => c.question === 'Bonsoir');
    assert(idx >= 0, 'Bonsoir card missing');
    const row = [...document.querySelectorAll('#cards-grid .card-list-item')].find(r => r.textContent.startsWith('Bonsoir'));
    assert(row, 'Bonsoir row missing in the list');
    row.click();
    $('card-toolbar').querySelector('button').click();          // "Edit card"
    void idx;
    eq($('hintInput').value, 'said after 6 pm', 'edit form shows the stored hint');
    eq($('subtitleInput').value, '[bɔ̃swaʁ]', 'edit form shows the stored subtitle');
    setInput('questionInput', '   ');
    const before = window.__saveCount;
    $('card-form-submit').click();
    eq(window.__saveCount, before, 'blank edit was saved');
    setInput('questionInput', 'Bonsoir');
    setInput('hintInput', '    ');
    setInput('subtitleInput', '');
    $('card-form-submit').click();
    const c = deckCards().find(x => x.question === 'Bonsoir');
    assert(!('hint' in c) && !('subtitle' in c), 'optional keys should be gone: ' + JSON.stringify(c));
    eq(window.__saveErrors.length, 0, 'database errors: ' + window.__saveErrors.join('; '));
  });

  await test('Card form', 'card list shows a marker only for cards with a hint', async () => {
    submitCard({ question: 'With hint', answer: 'yes', hint: 'think' });
    submitCard({ question: 'Without hint', answer: 'no' });
    await sleep(50);
    const rows = [...document.querySelectorAll('#cards-grid .card-list-item')];
    const withHint = rows.find(r => r.textContent.includes('With hint'));
    const without = rows.find(r => r.textContent.includes('Without hint'));
    assert(withHint?.textContent.includes('💡 think'), 'hint missing in the row');
    assert(without && !without.textContent.includes('💡'), 'marker on a card without hint');
  });

  await test('Card form', 'search with regex characters does not crash and finds the text', async () => {
    submitCard({ question: 'What is (a+b)*c?', answer: '[x]' });
    await sleep(30);
    const input = $('cards-search');
    input.value = '(a+b)*';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const rows = [...document.querySelectorAll('#cards-grid .card-list-item')];
    eq(rows.length, 1, 'rows found');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await test('Card form', 'the 100-card limit is enforced', async () => {
    let guard = 0;
    while (deckCards().length < 100 && guard++ < 200) submitCard({ question: 'fill ' + guard, answer: 'x' });
    eq(deckCards().length, 100, 'filled up to the limit');
    const r = submitCard({ question: 'one too many', answer: 'x' });
    assert(!r.saved, 'card #101 saved');
    eq($('limit-dialog').style.display, 'flex', 'limit dialog');
    $('limit-dialog').style.display = 'none';
    hideAddCardForm();
  });

  // ── deck form ────────────────────────────────────────────────────────────────
  await test('Deck form', 'empty and whitespace-only names are rejected', () => {
    for (const name of ['', '     ', '\t', '​​', '　']) {
      const r = submitDeck(name, 'some description');
      assert(!r.saved, `name ${JSON.stringify(name)} created a deck`);
    }
    hideDeckForm();
  });

  await test('Deck form', 'empty / whitespace / invisible description shows the "required" error', () => {
    for (const desc of ['', '      ', '​​']) {
      const r = submitDeck('Valid name', desc);
      assert(!r.saved && r.descError, `description ${JSON.stringify(desc)}: ${JSON.stringify(r)}`);
    }
    hideDeckForm();
  });

  await test('Deck form', 'over-long name / description are cut to 20 / 60', () => {
    const r = submitDeck('N'.repeat(80), 'D'.repeat(200));
    assert(r.saved, 'deck not created');
    const d = savedDecks().find(x => x.name.startsWith('NNN'));
    eq(d.name.length, 20, 'name length');
    eq(d.description.length, 60, 'description length');
  });

  await test('Deck form', 'digits-only name is valid', () => {
    assert(submitDeck('12345', '67890').saved, 'digits-only deck rejected');
    assert(savedDecks().some(d => d.name === '12345' && d.description === '67890'), 'not stored as text');
  });

  await test('Deck form', 'name with markup is shown as text', () => {
    submitDeck('<b>x</b>', 'desc');
    assert(!document.querySelector('#decks-list b'), 'HTML injected into deck list');
  });

  await test('Deck form', 'deck limit (10) is enforced', async () => {
    let guard = 0;
    while (savedDecks().length < 10 && guard++ < 20) { submitDeck('Deck ' + guard, 'd'); await sleep(5); }   // ids are Date.now()
    eq(savedDecks().length, 10, 'decks');
    const before = window.__saveCount;
    showCreateDeckForm();
    eq($('limit-dialog').style.display, 'flex', 'limit dialog');
    eq(window.__saveCount, before, 'extra deck saved');
    $('limit-dialog').style.display = 'none';
  });

  // ── "new deck" mode ──────────────────────────────────────────────────────────
  await test('New deck mode', 'opening "new deck" deselects the deck and hides the card manager', async () => {
    // free a slot first (limit is 10)
    const last = savedDecks().find(d => d.name === 'Deck 3') || savedDecks()[savedDecks().length - 1];
    window.__db[last.id] && (await deleteDeckViaUI(last.name));
    await selectDeckByName('French Basics');
    eq($('manage-cards-panel').style.display, '', 'panel visible while a deck is selected');
    showCreateDeckForm();
    eq($('create-deck-form').style.display, 'block', 'create form visible');
    eq($('manage-cards-panel').style.display, 'none', 'card manager hidden');
    eq(document.querySelectorAll('#decks-list .deck-card.selected').length, 0, 'a deck is still highlighted');
  });

  await test('New deck mode', 'picking a deck closes the form and shows its cards again', () => {
    document.querySelector('#decks-list .deck-card').click();
    eq($('create-deck-form').style.display, 'none', 'form should close');
    eq($('manage-cards-panel').style.display, '', 'card manager should be back');
    eq($('deck-controls').style.display, 'block', 'deck controls');
  });

  await test('New deck mode', 'an open add-card form does not come back when switching decks', () => {
    showAddCardForm();
    setInput('questionInput', 'leftover');
    showCreateDeckForm();
    hideDeckForm();
    document.querySelector('#decks-list .deck-card').click();
    eq($('add-card-form').style.display, 'none', 'add-card form still open');
    eq($('questionInput').value, '', 'stale text in the form');
    hideDeckForm();
  });

  // ── import ───────────────────────────────────────────────────────────────────
  // the card-limit test filled "French Basics": import tests get a fresh, empty deck
  await resetDecks();
  submitDeck('Import me', 'import tests');
  await selectDeckByName('Import me');
  const frenchDeck = () => savedDecks().find(d => d.name === 'Import me');

  await test('JSON import', 'text that is not JSON → format help with an error', async () => {
    const r = await importText('this is { not json');
    assert(r.hintDialog, 'help dialog expected');
    eq($('json-hint-error').style.display, 'block', 'error line');
    closeDialogs();
  });

  await test('JSON import', 'JSON that is not an array / empty array / no usable cards → format help', async () => {
    for (const text of ['{"question":"a","answer":"b"}', '[]', '"just text"', '42', 'null', '[{"foo":"bar"}]', '[{"question":"   ","answer":"x"}]']) {
      const r = await importText(text);
      assert(r.hintDialog, `${text} should show help`);
      closeDialogs();
    }
  });

  await test('JSON import', 'null / number / string / nested array items do not crash and are skipped', async () => {
    const r = await importText('[null, 5, "str", [], [1,2], true, {"question":"ok q","answer":"ok a"}]');
    assert(r.preview && r.rows === 1, JSON.stringify(r));
    closeDialogs();
  });

  await test('JSON import', 'numeric values become text; objects as values are ignored', async () => {
    const r = await importText('[{"question":123,"answer":0},{"question":{"a":1},"answer":"x"},{"question":"q","answer":["x"]}]');
    assert(r.preview && r.rows === 1, JSON.stringify(r));
    eq(document.querySelector('#import-preview-list .card-list-item').textContent, '123 — 0', 'row text');
    closeDialogs();
  });

  await test('JSON import', 'over-long values are cut, invisible-only cards skipped, optional fields cleaned', async () => {
    const text = JSON.stringify([
      { question: 'Q'.repeat(400), answer: 'A'.repeat(400), subtitle: 'S'.repeat(300), hint: 'H'.repeat(300) },
      { question: INVISIBLE, answer: 'x' },
      { question: 'with blanks', answer: 'fine', subtitle: '   ', hint: '' },
    ]);
    // remove old cards so we stay under the limit
    const deck = frenchDeck();
    const r = await importText(text);
    assert(r.preview, 'preview expected');
    eq(r.rows, 2, 'rows (invisible-only card must be skipped)');
    const before = window.__saveCount;
    confirmImport();
    await waitFor(() => window.__saveCount > before || $('limit-dialog').style.display === 'flex', 2000, 'import save');
    if ($('limit-dialog').style.display === 'flex') { $('limit-dialog').style.display = 'none'; throw new Error('limit dialog – deck was already full (test setup)'); }
    const cards = frenchDeck().cards;
    const big = cards.find(c => c.question.startsWith('QQQ'));
    eq(big.question.length, LIM.question, 'question cut');
    eq(big.answer.length, LIM.answer, 'answer cut');
    eq(big.subtitle.length, LIM.subtitle, 'subtitle cut');
    eq(big.hint.length, LIM.hint, 'hint cut');
    const plain = cards.find(c => c.question === 'with blanks');
    assert(!('subtitle' in plain) && !('hint' in plain), 'empty optional fields stored: ' + JSON.stringify(plain));
    eq(window.__saveErrors.length, 0, 'database errors: ' + window.__saveErrors.join('; '));
    void deck;
  });

  await test('JSON import', 'importing the same cards twice reports duplicates instead of adding them', async () => {
    const text = '[{"question":"dup q","answer":"dup a","hint":"h"}]';
    let r = await importText(text);
    confirmImport();
    await sleep(80);
    const count = frenchDeck().cards.length;
    r = await importText(text);
    assert(/\d/.test(r.notice) && r.notice !== '', 'duplicate notice missing');
    closeDialogs();
    eq(frenchDeck().cards.length, count, 'duplicate was added');
  });

  await test('JSON import', 'hostile keys (__proto__, constructor) are harmless', async () => {
    const r = await importText('[{"__proto__":{"polluted":1},"constructor":"x","question":"proto q","answer":"proto a"}]');
    assert(r.preview && r.rows === 1, JSON.stringify(r));
    closeDialogs();
    eq({}.polluted, undefined, 'Object prototype polluted');
  });

  await test('JSON import', 'importing past the 100-card limit is refused and nothing is saved', async () => {
    let guard = 0;
    while (frenchDeck().cards.length < 98 && guard++ < 200) { submitCard({ question: 'pad ' + guard, answer: 'x' }); }
    const many = JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ question: 'bulk ' + i, answer: 'x' })));
    const r = await importText(many);
    assert(r.preview, 'preview expected');
    const count = frenchDeck().cards.length;
    confirmImport();
    await sleep(60);
    eq($('limit-dialog').style.display, 'flex', 'limit dialog');
    eq(frenchDeck().cards.length, count, 'cards were added past the limit');
    $('limit-dialog').style.display = 'none';
    hideAddCardForm();
  });

  await test('JSON import', 'preview rows show subtitle and hint', async () => {
    const r = await importText('[{"question":"pq","answer":"pa","subtitle":"psub","hint":"phint"},{"question":"plain","answer":"x"}]');
    const rows = [...document.querySelectorAll('#import-preview-list .card-list-item')].map(x => x.textContent);
    assert(rows[0].includes('psub') && rows[0].includes('phint'), 'first row: ' + rows[0]);
    assert(!rows[1].includes('💡'), 'second row should have no hint: ' + rows[1]);
    closeDialogs();
    void r;
  });

  await test('JSON import', 'format help mentions subtitle / hint, and its example imports cleanly', async () => {
    localStorage.removeItem('json_hint_skip');
    triggerImportJSON();
    eq($('json-hint-dialog').style.display, 'flex', 'help dialog');
    assert($('json-hint-desc').textContent.includes('subtitle') && $('json-hint-desc').textContent.includes('hint'), 'description');
    const prompt = $('json-hint-prompt-text').textContent;
    assert(prompt.includes('"subtitle"') && prompt.includes('"hint"') && prompt.includes(String(LIM.subtitle)) && prompt.includes(String(LIM.question)), 'AI prompt must name both optional fields and the limits');
    const example = $('json-hint-example').textContent;
    const data = JSON.parse(example);
    assert(data.some(c => c.subtitle) && data.some(c => c.hint) && data.some(c => !c.hint && !c.subtitle), 'example should show cards with and without the optional fields');
    closeJsonHintDialog();
    const r = await importText(example);
    eq(r.rows, data.length, 'example rows');
    closeDialogs();
  });

  // ── export ───────────────────────────────────────────────────────────────────
  await test('JSON export', 'exports hint and subtitle only where they exist; no undefined / empty keys', async () => {
    let exported = null;
    const origCreate = URL.createObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = blob => { exported = blob; return 'blob:test'; };
    HTMLAnchorElement.prototype.click = function () {};
    try {
      triggerExportJSON();
      const rows = [...document.querySelectorAll('#export-preview-list .card-list-item')].map(r => r.textContent);
      assert(rows.some(r => r.includes('💡') && r.includes('said after')) || rows.some(r => r.includes('💡')), 'export preview should show hints');
      confirmExport();
    } finally {
      URL.createObjectURL = origCreate;
      HTMLAnchorElement.prototype.click = origClick;
    }
    assert(exported, 'nothing exported');
    const data = JSON.parse(await exported.text());
    assert(Array.isArray(data) && data.length > 0, 'empty export');
    for (const c of data) {
      for (const k of ['subtitle', 'hint']) assert(!(k in c) || (typeof c[k] === 'string' && c[k].length > 0), `bad ${k}: ${JSON.stringify(c)}`);
      assert(!('correct' in c) && !('id' in c), 'internal fields leaked');
    }
    assert(data.some(c => c.hint) && data.some(c => !c.hint), 'expected both kinds of cards');
  });

  // ── auth forms ───────────────────────────────────────────────────────────────
  await test('Auth forms', 'register: blank / no "@" / short or blank password never reach the server', async () => {
    const cases = [['', ''], ['     ', 'secret12'], ['no-at-sign', 'secret12'], ['a@b.co', '12345'], ['a@b.co', '        '], ['a@b.co', '     ']];
    for (const [email, pass] of cases) {
      $('authEmail').value = email;
      $('authPassword').value = pass;
      await handleRegister();
      assert($('auth-error').textContent !== '', `no error for ${JSON.stringify([email, pass])}`);
      $('auth-error').textContent = '';
    }
    eq(window.__authCalls.register, 0, 'register() was called');
  });

  await test('Auth forms', 'sign in: blank fields never reach the server', async () => {
    for (const [email, pass] of [['', ''], ['   ', '   '], ['x', '']]) {
      $('signinEmail').value = email;
      $('signinPassword').value = pass;
      await handleSignIn();
    }
    eq(window.__authCalls.login, 0, 'login() was called');
  });

  await test('Auth forms', 'a digits-only password of 6+ characters is accepted by the form (the server decides)', async () => {
    $('authEmail').value = 'a@b.co';
    $('authPassword').value = '123456';
    await handleRegister();
    eq(window.__authCalls.register, 1, 'register() should have been called once');
  });

  // ── study mode ───────────────────────────────────────────────────────────────
  async function makeDeck(name, cards) {
    submitDeck(name, 'study tests');
    await selectDeckByName(name);
    for (const c of cards) submitCard(c);
    hideAddCardForm();
  }

  async function startStudyOf(name) {
    document.querySelector('#study-content .exit-wrap button')?.click();
    switchTab('study');
    await sleep(50);
    const item = [...document.querySelectorAll('.deck-item')].find(i => i.querySelector('.deck-item-title').textContent === name);
    item.querySelector('.btn-primary').click();
    await waitFor(() => document.querySelector('#study-content .flashcard'), 2000, 'flashcard');
  }
  const studyCard = () => document.querySelector('#study-content .flashcard');
  const frontText = () => studyCard().querySelector('.flashcard-content:not(.flashcard-back) .card-text').textContent;
  const buttons = () => ({ wrong: document.querySelector('#study-content .btn-wrong'), know: document.querySelector('#study-content .btn-correct') });
  const key = k => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const stat = (deck, q) => savedDecks().find(d => d.name === deck).cards.find(c => c.question.startsWith(q));

  await resetDecks();
  await makeDeck('S-plain', [{ question: 'PLAIN', answer: 'plain answer' }]);
  await makeDeck('S-hint', [{ question: 'HINTED', answer: 'hinted answer', hint: 'the hint text', subtitle: 'sub line' }]);
  await makeDeck('S-long', [{ question: 'W'.repeat(LIM.question), answer: 'V'.repeat(LIM.answer), hint: 'U'.repeat(LIM.hint), subtitle: 'T'.repeat(LIM.subtitle) }]);
  await makeDeck('S-three', [1, 2, 3].map(n => ({ question: 'K' + n, answer: 'a' + n })));

  await test('Study', 'a card without a hint cannot be flipped (click or ArrowUp) and shows no hint label', async () => {
    await startStudyOf('S-plain');
    assert(!studyCard().querySelector('.flip-hint'), 'hint label on a card without hint');
    studyCard().click();
    key('ArrowUp');
    await sleep(100);
    assert(!studyCard().classList.contains('flipped'), 'card flipped');
    assert(studyCard().classList.contains('no-hint'), 'no-hint class missing');
    assert(!buttons().know.disabled && !buttons().wrong.disabled, 'buttons should stay enabled');
  });

  await test('Study', '"don\'t know" shows the answer, locks "know", then the card leaves and counts as wrong', async () => {
    await startStudyOf('S-plain');
    const t0 = stat('S-plain', 'PLAIN').total;
    buttons().wrong.click();
    await sleep(120);
    assert(studyCard().classList.contains('flipped') && studyCard().classList.contains('peeked'), 'answer not shown');
    eq(studyCard().querySelector('.flashcard-back .card-text').textContent, 'plain answer', 'answer text');
    assert(buttons().know.disabled, '"know" should be disabled while the answer is shown');
    assert(studyCard().querySelector('.peek-timer'), 'countdown strip missing');
    key('ArrowRight'); buttons().know.click();
    await sleep(50);
    eq(stat('S-plain', 'PLAIN').total, t0, 'counted too early / "know" got through');
    await waitFor(() => stat('S-plain', 'PLAIN').total > t0, 6000, 'auto-advance after the pause');
    eq(stat('S-plain', 'PLAIN').total, t0 + 1, 'total');
    eq(stat('S-plain', 'PLAIN').correct, 0, 'must not count as correct');
    assert(!studyCard().classList.contains('flipped'), 'the next card should start face-up');
  });

  await test('Study', '"don\'t know" pressed twice quickly keeps the answer; a later press skips the wait; counted once', async () => {
    await startStudyOf('S-plain');
    const t0 = stat('S-plain', 'PLAIN').total;
    buttons().wrong.click(); buttons().wrong.click(); key('ArrowLeft');
    await sleep(250);
    eq(stat('S-plain', 'PLAIN').total, t0, 'left during the flip');
    await sleep(600);
    key('ArrowLeft');                                    // answer was readable → skip the wait
    await sleep(80);
    eq(stat('S-plain', 'PLAIN').total, t0 + 1, 'wrong counted exactly once');
    await sleep(1800);
    eq(stat('S-plain', 'PLAIN').total, t0 + 1, 'the cancelled timer fired again');
  });

  await test('Study', 'subtitle is shown under the question; hint label only before use', async () => {
    await startStudyOf('S-hint');
    eq(studyCard().querySelector('.card-subtitle')?.textContent, 'sub line', 'subtitle');
    const label = studyCard().querySelector('.flip-hint')?.textContent;
    assert(label && label.startsWith('↑'), 'hint label missing on a card with a hint');
  });

  await test('Study', 'hint: flips to the hint, locks both buttons, flips back, then both work', async () => {
    await startStudyOf('S-hint');
    const label = studyCard().querySelector('.flip-hint').textContent;
    studyCard().click();
    await sleep(120);
    assert(studyCard().classList.contains('flipped') && studyCard().classList.contains('hinting'), 'not showing the hint');
    const back = studyCard().querySelector('.flashcard-back');
    eq(back.querySelector('.card-text').textContent, 'the hint text', 'back text');
    eq(back.querySelector('.card-label').textContent, label.replace('↑ ', ''), 'back label is the hint label');
    assert(buttons().know.disabled && buttons().wrong.disabled, 'buttons should be locked during the hint');

    const before = JSON.stringify(stat('S-hint', 'HINTED'));
    key('ArrowRight'); key('ArrowLeft'); buttons().know.click(); buttons().wrong.click();
    await sleep(80);
    eq(JSON.stringify(stat('S-hint', 'HINTED')), before, 'an answer was registered while the hint was showing');
    eq(frontText(), 'HINTED', 'card changed during the hint');

    await waitFor(() => !studyCard().classList.contains('flipped'), 5000, 'flip back after the hint');
    assert(!buttons().know.disabled && !buttons().wrong.disabled, 'buttons should unlock after the hint');
    assert(!studyCard().querySelector('.flip-hint'), 'hint label should be gone after use');
    studyCard().click(); key('ArrowUp');
    await sleep(100);
    assert(!studyCard().classList.contains('flipped'), 'a second hint was allowed');
    await sleep(800);
    eq(studyCard().querySelector('.flashcard-back .card-text').textContent, 'hinted answer', 'back face should hold the answer again');
  });

  await test('Study', 'after the hint "know" counts normally; after hint + "don\'t know" the answer is shown', async () => {
    buttons().wrong.click();                              // same card, hint already used → answer
    await sleep(150);
    eq(studyCard().querySelector('.flashcard-back .card-text').textContent, 'hinted answer', 'answer after hint');
    assert(studyCard().classList.contains('peeked'), 'peeked');
    await startStudyOf('S-hint');
    studyCard().click();
    await waitFor(() => !studyCard().classList.contains('flipped'), 6000, 'hint end');
    buttons().know.click();
    await sleep(80);
    eq(stat('S-hint', 'HINTED').correct, 1, 'correct counter');
  });

  await test('Study', 'the longest allowed text (widest letters, no spaces) fits inside the card: front, hint and answer', async () => {
    await startStudyOf('S-long');
    const box = studyCard().getBoundingClientRect();
    const inside = (el, what) => {
      const r = el.getBoundingClientRect();
      assert(r.right <= box.right + 1 && r.left >= box.left - 1, `${what} overflows the card (${Math.round(r.width)}px in ${Math.round(box.width)}px)`);
      assert(el.scrollWidth <= el.clientWidth + 1, `${what}: text spills out of its box (${el.scrollWidth}px in ${el.clientWidth}px)`);
      assert(r.bottom <= box.bottom - 8, `${what} runs past the bottom edge of the card`);
      assert(el.scrollHeight <= el.clientHeight + 1, `${what}: text does not fit and needs scrolling (${el.scrollHeight}px in ${el.clientHeight}px)`);
    };
    for (const el of studyCard().querySelectorAll('.flashcard-content:not(.flashcard-back) .card-text, .card-subtitle')) inside(el, el.className);
    assert(studyCard().scrollWidth <= studyCard().clientWidth + 1, 'card has horizontal overflow');
    studyCard().click();
    await sleep(750);
    inside(studyCard().querySelector('.flashcard-back .card-text'), 'hint text');
    await waitFor(() => !studyCard().classList.contains('flipped'), 6000, 'hint end');
    buttons().wrong.click();
    await sleep(750);
    inside(studyCard().querySelector('.flashcard-back .card-text'), 'answer text');
  });

  await test('Study', 'a second "know" press while the answer is being shown is ignored (one card marked)', async () => {
    await startStudyOf('S-three');
    const sum = () => savedDecks().find(d => d.name === 'S-three').cards.reduce((n, c) => n + c.correct, 0);
    buttons().know.click();
    await sleep(20);
    buttons().know.click();
    await sleep(80);
    eq(sum(), 1, 'cards marked');
  });

  document.querySelector('#study-content .exit-wrap button')?.click();
  const failed = results.filter(r => !r.ok).length;
  window.__done = true;
  const el = $('test-report');
  if (el) el.textContent += `\n\nDONE – ${failed ? failed + ' FAILED' : 'all passed'}`;
}

async function resetDecks() {
  for (const d of savedDecks().map(x => x.name)) await deleteDeckViaUI(d);
}

async function deleteDeckViaUI(name) {
  const deck = savedDecks().find(d => d.name === name);
  if (!deck) return;
  await selectDeckByName(name);
  deleteDeck();
  confirmYes();
  await sleep(60);
}

run().catch(e => {
  results.push({ group: 'runner', name: 'test runner crashed', ok: false, error: e.stack || e.message });
  window.__done = true;
  render();
});
