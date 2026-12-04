// Sign-in, registration, sign-out, the account tab and reacting to Firebase auth changes.
import { renderDecks } from './decks.js';
import { getSeeded, loadDecks, loginUser, loginWithGoogle, logoutUser, onAuthChange, registerUser, saveDeck, setSeeded } from './firebase.js';
import { t } from './i18n.js';
import { switchTab } from './nav.js';
import { state } from './state.js';

onAuthChange(user => {
    if (user) {
      state.currentUser = user;
      localStorage.setItem('hasLoggedIn', 'true');
      document.getElementById('auth-screen').style.display = 'none';
      document.getElementById('signin-screen').style.display = 'none';
      document.getElementById('app').style.display = 'block';
      loadDecks(state.currentUser.uid).then(async data => {
        state.decks = data;
        const seeded = await getSeeded(state.currentUser.uid);
        if (!seeded) await seedDefaultDecks();
        renderDecks();
        switchTab('decks');
      });
    } else {
      state.currentUser = null;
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
  state.decks.push(deck);
  await saveDeck(state.currentUser.uid, deck);
  await setSeeded(state.currentUser.uid);
}

/*** Authentication Functions */
/* ------------------------- */

/** Handle Login */

export async function handleLogin()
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

export async function handleRegister()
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

export async function handleSignIn() {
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

export function showRegisterScreen() {
  document.getElementById('signin-screen').style.display = 'none';
  document.getElementById('auth-screen').style.display = 'flex';
}

export function handleLogout()
{
  logoutUser();
}

export function renderAccount() {
  const container = document.getElementById('account-content');
  container.innerHTML = '';

  const panel = document.createElement('div');
  panel.className = 'panel';

  const title = document.createElement('h2');
  title.textContent = 'Account Info';

  const email = document.createElement('div');
  email.className = 'form-group';
  email.innerHTML = `<label>Email</label><p>${state.currentUser.email}</p>`;

  const provider = state.currentUser.providerData[0]?.providerId;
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

export function goToSignIn() {
  document.getElementById('app').style.display = 'none';
  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('signin-screen').style.display = 'flex';
}

export function goToLanding() {
  if (state.currentUser) return;

  document.getElementById('app').style.display = 'none';
  document.getElementById('signin-screen').style.display = 'none';
  document.getElementById('auth-screen').style.display = 'flex';
}

export async function handleGoogleLogin() {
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
