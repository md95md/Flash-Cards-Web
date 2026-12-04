// Stand-in for src/js/firebase.js so the app can run in the test page without a network or an account.
// saveDeck mimics the Realtime Database rule that matters here: `undefined` values are rejected.

window.__db = {};          // deckId -> last saved copy of the deck
window.__saveCount = 0;
window.__saveErrors = [];
window.__authCalls = { register: 0, login: 0 };

function assertStorable(value, path = 'deck') {
  if (value === undefined) throw new Error(`undefined value at ${path}`);
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (/[.$#\[\]\/]/.test(k)) throw new Error(`illegal key "${k}" at ${path}`);
      assertStorable(v, `${path}.${k}`);
    }
  }
}

export async function loadDecks() { return []; }

export async function saveDeck(userId, deck) {
  try {
    assertStorable(deck);
  } catch (e) {
    window.__saveErrors.push(e.message);
    throw e;
  }
  window.__saveCount++;
  window.__db[deck.id] = JSON.parse(JSON.stringify(deck));
}

export async function deleteDeckFromDB(userId, deckId) { delete window.__db[deckId]; }
export async function getSeeded() { return false; }
export async function setSeeded() {}

export const auth = {};
export async function registerUser() { window.__authCalls.register++; throw Object.assign(new Error('stub'), { code: 'auth/stub' }); }
export async function loginUser() { window.__authCalls.login++; throw Object.assign(new Error('stub'), { code: 'auth/stub' }); }
export async function logoutUser() {}
export function onAuthChange(callback) { setTimeout(() => callback({ uid: 'test-user', email: 'test@example.com' }), 0); }
export async function loginWithGoogle() {}
