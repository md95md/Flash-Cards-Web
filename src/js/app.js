// Entry point. The feature code lives in the modules imported below; this file only wires them to the page.
//
//   state.js          shared constants + the mutable state object
//   i18n.js           t() translations
//   utils.js          helpers used everywhere (deck lookup, progress, dialogs, text cleaning)
//   showcase.js       <auth-showcase> brand panel
//   auth.js           sign in / register / sign out / account tab
//   nav.js            tabs, language, theme
//   decks.js          deck list, deck form, card-manager panel
//   cards.js          card list, card form, field limits
//   import-export.js  JSON import / export
//   study.js          study + repeat session logic
//   study-view.js     study screen rendering
//   stats.js          progress tab

import './showcase.js';
import { state } from './state.js';
import { cycleLang, switchTab, toggleTheme } from './nav.js';
import {
  goToLanding, goToSignIn, handleGoogleLogin, handleLogin, handleLogout, handleRegister, handleSignIn,
  renderAccount, showRegisterScreen,
} from './auth.js';
import {
  confirmNo, confirmYes, createDeck, deleteDeck, hideDeckForm, saveEditDeck, selectDeck,
  showCreateDeckForm, showEditDeckForm,
} from './decks.js';
import { addCard, hideAddCardForm, showAddCardForm } from './cards.js';
import {
  cancelExport, cancelImport, closeJsonHintDialog, confirmExport, confirmImport, importJSON,
  proceedImportJSON, proceedImportJSONSkip, triggerExportJSON, triggerImportJSON,
} from './import-export.js';
import { closeCongrats } from './study.js';

// the interface-colour picker was removed: drop any value it saved earlier
localStorage.removeItem('accent_color');

// Functions called from inline onclick="..." attributes in index.html (module scope is not global)
Object.assign(window, {
  cycleLang, switchTab, toggleTheme,
  goToLanding, goToSignIn, handleGoogleLogin, handleLogin, handleLogout, handleRegister, handleSignIn,
  renderAccount, showRegisterScreen,
  confirmNo, confirmYes, createDeck, deleteDeck, hideDeckForm, saveEditDeck, selectDeck,
  showCreateDeckForm, showEditDeckForm,
  addCard, hideAddCardForm, showAddCardForm,
  cancelExport, cancelImport, closeJsonHintDialog, confirmExport, confirmImport, importJSON,
  proceedImportJSON, proceedImportJSONSkip, triggerExportJSON, triggerImportJSON,
  closeCongrats,
});

// read-only view of the selected deck for the browser test suite
Object.defineProperty(window, 'selectedDeckId', { get: () => state.selectedDeckId });
