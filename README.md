# Flash-Cards-Web

A web application for learning and revising new material with flashcards.
Pet project — maybe it will be upgraded to a desktop or mobile application.

**Live demo:** https://flash-cards-1ee15.web.app

<p align="center">
  <img src="docs/screenshots/login.png" alt="Login screen" width="720">
</p>

## Features

- **Decks and cards** — up to 10 decks per account, up to 100 cards per deck. A card has a question and an answer,
  plus an optional subtitle and an optional hint. Search, edit and delete cards right in the deck.
- **Study mode** — a card is shown face up; answer *Know* or *Don't know*. A missed card turns over to show the
  answer and comes back later in the same session. A card with a hint can be flipped to the hint and back.
- **Repeat mode** — runs through the cards you have already learned, to keep them fresh.
- **Progress** — per-deck learned percentage, a history of sessions (correct / wrong / repeated / time) and a
  congratulation when a deck is finished.
- **JSON import / export** — move cards between decks and accounts; broken or hostile files are rejected.
- **Three languages** (English, Russian, Spanish) and a **light / dark theme**.
- **Keyboard control** while studying: `←` don't know, `→` know, `↑` hint, `↓` leave the session.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%"><b>Decks and cards</b><br><img src="docs/screenshots/decks.png" alt="Decks tab"></td>
    <td align="center" width="50%"><b>Study</b><br><img src="docs/screenshots/study.png" alt="Study mode, card front"></td>
  </tr>
  <tr>
    <td align="center"><b>Hint side of a card</b><br><img src="docs/screenshots/hint.png" alt="Card flipped to its hint"></td>
    <td align="center"><b>Progress and sessions history</b><br><img src="docs/screenshots/progress.png" alt="Progress tab"></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><b>Deck completed (dark theme)</b><br><img src="docs/screenshots/congrats-dark.png" alt="Deck completed dialog in the dark theme" width="50%"></td>
  </tr>
</table>

## Tech stack

Plain HTML, CSS and JavaScript (ES modules, no build step), Firebase Authentication (email / password and Google)
and Firebase Realtime Database for per-user data, hosted on Firebase Hosting.

## Project structure

```
src/
  index.html, 404.html
  css/   theme-light / theme-dark tokens, then one file per area
         (base, layout, components, decks, study, flashcard, stats, dialogs, auth, …)
  js/
    app.js           entry point: wires modules and exposes handlers to the HTML
    state.js         constants and the shared state object
    auth.js          sign in / sign up / account
    decks.js         deck list and deck form
    cards.js         card list, search and card form
    import-export.js JSON import and export
    study.js         study / repeat session logic
    study-view.js    study screen rendering and animations
    stats.js         progress tab
    i18n.js, lang.js translations
    nav.js, utils.js tabs, theme, shared helpers
tests/               browser test suite (see tests/README.md)
docs/screenshots/    images used in this README
```

## Running locally

1. Create a Firebase project and put its web config into `src/js/firebase.js` (the file is git-ignored; it must
   export the helpers the modules import — see `tests/stub-firebase.js` for the expected API).
2. Serve `src/` with any static server, e.g. `python -m http.server 8080 --directory src`.
3. Tests need no Firebase account: open `tests/harness.html` as described in [tests/README.md](tests/README.md).

Deploy: `firebase deploy --only hosting`.
