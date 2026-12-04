// The brand panel shown next to the auth forms: a pitch plus an interactive preview of the study UI.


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
