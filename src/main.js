import './style.css';
import { initPage1 } from './pages/page1_single.js';
import { initPage2 } from './pages/page2_swarm.js';
import { initPage3 } from './pages/page3_race.js';
import { initPage4 } from './pages/page4_howitworks.js';
import { isSoundEnabled, playMilestoneChime, toggleSound } from './engine/sound.js';

const PAGES = ['page-1', 'page-2', 'page-3', 'page-4'];

const DISCOVERIES = [
  { id: 'dodge', title: 'Obstacle Dodger', desc: 'Drop a traffic cone in front of the Hero blind car (Part 01)' },
  { id: 'blindfold', title: 'Blindfold / Policy Explorer', desc: 'Drive 15% blindfolded or bend the Corner Policy Field (Part 01)' },
  { id: 'evolution', title: 'Swarm Evolutionist', desc: 'Conquer Sector 2+ or run the Mutation Wind fan (Part 02)' },
  { id: 'overfit', title: 'Overfit Detective', desc: 'Run the Turn 1 Prediction Poll or inject a mid-race fault (Part 03)' },
  { id: 'architect', title: 'Track & Gene Architect', desc: 'Draw a custom track (Part 03) or breed & flip a gene (Part 04)' },
];

document.addEventListener('DOMContentLoaded', () => {
  let activePage = 'page-1';
  const unlocked = new Set();

  const pageEls = new Map(PAGES.map((id) => [id, document.getElementById(id)]));
  const navBtns = document.querySelectorAll('[data-nav-page]');
  const garageStatusEl = document.getElementById('nav-garage-status');
  const soundBtn = document.getElementById('nav-sound-btn');
  const passportBtn = document.getElementById('nav-passport-btn');
  const passportPop = document.getElementById('nav-passport-popover');
  const passportList = document.getElementById('nav-passport-list');
  const progressBar = document.getElementById('top-progress-bar');

  function renderPassport() {
    if (passportBtn) {
      passportBtn.textContent = `Discoveries ${unlocked.size}/${DISCOVERIES.length}`;
      passportBtn.classList.toggle('bg-emerald-100', unlocked.size === DISCOVERIES.length);
      passportBtn.classList.toggle('text-emerald-900', unlocked.size === DISCOVERIES.length);
      passportBtn.classList.toggle('border-emerald-300', unlocked.size === DISCOVERIES.length);
    }
    if (!passportList) return;
    passportList.innerHTML = '';
    DISCOVERIES.forEach((d) => {
      const done = unlocked.has(d.id);
      const li = document.createElement('li');
      li.className = 'flex items-start gap-2.5 text-xs py-1.5 border-b border-zinc-100 last:border-0';
      li.innerHTML = `
        <span class="mt-0.5 w-4 h-4 rounded-full flex items-center justify-center font-mono text-[10px] shrink-0 ${
          done ? 'bg-emerald-600 text-white' : 'bg-zinc-200 text-zinc-500'
        }">${done ? '✓' : '·'}</span>
        <div>
          <div class="font-semibold ${done ? 'text-zinc-900' : 'text-zinc-600'}">${d.title}</div>
          <div class="text-[11px] text-zinc-500">${d.desc}</div>
        </div>
      `;
      passportList.appendChild(li);
    });
  }

  function unlockDiscovery(id) {
    if (unlocked.has(id)) return;
    unlocked.add(id);
    playMilestoneChime(unlocked.size);
    renderPassport();
  }

  passportBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    passportPop?.classList.toggle('hidden');
  });
  document.addEventListener('click', (e) => {
    if (passportPop && !passportPop.contains(e.target) && e.target !== passportBtn) {
      passportPop.classList.add('hidden');
    }
  });

  soundBtn?.addEventListener('click', () => {
    const on = toggleSound();
    soundBtn.textContent = on ? 'Sound: On' : 'Sound: Off';
    soundBtn.classList.toggle('bg-zinc-900', on);
    soundBtn.classList.toggle('text-white', on);
    soundBtn.classList.toggle('bg-white', !on);
    soundBtn.classList.toggle('text-zinc-700', !on);
  });

  const page3Api = initPage3({
    isPageActive: () => activePage === 'page-3',
    onDiscovery: unlockDiscovery,
  });

  function showPage(pageId, scrollTop = true) {
    if (!PAGES.includes(pageId)) pageId = 'page-1';
    activePage = pageId;

    PAGES.forEach((id) => {
      const el = pageEls.get(id);
      if (!el) return;
      el.classList.toggle('is-active', id === pageId);
    });

    navBtns.forEach((btn) => {
      const isCurrent = btn.dataset.navPage === pageId;
      btn.classList.toggle('bg-zinc-900', isCurrent);
      btn.classList.toggle('text-white', isCurrent);
      btn.classList.toggle('text-zinc-600', !isCurrent);
      btn.classList.toggle('hover:text-zinc-950', !isCurrent);
      btn.classList.toggle('hover:bg-zinc-200/70', !isCurrent);
    });

    const pageIdx = PAGES.indexOf(pageId);
    if (progressBar) {
      progressBar.style.width = `${((pageIdx + 1) / PAGES.length) * 100}%`;
    }

    if (pageId === 'page-3') {
      page3Api?.onPageEnter();
    }

    if (window.location.hash !== `#${pageId}`) {
      history.replaceState(null, '', `#${pageId}`);
    }
    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  navBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      showPage(btn.dataset.navPage, true);
    });
  });

  document.querySelectorAll('[data-goto-page]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      showPage(btn.dataset.gotoPage, true);
    });
  });

  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.replace('#', '');
    if (PAGES.includes(hash)) showPage(hash, true);
  });

  function handleSaveBrain(entry) {
    page3Api?.registerUserBrain(entry);
    if (garageStatusEl) {
      garageStatusEl.textContent = `Garage: ${entry.label} (${entry.bestPct}%)`;
      garageStatusEl.classList.remove('hidden');
      garageStatusEl.classList.add('lg:inline-flex');
    }
  }

  initPage1({
    isPageActive: () => activePage === 'page-1',
    onSaveBrain: handleSaveBrain,
    onDiscovery: unlockDiscovery,
  });

  initPage2({
    isPageActive: () => activePage === 'page-2',
    onSaveBrain: handleSaveBrain,
    onDiscovery: unlockDiscovery,
  });

  initPage4({
    isPageActive: () => activePage === 'page-4',
    onDiscovery: unlockDiscovery,
  });

  renderPassport();
  if (soundBtn) soundBtn.textContent = isSoundEnabled() ? 'Sound: On' : 'Sound: Off';

  const initialHash = window.location.hash.replace('#', '');
  showPage(PAGES.includes(initialHash) ? initialHash : 'page-1', false);
});
