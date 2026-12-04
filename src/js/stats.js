// Progress tab: per-deck percentage and the session history table.
import { saveDeck } from './firebase.js';
import { t } from './i18n.js';
import { state } from './state.js';
import { deckProgress, formatDuration, pruneOldSessions } from './utils.js';

export function renderStats() {
  const container = document.getElementById('stats-content');
  container.innerHTML = '';

  state.decks.forEach(deck => pruneOldSessions(deck));

  const deckList = document.createElement('div');
  deckList.className = 'decks-grid';

  state.decks.forEach(deck => {
    const { learned, total, pct, complete } = deckProgress(deck);
    const isSelected = state.selectedStatDeckId === deck.id;

    const card = document.createElement('div');
    card.className = 'deck-card' + (isSelected ? ' selected' : '') + (complete ? ' mastered' : '');
    card.style.cursor = 'pointer';
    card.onclick = () => {
      state.selectedStatDeckId = isSelected ? null : deck.id;
      state.isEditingStats = false;
      renderStats();
    };

    const name = document.createElement('div');
    name.className = 'deck-name';
    name.textContent = deck.name;

    const percent = document.createElement('div');
    percent.className = 'stat-deck-percent' + (pct === 0 ? ' zero' : '');
    percent.textContent = pct + '%';

    const count = document.createElement('div');
    count.className = 'stat-deck-count' + (learned > 0 ? ' earned' : '');
    count.textContent = learned + '/' + total;

    card.append(name);
    if (deck.description) {
      const desc = document.createElement('div');
      desc.className = 'deck-description';
      desc.textContent = deck.description;
      card.append(desc);
    }
    card.append(percent, count);
    deckList.appendChild(card);
  });

  container.appendChild(deckList);

  if (!state.selectedStatDeckId) return;

  const deck = state.decks.find(d => d.id === state.selectedStatDeckId);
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
      editBtn.className = 'stat-table-edit-btn' + (state.isEditingStats ? ' active' : '');
      editBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
      editBtn.onclick = () => {
        state.isEditingStats = !state.isEditingStats;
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
        delBtn.style.visibility = state.isEditingStats ? 'visible' : 'hidden';
        delBtn.onclick = () => {
          deck.sessions.splice(originalIdx, 1);
          saveDeck(state.currentUser.uid, deck);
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
