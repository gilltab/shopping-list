import { CONFIG } from './config.js';
import {
  evaluateTaskLifecycle,
  formatFriendlyDate,
  getReferenceDay,
  LIFECYCLE_LEGEND_ORDER,
  STAGES,
  summarizeOrchard,
  toGoogleTasksDue,
  toLocalDateInputValue,
} from './lifecycle.js';
import { renderTreeSVG } from './treeRenderer.js';
import { GoogleTasksClient } from './googleTasks.js';
import { DemoOrchardStore } from './demoData.js';
import { OrchardFarm3D } from './farm3d.js';

const googleClient = new GoogleTasksClient();
const demoStore = new DemoOrchardStore();

const state = {
  mode: googleClient.isConnectedPreference() ? 'google' : 'demo', // 'demo' | 'google'
  needsSessionRefresh: false,
  viewMode: '3d', // '3d' | '2d'
  lists: [],
  tasks: [],
  selectedListId: localStorage.getItem(CONFIG.STORAGE_KEYS.SELECTED_LIST) || 'all',
  healthFilter: 'all', // 'all' | 'ripe' | 'growing' | 'rotting' | 'dead' | 'harvested'
  showHarvested: localStorage.getItem(CONFIG.STORAGE_KEYS.SHOW_HARVESTED) !== 'false',
  sortBy: localStorage.getItem(CONFIG.STORAGE_KEYS.SORT_BY) || 'urgency',
  searchQuery: '',
  dayOffset: 0,
  loading: false,
  editingTask: null,
  recentlyHarvestedId: null,
  selected3DTaskId: null,
  skyMode: 'day', // 'day' | 'sunset' | 'night' | 'live'
  pseudoFullscreen: false,
};

// DOM references
const el = {
  headerSubtitle: document.getElementById('headerSubtitle'),
  btnView3D: document.getElementById('btnView3D'),
  btnView2D: document.getElementById('btnView2D'),
  btnFieldGuide: document.getElementById('btnFieldGuide'),
  btnConnection: document.getElementById('btnConnection'),
  connectionDot: document.getElementById('connectionDot'),
  connectionLabel: document.getElementById('connectionLabel'),
  btnPlantTask: document.getElementById('btnPlantTask'),
  modeBanner: document.getElementById('modeBanner'),
  healthStrip: document.getElementById('healthStrip'),
  listTabs: document.getElementById('listTabs'),
  searchInput: document.getElementById('searchInput'),
  sortSelect: document.getElementById('sortSelect'),
  toggleHarvested: document.getElementById('toggleHarvested'),
  btnSync: document.getElementById('btnSync'),
  timeBar: document.querySelector('.time-bar'),
  timePreviewLabel: document.getElementById('timePreviewLabel'),
  timeOffsetSlider: document.getElementById('timeOffsetSlider'),
  btnResetTime: document.getElementById('btnResetTime'),
  farm3dSection: document.getElementById('farm3dSection'),
  farm3dStage: document.getElementById('farm3dStage'),
  farm3dCanvasHost: document.getElementById('farm3dCanvasHost'),
  farm3dLabelsLayer: document.getElementById('farm3dLabelsLayer'),
  farm3dTooltip: document.getElementById('farm3dTooltip'),
  farm3dInspector: document.getElementById('farm3dInspector'),
  farm3dFallback: document.getElementById('farm3dFallback'),
  farmClockTime: document.getElementById('farmClockTime'),
  farmClockDate: document.getElementById('farmClockDate'),
  btnSkyMode: document.getElementById('btnSkyMode'),
  farmBunnyCount: document.getElementById('farmBunnyCount'),
  farmBunnyPill: document.getElementById('farmBunnyPill'),
  btnCamZoomIn: document.getElementById('btnCamZoomIn'),
  btnCamZoomOut: document.getElementById('btnCamZoomOut'),
  btnCamOrbit: document.getElementById('btnCamOrbit'),
  btnCamLabels: document.getElementById('btnCamLabels'),
  btnCamReset: document.getElementById('btnCamReset'),
  btnCamFullscreen: document.getElementById('btnCamFullscreen'),
  orchardGrid: document.getElementById('orchardGrid'),

  // Task modal
  taskModalBackdrop: document.getElementById('taskModalBackdrop'),
  taskModalTitle: document.getElementById('taskModalTitle'),
  taskForm: document.getElementById('taskForm'),
  taskIdInput: document.getElementById('taskIdInput'),
  taskTitleInput: document.getElementById('taskTitleInput'),
  taskListSelect: document.getElementById('taskListSelect'),
  taskDueInput: document.getElementById('taskDueInput'),
  taskDueTimeInput: document.getElementById('taskDueTimeInput'),
  taskNotesInput: document.getElementById('taskNotesInput'),
  modalTreePreview: document.getElementById('modalTreePreview'),
  modalStageBadge: document.getElementById('modalStageBadge'),
  modalStageDesc: document.getElementById('modalStageDesc'),
  modalLifecycleMeter: document.getElementById('modalLifecycleMeter'),
  modalMeterDot: document.getElementById('modalMeterDot'),
  btnDeleteTask: document.getElementById('btnDeleteTask'),
  btnToggleHarvestModal: document.getElementById('btnToggleHarvestModal'),
  btnSaveTask: document.getElementById('btnSaveTask'),

  // Connect modal
  connectModalBackdrop: document.getElementById('connectModalBackdrop'),
  connectStatusCard: document.getElementById('connectStatusCard'),
  clientIdInput: document.getElementById('clientIdInput'),
  btnGoogleSignIn: document.getElementById('btnGoogleSignIn'),
  btnGoogleSignOut: document.getElementById('btnGoogleSignOut'),
  btnResetDemo: document.getElementById('btnResetDemo'),
  connectError: document.getElementById('connectError'),
  setupGuideDetails: document.getElementById('setupGuideDetails'),
  currentOriginCode: document.getElementById('currentOriginCode'),
  btnCopyOrigin: document.getElementById('btnCopyOrigin'),

  // Field guide modal
  guideModalBackdrop: document.getElementById('guideModalBackdrop'),
  guideGrid: document.getElementById('guideGrid'),

  // Toasts
  toastContainer: document.getElementById('toastContainer'),
};

const farm3d = new OrchardFarm3D({
  canvasHost: el.farm3dCanvasHost,
  labelsLayer: el.farm3dLabelsLayer,
  tooltipEl: el.farm3dTooltip,
  fallbackEl: el.farm3dFallback,
  onSelectTask: (selection) => {
    state.selected3DTaskId = selection?.task?.id || null;
    render3DInspector(selection);
  },
});

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'error' : ''}`;
  toast.textContent = message;
  el.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 3400);
}

/* ==========================================================================
   Data Loading & Persistent Sync
   ========================================================================== */
async function ensureLiveGoogleSession({ interactive = true } = {}) {
  if (googleClient.isSignedIn()) {
    state.needsSessionRefresh = false;
    return true;
  }
  try {
    await googleClient.refreshTokenSilently();
    state.needsSessionRefresh = false;
    return true;
  } catch (err) {
    if (interactive) {
      // Fallback to account chooser only if silent renewal failed during an explicit user action
      await googleClient.signIn({ prompt: 'select_account' });
      state.needsSessionRefresh = false;
      return true;
    }
    state.needsSessionRefresh = true;
    return false;
  }
}

async function loadOrchard({ silent = false, interactiveAuth = false } = {}) {
  state.loading = !silent;
  if (el.btnSync) el.btnSync.classList.add('spinning');

  // If connected to Google, immediately display cached real orchard so reopening never flickers or falls back to Demo
  if (state.mode === 'google') {
    const cached = googleClient.getCachedData();
    if (cached && state.tasks.length === 0) {
      state.lists = cached.lists;
      state.tasks = cached.tasks;
      state.loading = false;
      renderAll();
    }
  } else if (!silent) {
    renderOrchardGrid();
  }

  try {
    if (state.mode === 'google') {
      const hasToken = await ensureLiveGoogleSession({ interactive: interactiveAuth });
      if (!hasToken) {
        // Stay in connected Google mode showing saved orchard until user clicks Sync
        return;
      }
      const { lists, tasks } = await googleClient.fetchAllListsAndTasks();
      state.lists = lists;
      state.tasks = tasks;
      state.needsSessionRefresh = false;
      googleClient.saveCachedData({ lists, tasks });
    } else {
      const { lists, tasks } = demoStore.getAll();
      state.lists = lists;
      state.tasks = tasks;
    }

    // Ensure selected list still exists
    if (
      state.selectedListId !== 'all' &&
      !state.lists.some((l) => l.id === state.selectedListId)
    ) {
      state.selectedListId = 'all';
    }
  } catch (err) {
    if (err.code === 'AUTH_EXPIRED') {
      // Stay in Google mode — never drop user back into Demo Orchard unexpectedly!
      state.needsSessionRefresh = true;
      showToast('Google token expired — click Resume Sync to refresh.', 'error');
    } else {
      showToast(err.message || 'Could not load tasks.', 'error');
    }
  } finally {
    state.loading = false;
    if (el.btnSync) el.btnSync.classList.remove('spinning');
    renderAll();
  }
}

/* ==========================================================================
   Rendering
   ========================================================================== */
function renderAll() {
  renderViewModeUI();
  renderConnectionUI();
  renderHealthStrip();
  renderListTabs();
  renderTimeBar();
  renderOrchard();
}

function renderViewModeUI() {
  const is3D = state.viewMode === '3d';
  el.farm3dSection.hidden = !is3D;
  el.orchardGrid.hidden = is3D;
  el.btnView3D.classList.toggle('active', is3D);
  el.btnView3D.setAttribute('aria-pressed', String(is3D));
  el.btnView2D.classList.toggle('active', !is3D);
  el.btnView2D.setAttribute('aria-pressed', String(!is3D));
  if (farm3d.ready) {
    farm3d.setActive(is3D);
  }
}

function render3DInspector(selection) {
  if (!selection) {
    el.farm3dInspector.hidden = true;
    el.farm3dInspector.innerHTML = '';
    return;
  }
  const { task, life } = selection;
  const isHarvested = life.stage.id === 'harvested';
  el.farm3dInspector.hidden = false;
  el.farm3dInspector.innerHTML = `
    <div class="inspector-top">
      <div class="inspector-badges">
        <span class="tree-list-tag">${escapeHtml(task.listTitle || 'Tasks')}</span>
        <span class="stage-pill tone-${life.stage.badgeTone}">${escapeHtml(life.stage.name)}</span>
      </div>
      <button type="button" class="btn-close" id="btnCloseInspector" aria-label="Close tree details">×</button>
    </div>
    <h3 class="inspector-title">${escapeHtml(task.title)}</h3>
    <p class="inspector-meta">${escapeHtml(life.countdownText)} · ${escapeHtml(life.dueLabel)}</p>
    ${task.notes ? `<p class="inspector-notes">${escapeHtml(task.notes)}</p>` : ''}
    <div class="inspector-actions">
      <button type="button" class="btn btn-small ${isHarvested ? 'btn-subtle' : 'btn-primary'}" id="btnInspectHarvest">
        ${isHarvested ? 'Replant ↺' : 'Harvest ✓'}
      </button>
      <button type="button" class="btn btn-small btn-ghost" id="btnInspectZoom">
        Zoom In
      </button>
      <button type="button" class="btn btn-small btn-ghost" id="btnInspectEdit">
        Edit / Tend
      </button>
    </div>
  `;

  document.getElementById('btnCloseInspector')?.addEventListener('click', () => {
    farm3d.selectTask(null);
  });
  document.getElementById('btnInspectHarvest')?.addEventListener('click', async () => {
    const freshTask = state.tasks.find((t) => t.id === task.id);
    if (freshTask) await toggleHarvestTask(freshTask);
  });
  document.getElementById('btnInspectZoom')?.addEventListener('click', () => {
    farm3d.flyToTask(task.id);
  });
  document.getElementById('btnInspectEdit')?.addEventListener('click', () => {
    const freshTask = state.tasks.find((t) => t.id === task.id);
    if (freshTask) openTaskModal(freshTask);
  });
}

function renderOrchard() {
  const items = getFilteredAndSortedTasks();
  const scoped = getScopedTasksByList();
  const harvestedCount = scoped.filter((t) => t.status === 'completed').length;

  if (el.farmBunnyCount && el.farmBunnyPill) {
    el.farmBunnyCount.textContent = String(harvestedCount);
    el.farmBunnyPill.innerHTML = `🐇 <span id="farmBunnyCount">${harvestedCount}</span> ${
      harvestedCount === 1 ? 'bunny' : 'bunnies'
    }`;
    el.farmBunnyCount = document.getElementById('farmBunnyCount');
  }

  if (farm3d.ready) {
    farm3d.syncTasks(items);
    farm3d.syncBunnies(harvestedCount);
    if (state.selected3DTaskId) {
      const match = items.find((i) => i.task.id === state.selected3DTaskId);
      render3DInspector(match || null);
    }
  }
  renderOrchardGrid(items);
}

/* ==========================================================================
   Live Clock, Sky Lighting & Fullscreen Mode
   ========================================================================== */
const SKY_MODES = [
  { id: 'day', label: '☀️ Day' },
  { id: 'sunset', label: '🌇 Sunset' },
  { id: 'night', label: '🌙 Moonlit' },
  { id: 'live', label: '🕒 Live Sky' },
];

function updateClockDisplay() {
  const now = new Date();
  if (el.farmClockTime) {
    el.farmClockTime.textContent = now.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  if (el.farmClockDate) {
    el.farmClockDate.textContent = now.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }
}

function isFullscreenActive() {
  return Boolean(
    document.fullscreenElement === el.farm3dStage ||
      document.webkitFullscreenElement === el.farm3dStage ||
      state.pseudoFullscreen
  );
}

function syncFullscreenButton() {
  const active = isFullscreenActive();
  if (el.btnCamFullscreen) {
    el.btnCamFullscreen.textContent = active ? '✕ Exit Full Screen' : '⛶ Full Screen';
    el.btnCamFullscreen.classList.toggle('active', active);
    el.btnCamFullscreen.setAttribute('aria-pressed', String(active));
  }
  el.farm3dStage.classList.toggle('is-pseudo-fullscreen', state.pseudoFullscreen);
  document.body.style.overflow = state.pseudoFullscreen ? 'hidden' : '';
  setTimeout(() => farm3d.resize(), 40);
  setTimeout(() => farm3d.resize(), 200);
}

async function toggleFullscreen() {
  if (isFullscreenActive()) {
    state.pseudoFullscreen = false;
    syncFullscreenButton();
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
    return;
  }

  // Immediately expand full-viewport so UI is responsive even when native Fullscreen stalls
  state.pseudoFullscreen = true;
  syncFullscreenButton();

  // Also request native Fullscreen API when supported (clears pseudo flag once native takes over)
  try {
    if (document.fullscreenEnabled !== false && el.farm3dStage.requestFullscreen) {
      await Promise.race([
        el.farm3dStage.requestFullscreen(),
        new Promise((r) => setTimeout(r, 180)),
      ]);
      if (document.fullscreenElement === el.farm3dStage) {
        state.pseudoFullscreen = false;
        syncFullscreenButton();
      }
    } else if (el.farm3dStage.webkitRequestFullscreen) {
      el.farm3dStage.webkitRequestFullscreen();
    }
  } catch {
    // Keep pseudoFullscreen active cleanly
  }
}

function renderConnectionUI() {
  const isGoogle = state.mode === 'google';
  const isLive = isGoogle && googleClient.isSignedIn() && !state.needsSessionRefresh;
  const domainTag = `@${CONFIG.ALLOWED_DOMAIN}`;
  const signedEmail = googleClient.userEmail || domainTag;
  const isMismatch =
    isGoogle &&
    googleClient.userEmail &&
    !googleClient.userEmail.toLowerCase().endsWith(domainTag.toLowerCase());

  el.btnSync.hidden = !isGoogle;
  el.connectionDot.className = 'status-dot';

  if (isGoogle) {
    el.connectionDot.classList.add(isMismatch || !isLive ? 'warn' : 'connected');
    el.connectionLabel.textContent = isLive
      ? `Google Tasks · ${signedEmail}`
      : `Google Tasks (Paused) · ${signedEmail}`;
  } else {
    el.connectionLabel.textContent = 'Demo Orchard · Connect Google';
  }

  // Banner
  if (isMismatch) {
    el.modeBanner.hidden = false;
    el.modeBanner.className = 'notice-banner warning';
    el.modeBanner.innerHTML = `
      <span>
        Signed in as <strong>${escapeHtml(googleClient.userEmail)}</strong>. Please switch to an
        authorized <strong>${escapeHtml(domainTag)}</strong> account.
      </span>
      <button type="button" class="btn btn-small btn-ghost" id="btnBannerSwitchAccount">
        Switch Account
      </button>
    `;
    document
      .getElementById('btnBannerSwitchAccount')
      ?.addEventListener('click', () => openConnectModal());
  } else if (isGoogle && state.needsSessionRefresh) {
    el.modeBanner.hidden = false;
    el.modeBanner.className = 'notice-banner';
    el.modeBanner.innerHTML = `
      <span>
        <strong>Connected as ${escapeHtml(signedEmail)}</strong> — showing your saved orchard.
        Click once to refresh your Google Tasks sync token.
      </span>
      <button type="button" class="btn btn-small btn-primary" id="btnBannerResumeSync">
        Resume Live Sync
      </button>
    `;
    document.getElementById('btnBannerResumeSync')?.addEventListener('click', () => {
      loadOrchard({ silent: true, interactiveAuth: true });
    });
  } else if (!isGoogle) {
    const hasClientId = Boolean(googleClient.getClientId());
    el.modeBanner.hidden = false;
    el.modeBanner.className = 'notice-banner';
    el.modeBanner.innerHTML = `
      <span>
        <strong>Demo Orchard Preview:</strong> Explore how apple trees ripen, rot, and wither —
        try the Time Preview slider or harvest a tree! Connect Google Tasks with any
        <strong>${escapeHtml(domainTag)}</strong> account.
      </span>
      <button type="button" class="btn btn-small btn-primary" id="btnBannerConnect">
        ${hasClientId ? `Sign in (${escapeHtml(domainTag)})` : 'Connect Google Tasks'}
      </button>
    `;
    document.getElementById('btnBannerConnect')?.addEventListener('click', () => {
      if (googleClient.getClientId()) {
        handleDirectGoogleSignIn();
      } else {
        openConnectModal();
      }
    });
  } else {
    el.modeBanner.hidden = true;
  }
}

function getScopedTasksByList() {
  if (state.selectedListId === 'all') return state.tasks;
  return state.tasks.filter((t) => t.listId === state.selectedListId);
}

function renderHealthStrip() {
  const scoped = getScopedTasksByList();
  const summary = summarizeOrchard(scoped, state.dayOffset);

  const items = [
    { key: 'all', icon: '🌳', count: summary.active, label: 'Active Trees' },
    { key: 'ripe', icon: '🍎', count: summary.ripe, label: 'Ripe Now' },
    { key: 'growing', icon: '🍏', count: summary.growing + summary.perennial, label: 'Growing' },
    { key: 'rotting', icon: '🍂', count: summary.rotting, label: 'Rotting' },
    { key: 'dead', icon: '🪵', count: summary.dead, label: 'Withered' },
    { key: 'harvested', icon: '🧺', count: summary.harvested, label: 'Harvested' },
  ];

  el.healthStrip.innerHTML = items
    .map(
      (item) => `
      <button type="button" class="health-stat ${state.healthFilter === item.key ? 'active' : ''}" data-health="${item.key}">
        <span class="health-stat-icon" aria-hidden="true">${item.icon}</span>
        <span>
          <span class="health-stat-num">${item.count}</span>
          <span class="health-stat-label">${item.label}</span>
        </span>
      </button>
    `
    )
    .join('');

  el.healthStrip.querySelectorAll('.health-stat').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.health;
      state.healthFilter = state.healthFilter === next && next !== 'all' ? 'all' : next;
      if (state.healthFilter === 'harvested') {
        state.showHarvested = true;
        el.toggleHarvested.checked = true;
      }
      renderHealthStrip();
      renderOrchard();
    });
  });
}

function renderListTabs() {
  const activeCountAll = state.tasks.filter((t) => t.status !== 'completed').length;
  const tabs = [
    { id: 'all', title: 'All Lists', count: activeCountAll },
    ...state.lists.map((l) => ({
      id: l.id,
      title: l.title,
      count: state.tasks.filter((t) => t.listId === l.id && t.status !== 'completed').length,
    })),
  ];

  el.listTabs.innerHTML = tabs
    .map(
      (tab) => `
      <button
        type="button"
        role="tab"
        aria-selected="${state.selectedListId === tab.id}"
        class="list-tab ${state.selectedListId === tab.id ? 'active' : ''}"
        data-list-id="${escapeHtml(tab.id)}"
      >
        <span>${escapeHtml(tab.title)}</span>
        <span class="list-tab-count">${tab.count}</span>
      </button>
    `
    )
    .join('');

  el.listTabs.querySelectorAll('.list-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedListId = btn.dataset.listId;
      localStorage.setItem(CONFIG.STORAGE_KEYS.SELECTED_LIST, state.selectedListId);
      renderHealthStrip();
      renderListTabs();
      renderOrchard();
    });
  });
}

function renderTimeBar() {
  const refDay = getReferenceDay(state.dayOffset);
  if (state.dayOffset === 0) {
    el.timePreviewLabel.textContent = `Today (${formatFriendlyDate(refDay)})`;
    el.timeBar.classList.remove('preview-active');
    el.btnResetTime.hidden = true;
  } else {
    const sign = state.dayOffset > 0 ? `+${state.dayOffset}` : `${state.dayOffset}`;
    el.timePreviewLabel.textContent = `${sign} days · ${formatFriendlyDate(refDay)}`;
    el.timeBar.classList.add('preview-active');
    el.btnResetTime.hidden = false;
  }
}

function getFilteredAndSortedTasks() {
  const q = state.searchQuery.trim().toLowerCase();
  const scoped = getScopedTasksByList();

  const evaluated = scoped.map((task) => ({
    task,
    life: evaluateTaskLifecycle(task, state.dayOffset),
  }));

  const filtered = evaluated.filter(({ task, life }) => {
    const sid = life.stage.id;

    if (state.healthFilter === 'harvested') {
      if (sid !== 'harvested') return false;
    } else if (state.healthFilter === 'ripe') {
      if (sid !== 'ripe') return false;
    } else if (state.healthFilter === 'growing') {
      if (!['sapling', 'blossoming', 'bearing', 'ripening', 'perennial'].includes(sid)) {
        return false;
      }
    } else if (state.healthFilter === 'rotting') {
      if (!['overripe', 'rotting', 'withering'].includes(sid)) return false;
    } else if (state.healthFilter === 'dead') {
      if (sid !== 'dead') return false;
    } else {
      if (!state.showHarvested && sid === 'harvested') return false;
    }

    if (q) {
      const hay = `${task.title} ${task.notes || ''} ${task.listTitle || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (state.sortBy === 'title') {
      return a.task.title.localeCompare(b.task.title);
    }
    if (state.sortBy === 'dueAsc') {
      return a.life.urgencyScore - b.life.urgencyScore;
    }
    if (state.sortBy === 'dueDesc') {
      // Put harvested last, then latest due date first
      if (a.life.stage.id === 'harvested' && b.life.stage.id !== 'harvested') return 1;
      if (b.life.stage.id === 'harvested' && a.life.stage.id !== 'harvested') return -1;
      const aVal = a.life.daysUntilDue ?? -9999;
      const bVal = b.life.daysUntilDue ?? -9999;
      return bVal - aVal;
    }
    // Default 'urgency': Ripe & Overdue front-and-center, then upcoming, then perennial, then harvested
    const rank = (item) => {
      const id = item.life.stage.id;
      if (id === 'ripe') return 0;
      if (id === 'overripe') return 1;
      if (id === 'rotting') return 2;
      if (id === 'withering') return 3;
      if (id === 'dead') return 4;
      if (id === 'ripening') return 5;
      if (id === 'bearing') return 6;
      if (id === 'blossoming') return 7;
      if (id === 'sapling') return 8;
      if (id === 'perennial') return 9;
      return 10; // harvested
    };
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return a.life.urgencyScore - b.life.urgencyScore;
  });

  return filtered;
}

function renderOrchardGrid(precomputedItems) {
  if (state.loading) {
    el.orchardGrid.innerHTML = `
      <div class="empty-orchard">
        <h3>Walking the orchard…</h3>
        <p>Syncing your apple trees with Google Tasks.</p>
      </div>
    `;
    return;
  }

  const items = precomputedItems || getFilteredAndSortedTasks();

  if (items.length === 0) {
    const isFiltered = state.searchQuery || state.healthFilter !== 'all';
    el.orchardGrid.innerHTML = `
      <div class="empty-orchard">
        <div style="max-width:140px;margin:0 auto;">${renderTreeSVG('empty-sapling', 'sapling', { compact: true })}</div>
        <h3>${isFiltered ? 'No trees match this filter' : 'This orchard plot is ready for planting'}</h3>
        <p>${
          isFiltered
            ? 'Try clearing your search or switching back to Active Trees.'
            : 'Plant your first task and watch its apple tree grow as the deadline approaches.'
        }</p>
        ${
          isFiltered
            ? '<button type="button" class="btn btn-subtle" id="btnClearEmptyFilter">Show All Trees</button>'
            : '<button type="button" class="btn btn-primary" id="btnEmptyPlant">+ Plant First Task</button>'
        }
      </div>
    `;
    document.getElementById('btnClearEmptyFilter')?.addEventListener('click', () => {
      state.searchQuery = '';
      state.healthFilter = 'all';
      el.searchInput.value = '';
      renderHealthStrip();
      renderOrchard();
    });
    document.getElementById('btnEmptyPlant')?.addEventListener('click', () => openTaskModal(null));
    return;
  }

  el.orchardGrid.innerHTML = items
    .map(({ task, life }) => {
      const tone = life.stage.badgeTone;
      const isHarvested = life.stage.id === 'harvested';
      const popClass = state.recentlyHarvestedId === task.id ? 'just-harvested' : '';
      return `
        <article class="tree-card tone-${tone} ${popClass}" data-task-id="${escapeHtml(task.id)}" tabindex="0" role="button" aria-label="${escapeHtml(task.title)} — ${escapeHtml(life.stage.name)}">
          <div class="tree-card-top">
            <span class="tree-list-tag" title="${escapeHtml(task.listTitle || '')}">
              ${escapeHtml(task.listTitle || 'Tasks')}
            </span>
            <span class="stage-pill tone-${tone}">
              ${escapeHtml(life.stage.shortLabel)}
            </span>
          </div>

          <div class="tree-canvas">
            ${renderTreeSVG(task.id, life.stage.id)}
          </div>

          <div class="tree-card-body">
            <h3 class="tree-title">${escapeHtml(task.title)}</h3>
            ${
              task.notes
                ? `<p class="tree-notes-snippet">${escapeHtml(task.notes)}</p>`
                : ''
            }
            <div class="tree-card-footer">
              <div class="tree-due-meta">
                <span class="tree-countdown">${escapeHtml(life.countdownText)}</span>
                <span class="tree-date-sub">${escapeHtml(life.dueLabel)}</span>
              </div>
              <button
                type="button"
                class="btn-card-action ${isHarvested ? 'is-replant' : ''}"
                data-harvest-id="${escapeHtml(task.id)}"
                title="${isHarvested ? 'Mark task incomplete' : 'Harvest apples & complete task'}"
              >
                ${isHarvested ? 'Replant ↺' : 'Harvest ✓'}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  // Bind card clicks and quick-harvest buttons
  el.orchardGrid.querySelectorAll('.tree-card').forEach((card) => {
    const taskId = card.dataset.taskId;
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-harvest-id]')) return;
      const task = state.tasks.find((t) => t.id === taskId);
      if (task) openTaskModal(task);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const task = state.tasks.find((t) => t.id === taskId);
        if (task) openTaskModal(task);
      }
    });
  });

  el.orchardGrid.querySelectorAll('[data-harvest-id]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const task = state.tasks.find((t) => t.id === btn.dataset.harvestId);
      if (task) await toggleHarvestTask(task);
    });
  });
}

/* ==========================================================================
   Task CRUD (Two-Way Sync with Google Tasks or Demo Store)
   ========================================================================== */
async function toggleHarvestTask(task) {
  const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
  try {
    if (state.mode === 'google') {
      await ensureLiveGoogleSession({ interactive: true });
      const updated = await googleClient.updateTask(task.listId, task.id, {
        status: nextStatus,
      });
      updated.listTitle = task.listTitle;
      const idx = state.tasks.findIndex((t) => t.id === task.id);
      if (idx !== -1) state.tasks[idx] = updated;
      googleClient.saveCachedData({ lists: state.lists, tasks: state.tasks });
    } else {
      const updated = demoStore.updateTask(task.listId, task.id, { status: nextStatus });
      const idx = state.tasks.findIndex((t) => t.id === task.id);
      if (idx !== -1) state.tasks[idx] = updated;
    }

    state.recentlyHarvestedId = nextStatus === 'completed' ? task.id : null;
    showToast(
      nextStatus === 'completed'
        ? `🧺 Harvested "${task.title}"! 🐇 A new bunny hopped onto the farm!`
        : `🌱 Replanted "${task.title}" into the orchard.`
    );
    renderAll();
  } catch (err) {
    showToast(err.message || 'Could not update task.', 'error');
  }
}

async function saveTaskFromModal(e) {
  e.preventDefault();
  const title = el.taskTitleInput.value.trim();
  if (!title) return;

  const listId = el.taskListSelect.value || state.lists[0]?.id;
  const due = toGoogleTasksDue(el.taskDueInput.value);
  const dueTime = due ? (el.taskDueTimeInput.value || '').trim() : '';
  const notes = el.taskNotesInput.value.trim();
  const editing = state.editingTask;

  el.btnSaveTask.disabled = true;
  try {
    if (state.mode === 'google') {
      await ensureLiveGoogleSession({ interactive: true });
    }
    if (editing) {
      const updates = { title, notes, due, dueTime };
      if (state.mode === 'google') {
        if (listId && listId !== editing.listId) {
          // Google Tasks API doesn't patch across tasklists — create in target & delete old
          const created = await googleClient.createTask(listId, { title, notes, due, dueTime });
          if (editing.status === 'completed') {
            await googleClient.updateTask(listId, created.id, { status: 'completed' });
            created.status = 'completed';
          }
          await googleClient.deleteTask(editing.listId, editing.id);
          const listObj = state.lists.find((l) => l.id === listId);
          created.listTitle = listObj?.title || '';
          state.tasks = state.tasks.filter((t) => t.id !== editing.id);
          state.tasks.unshift(created);
        } else {
          const updated = await googleClient.updateTask(editing.listId, editing.id, updates);
          updated.listTitle = editing.listTitle;
          const idx = state.tasks.findIndex((t) => t.id === editing.id);
          if (idx !== -1) state.tasks[idx] = updated;
        }
        googleClient.saveCachedData({ lists: state.lists, tasks: state.tasks });
      } else {
        const updated = demoStore.updateTask(editing.listId, editing.id, { ...updates, listId });
        const idx = state.tasks.findIndex((t) => t.id === editing.id);
        if (idx !== -1) state.tasks[idx] = updated;
      }
      showToast(`Updated "${title}".`);
    } else {
      const listObj = state.lists.find((l) => l.id === listId) || state.lists[0];
      if (!listObj) throw new Error('No task list available.');
      let created;
      if (state.mode === 'google') {
        created = await googleClient.createTask(listObj.id, { title, notes, due, dueTime });
        created.listTitle = listObj.title;
      } else {
        created = demoStore.createTask(listObj.id, { title, notes, due, dueTime });
      }
      state.tasks.unshift(created);
      if (state.mode === 'google') {
        googleClient.saveCachedData({ lists: state.lists, tasks: state.tasks });
      }
      showToast(`🌱 Planted "${title}" in ${listObj.title}!`);
      closeModal('taskModalBackdrop');
      renderAll();
      if (state.viewMode === '3d' && farm3d.ready) {
        farm3d.selectTask(created.id);
        farm3d.flyToTask(created.id);
      }
      return;
    }

    closeModal('taskModalBackdrop');
    renderAll();
  } catch (err) {
    showToast(err.message || 'Could not save task.', 'error');
  } finally {
    el.btnSaveTask.disabled = false;
  }
}

async function deleteEditingTask() {
  const editing = state.editingTask;
  if (!editing) return;
  if (!window.confirm(`Uproot and permanently delete "${editing.title}"?`)) return;

  try {
    if (state.mode === 'google') {
      await ensureLiveGoogleSession({ interactive: true });
      await googleClient.deleteTask(editing.listId, editing.id);
    } else {
      demoStore.deleteTask(editing.listId, editing.id);
    }
    state.tasks = state.tasks.filter((t) => t.id !== editing.id);
    if (state.mode === 'google') {
      googleClient.saveCachedData({ lists: state.lists, tasks: state.tasks });
    }
    closeModal('taskModalBackdrop');
    showToast(`Uprooted "${editing.title}".`);
    renderAll();
  } catch (err) {
    showToast(err.message || 'Could not delete task.', 'error');
  }
}

/* ==========================================================================
   Task Modal & Live Tree Preview
   ========================================================================== */
function openTaskModal(task) {
  state.editingTask = task || null;

  // Populate list selector
  el.taskListSelect.innerHTML = state.lists
    .map((l) => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.title)}</option>`)
    .join('');

  if (task) {
    el.taskModalTitle.textContent = 'Inspect & Tend Tree';
    el.btnSaveTask.textContent = 'Save Changes';
    el.taskIdInput.value = task.id;
    el.taskTitleInput.value = task.title;
    el.taskListSelect.value = task.listId;
    el.taskDueInput.value = toLocalDateInputValue(task.due);
    el.taskDueTimeInput.value = task.due ? task.dueTime || '' : '';
    el.taskNotesInput.value = task.notes || '';
    el.btnDeleteTask.hidden = false;
    el.btnToggleHarvestModal.hidden = false;
    el.btnToggleHarvestModal.textContent =
      task.status === 'completed' ? 'Replant ↺' : 'Harvest ✓';
  } else {
    el.taskModalTitle.textContent = 'Plant a New Tree';
    el.btnSaveTask.textContent = 'Plant Tree';
    el.taskIdInput.value = '';
    el.taskTitleInput.value = '';
    el.taskListSelect.value =
      state.selectedListId !== 'all' ? state.selectedListId : state.lists[0]?.id || '';
    el.taskDueInput.value = toLocalDateInputValue(getReferenceDay(3));
    el.taskDueTimeInput.value = '17:00';
    el.taskNotesInput.value = '';
    el.btnDeleteTask.hidden = true;
    el.btnToggleHarvestModal.hidden = true;
  }

  updateModalTreePreview();
  openModal('taskModalBackdrop');
  setTimeout(() => el.taskTitleInput.focus(), 40);
}

function updateModalTreePreview() {
  const editing = state.editingTask;
  const due = toGoogleTasksDue(el.taskDueInput.value);
  const previewTask = {
    id: editing ? editing.id : `preview-${el.taskTitleInput.value || 'new-tree'}`,
    status: editing ? editing.status : 'needsAction',
    due,
    dueTime: due ? (el.taskDueTimeInput.value || '').trim() : '',
  };
  const life = evaluateTaskLifecycle(previewTask, state.dayOffset);
  el.modalTreePreview.innerHTML = renderTreeSVG(previewTask.id, life.stage.id);
  el.modalStageBadge.className = `stage-pill tone-${life.stage.badgeTone}`;
  el.modalStageBadge.textContent = `${life.stage.name} · ${life.countdownText}`;
  el.modalStageDesc.textContent = life.stage.description;

  if (life.stage.timelinePos === null) {
    el.modalLifecycleMeter.hidden = true;
  } else {
    el.modalLifecycleMeter.hidden = false;
    el.modalMeterDot.style.left = `${life.stage.timelinePos}%`;
  }
}

/* ==========================================================================
   Connect Google Tasks Modal
   ========================================================================== */
function openConnectModal() {
  const existingClientId = googleClient.getClientId();
  el.clientIdInput.value = existingClientId;
  if (el.setupGuideDetails) {
    el.setupGuideDetails.open = !existingClientId;
  }
  el.connectError.hidden = true;
  const origin =
    window.location.origin && window.location.origin !== 'null'
      ? window.location.origin
      : 'https://gilltab.github.io';
  el.currentOriginCode.textContent = origin;

  const isGoogle = state.mode === 'google';
  const domainTag = `@${CONFIG.ALLOWED_DOMAIN}`;
  el.btnGoogleSignOut.hidden = !isGoogle;
  el.btnResetDemo.hidden = isGoogle;

  if (isGoogle) {
    el.connectStatusCard.innerHTML = `
      <strong>Connected to Google Tasks</strong><br />
      Signed in as <code>${escapeHtml(googleClient.userEmail || domainTag)}</code>.
      Changes you make in the orchard sync immediately with your Google Tasks lists.
    `;
    el.btnGoogleSignIn.textContent = 'Switch Google Account';
  } else {
    el.connectStatusCard.innerHTML = `
      <strong>Currently viewing Demo Orchard</strong><br />
      Sign in with any <code>${escapeHtml(domainTag)}</code> account to sync your live Google Tasks.
    `;
    el.btnGoogleSignIn.textContent = `Sign in with Google (${domainTag})`;
  }

  openModal('connectModalBackdrop');
}

async function handleDirectGoogleSignIn() {
  try {
    const { email } = await googleClient.signIn({
      prompt: 'select_account',
    });
    state.mode = 'google';
    state.needsSessionRefresh = false;
    showToast(`Connected to Google Tasks (${email || `@${CONFIG.ALLOWED_DOMAIN}`})!`);
    await loadOrchard();
  } catch (err) {
    openConnectModal();
    el.connectError.hidden = false;
    el.connectError.textContent = err.message || 'Google sign-in failed.';
  }
}

async function handleGoogleSignIn() {
  const clientId = el.clientIdInput.value.trim();
  const domainTag = `@${CONFIG.ALLOWED_DOMAIN}`;
  el.connectError.hidden = true;

  if (!clientId || !clientId.includes('.apps.googleusercontent.com')) {
    el.connectError.hidden = false;
    el.connectError.textContent =
      'Please enter a valid Google OAuth 2.0 Web Client ID (ending in .apps.googleusercontent.com).';
    return;
  }

  googleClient.setClientId(clientId);
  el.btnGoogleSignIn.disabled = true;
  el.btnGoogleSignIn.textContent = 'Opening Google Sign-In…';

  try {
    const { email } = await googleClient.signIn({
      prompt: 'select_account',
    });
    state.mode = 'google';
    state.needsSessionRefresh = false;
    closeModal('connectModalBackdrop');
    showToast(`Connected to Google Tasks (${email || domainTag})!`);
    await loadOrchard();
  } catch (err) {
    el.connectError.hidden = false;
    el.connectError.textContent = err.message || 'Google sign-in failed.';
  } finally {
    el.btnGoogleSignIn.disabled = false;
    el.btnGoogleSignIn.textContent = `Sign in with Google (${domainTag})`;
  }
}

/* ==========================================================================
   Field Guide Modal
   ========================================================================== */
function openFieldGuideModal() {
  const stageTiming = {
    sapling: 'More than 14 days left',
    blossoming: '8–14 days before deadline',
    bearing: '4–7 days before deadline',
    ripening: '2–3 days before deadline',
    ripe: 'Due today or tomorrow',
    overripe: '1–3 days past deadline',
    rotting: '4–7 days past deadline',
    withering: '8–14 days past deadline',
    dead: '15+ days past deadline',
    harvested: 'Completed task',
  };

  el.guideGrid.innerHTML = LIFECYCLE_LEGEND_ORDER.map((stageId) => {
    const stage = STAGES[stageId];
    return `
      <div class="guide-card">
        ${renderTreeSVG(`guide-${stageId}`, stageId, { compact: true })}
        <span class="stage-pill tone-${stage.badgeTone}">${escapeHtml(stage.shortLabel)}</span>
        <h4>${escapeHtml(stage.name)}</h4>
        <p><strong>${escapeHtml(stageTiming[stageId] || '')}</strong><br />${escapeHtml(stage.description)}</p>
      </div>
    `;
  }).join('');

  openModal('guideModalBackdrop');
}

/* ==========================================================================
   Modal Helpers & Event Wiring
   ========================================================================== */
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.hidden = false;
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.hidden = true;
}

function bindEvents() {
  el.btnView3D.addEventListener('click', () => {
    state.viewMode = '3d';
    renderViewModeUI();
    renderOrchard();
  });

  el.btnView2D.addEventListener('click', () => {
    state.viewMode = '2d';
    renderViewModeUI();
  });

  el.btnCamZoomIn.addEventListener('click', () => farm3d.zoomStep(0.75));
  el.btnCamZoomOut.addEventListener('click', () => farm3d.zoomStep(1.32));
  el.btnCamReset.addEventListener('click', () => farm3d.resetCamera());

  el.btnCamOrbit.addEventListener('click', () => {
    const next = !farm3d.autoRotate;
    farm3d.setAutoRotate(next);
    el.btnCamOrbit.classList.toggle('active', next);
    el.btnCamOrbit.setAttribute('aria-pressed', String(next));
  });

  el.btnCamLabels.addEventListener('click', () => {
    const next = !farm3d.showLabels;
    farm3d.setShowLabels(next);
    el.btnCamLabels.classList.toggle('active', next);
    el.btnCamLabels.setAttribute('aria-pressed', String(next));
  });

  el.btnCamFullscreen.addEventListener('click', () => toggleFullscreen());
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) state.pseudoFullscreen = false;
    syncFullscreenButton();
  });
  document.addEventListener('webkitfullscreenchange', () => {
    if (!document.webkitFullscreenElement) state.pseudoFullscreen = false;
    syncFullscreenButton();
  });

  el.btnSkyMode.addEventListener('click', () => {
    const idx = SKY_MODES.findIndex((m) => m.id === state.skyMode);
    const next = SKY_MODES[(idx + 1) % SKY_MODES.length];
    state.skyMode = next.id;
    el.btnSkyMode.textContent = next.label;
    farm3d.setSkyMode(next.id);
  });

  el.btnPlantTask.addEventListener('click', () => openTaskModal(null));
  el.btnConnection.addEventListener('click', () => openConnectModal());
  el.btnFieldGuide.addEventListener('click', () => openFieldGuideModal());
  el.btnSync.addEventListener('click', () => loadOrchard({ silent: true, interactiveAuth: true }));

  el.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderOrchard();
  });

  el.sortSelect.value = state.sortBy;
  el.sortSelect.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    localStorage.setItem(CONFIG.STORAGE_KEYS.SORT_BY, state.sortBy);
    renderOrchard();
  });

  el.toggleHarvested.checked = state.showHarvested;
  el.toggleHarvested.addEventListener('change', (e) => {
    state.showHarvested = e.target.checked;
    localStorage.setItem(CONFIG.STORAGE_KEYS.SHOW_HARVESTED, String(state.showHarvested));
    if (!state.showHarvested && state.healthFilter === 'harvested') {
      state.healthFilter = 'all';
      renderHealthStrip();
    }
    renderOrchard();
  });

  el.timeOffsetSlider.addEventListener('input', (e) => {
    state.dayOffset = Number(e.target.value || 0);
    renderHealthStrip();
    renderTimeBar();
    renderOrchard();
  });

  el.btnResetTime.addEventListener('click', () => {
    state.dayOffset = 0;
    el.timeOffsetSlider.value = '0';
    renderHealthStrip();
    renderTimeBar();
    renderOrchard();
  });

  // Task Modal events
  el.taskForm.addEventListener('submit', saveTaskFromModal);
  el.taskDueInput.addEventListener('input', () => {
    if (!el.taskDueInput.value) el.taskDueTimeInput.value = '';
    updateModalTreePreview();
  });
  el.taskDueTimeInput.addEventListener('input', () => {
    if (el.taskDueTimeInput.value && !el.taskDueInput.value) {
      el.taskDueInput.value = toLocalDateInputValue(getReferenceDay(0));
    }
    updateModalTreePreview();
  });
  el.taskTitleInput.addEventListener('input', () => {
    if (!state.editingTask) updateModalTreePreview();
  });

  document.querySelectorAll('[data-quick-days]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.quickDays;
      if (val === 'clear') {
        el.taskDueInput.value = '';
        el.taskDueTimeInput.value = '';
      } else {
        el.taskDueInput.value = toLocalDateInputValue(getReferenceDay(Number(val)));
      }
      updateModalTreePreview();
    });
  });

  document.querySelectorAll('[data-quick-time]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.quickTime;
      if (val === 'clear') {
        el.taskDueTimeInput.value = '';
      } else {
        if (!el.taskDueInput.value) {
          el.taskDueInput.value = toLocalDateInputValue(getReferenceDay(0));
        }
        el.taskDueTimeInput.value = val;
      }
      updateModalTreePreview();
    });
  });

  el.btnDeleteTask.addEventListener('click', deleteEditingTask);
  el.btnToggleHarvestModal.addEventListener('click', async () => {
    if (!state.editingTask) return;
    await toggleHarvestTask(state.editingTask);
    closeModal('taskModalBackdrop');
  });

  // Connect Modal events
  el.btnGoogleSignIn.addEventListener('click', handleGoogleSignIn);
  el.btnGoogleSignOut.addEventListener('click', () => {
    googleClient.signOut();
    state.mode = 'demo';
    state.needsSessionRefresh = false;
    closeModal('connectModalBackdrop');
    showToast('Disconnected from Google Tasks — switched to Demo Orchard.');
    loadOrchard();
  });

  el.btnResetDemo.addEventListener('click', () => {
    demoStore.reset();
    state.dayOffset = 0;
    el.timeOffsetSlider.value = '0';
    closeModal('connectModalBackdrop');
    showToast('Demo Orchard restored with all growth stages!');
    loadOrchard();
  });

  el.btnCopyOrigin.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(el.currentOriginCode.textContent);
      el.btnCopyOrigin.textContent = 'Copied!';
      setTimeout(() => (el.btnCopyOrigin.textContent = 'Copy'), 1600);
    } catch {
      showToast('Copy the origin text manually from the box.', 'error');
    }
  });

  // Modal close buttons & backdrop clicks
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.hidden = true;
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop').forEach((b) => (b.hidden = true));
      if (state.pseudoFullscreen) {
        state.pseudoFullscreen = false;
        syncFullscreenButton();
      }
    } else if (
      (e.key === 'f' || e.key === 'F') &&
      state.viewMode === '3d' &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
    ) {
      e.preventDefault();
      toggleFullscreen();
    }
  });
}

// Initialize app & 3D farm
bindEvents();
updateClockDisplay();
setInterval(updateClockDisplay, 1000);
let backgroundRefreshInFlight = false;
setInterval(() => {
  // Keep time-of-day deadlines, live sky, and long-running Google session fresh
  if (state.skyMode === 'live' && farm3d.ready) {
    farm3d.setSkyMode('live');
  }
  if (
    state.mode === 'google' &&
    !state.needsSessionRefresh &&
    !backgroundRefreshInFlight &&
    googleClient.isSignedIn() &&
    googleClient.isExpiringSoon()
  ) {
    backgroundRefreshInFlight = true;
    googleClient
      .refreshTokenSilently()
      .catch(() => {
        state.needsSessionRefresh = true;
        renderConnectionUI();
      })
      .finally(() => {
        backgroundRefreshInFlight = false;
      });
  }
  renderHealthStrip();
  renderOrchard();
}, 30_000);
(async function boot() {
  await loadOrchard();
  const ok = await farm3d.init();
  if (ok) {
    renderOrchard();
  }
})();
