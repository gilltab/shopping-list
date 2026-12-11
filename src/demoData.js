import { CONFIG } from './config.js';
import { getReferenceDay, toGoogleTasksDue, toLocalDateInputValue } from './lifecycle.js';

function dueOffset(daysFromToday) {
  const d = getReferenceDay(daysFromToday);
  return toGoogleTasksDue(toLocalDateInputValue(d));
}

/**
 * Curated multi-list Demo Orchard showcasing every lifecycle stage
 * from budding sapling -> blossoming -> green apples -> ripening ->
 * ripe crimson harvest -> bruised/overripe -> rotting -> withering -> dead,
 * plus perennial (no due date) and harvested (completed).
 */
export function buildFreshDemoData() {
  const lists = [
    { id: 'demo-shopping', title: 'Shopping List' },
    { id: 'demo-home', title: 'Home & Life' },
    { id: 'demo-projects', title: 'Personal Projects' },
  ];

  const tasks = [
    {
      id: 'demo-t-ripe-1',
      listId: 'demo-shopping',
      listTitle: 'Shopping List',
      title: 'Pick up fresh groceries & farmers market produce',
      notes: 'Honeycrisp apples, sourdough loaf, oat milk, spinach, and free-range eggs.',
      due: dueOffset(0),
      dueTime: '23:55',
      status: 'needsAction',
    },
    {
      id: 'demo-t-ripe-2',
      listId: 'demo-home',
      listTitle: 'Home & Life',
      title: 'Pay electricity & internet bill',
      notes: 'Auto-pay confirmation email check before deadline.',
      due: dueOffset(1),
      dueTime: '17:00',
      status: 'needsAction',
    },
    {
      id: 'demo-t-ripening',
      listId: 'demo-shopping',
      listTitle: 'Shopping List',
      title: 'Order birthday gift & wrapping paper',
      notes: 'Check express shipping cutoff so it arrives before the weekend.',
      due: dueOffset(2),
      dueTime: '14:00',
      status: 'needsAction',
    },
    {
      id: 'demo-t-bearing',
      listId: 'demo-projects',
      listTitle: 'Personal Projects',
      title: 'Prepare monthly budget spreadsheet',
      notes: 'Reconcile dining, groceries, and travel categories.',
      due: dueOffset(5),
      status: 'needsAction',
    },
    {
      id: 'demo-t-blossoming',
      listId: 'demo-home',
      listTitle: 'Home & Life',
      title: 'Book dental check-up & cleaning',
      notes: 'Ask for an early morning slot next week.',
      due: dueOffset(11),
      status: 'needsAction',
    },
    {
      id: 'demo-t-sapling',
      listId: 'demo-projects',
      listTitle: 'Personal Projects',
      title: 'Plan winter holiday itinerary',
      notes: 'Shortlist cabins and compare train vs flight times.',
      due: dueOffset(22),
      status: 'needsAction',
    },
    {
      id: 'demo-t-overripe',
      listId: 'demo-shopping',
      listTitle: 'Shopping List',
      title: 'Restock coffee beans & tea tins',
      notes: 'Medium roast whole beans + jasmine green tea.',
      due: dueOffset(-2),
      status: 'needsAction',
    },
    {
      id: 'demo-t-rotting',
      listId: 'demo-home',
      listTitle: 'Home & Life',
      title: 'Return library books & overdue parcel',
      notes: 'Drop off at the main branch before late fees stack up.',
      due: dueOffset(-5),
      status: 'needsAction',
    },
    {
      id: 'demo-t-withering',
      listId: 'demo-projects',
      listTitle: 'Personal Projects',
      title: 'Back up photo archive to external drive',
      notes: 'Organize last two quarters by month and verify checksums.',
      due: dueOffset(-11),
      status: 'needsAction',
    },
    {
      id: 'demo-t-dead',
      listId: 'demo-home',
      listTitle: 'Home & Life',
      title: 'Clean out garage storage shelves',
      notes: 'Sort old boxes to donate — this one has been waiting way too long!',
      due: dueOffset(-19),
      status: 'needsAction',
    },
    {
      id: 'demo-t-perennial',
      listId: 'demo-shopping',
      listTitle: 'Shopping List',
      title: 'Pantry staples wish list',
      notes: 'Olive oil, flaky sea salt, vanilla bean paste whenever on sale.',
      due: null,
      status: 'needsAction',
    },
    {
      id: 'demo-t-harvested',
      listId: 'demo-shopping',
      listTitle: 'Shopping List',
      title: 'Buy fresh basil & cherry tomatoes',
      notes: 'Picked up at the market this morning!',
      due: dueOffset(0),
      dueTime: '11:00',
      status: 'completed',
      completed: new Date().toISOString(),
    },
    {
      id: 'demo-t-harvested-2',
      listId: 'demo-home',
      listTitle: 'Home & Life',
      title: 'Water patio herb pots & tidy porch',
      notes: 'Mint, rosemary, and thyme are thriving.',
      due: dueOffset(-1),
      dueTime: '09:00',
      status: 'completed',
      completed: new Date().toISOString(),
    },
  ];

  return { lists, tasks };
}

export class DemoOrchardStore {
  constructor() {
    this.data = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.DEMO_DATA);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.lists) && Array.isArray(parsed?.tasks)) {
          return parsed;
        }
      }
    } catch {
      // ignore malformed storage
    }
    const fresh = buildFreshDemoData();
    this._save(fresh);
    return fresh;
  }

  _save(data = this.data) {
    this.data = data;
    try {
      localStorage.setItem(CONFIG.STORAGE_KEYS.DEMO_DATA, JSON.stringify(this.data));
    } catch {
      // ignore storage quota errors
    }
  }

  reset() {
    const fresh = buildFreshDemoData();
    this._save(fresh);
    return structuredClone(this.data);
  }

  getAll() {
    return structuredClone(this.data);
  }

  createTask(listId, { title, notes = '', due = null, dueTime = '' }) {
    const list = this.data.lists.find((l) => l.id === listId) || this.data.lists[0];
    const task = {
      id: `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      listId: list.id,
      listTitle: list.title,
      title: title.trim(),
      notes: (notes || '').trim(),
      due: due || null,
      dueTime: due ? dueTime || '' : '',
      status: 'needsAction',
      completed: null,
      updated: new Date().toISOString(),
    };
    this.data.tasks.unshift(task);
    this._save();
    return structuredClone(task);
  }

  updateTask(listId, taskId, updates) {
    const idx = this.data.tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) throw new Error('Task not found in demo orchard.');
    const current = this.data.tasks[idx];
    const targetList =
      (updates.listId && this.data.lists.find((l) => l.id === updates.listId)) ||
      this.data.lists.find((l) => l.id === current.listId) ||
      this.data.lists[0];

    const nextDue = updates.due !== undefined ? updates.due || null : current.due;
    const nextDueTime = !nextDue
      ? ''
      : updates.dueTime !== undefined
        ? updates.dueTime || ''
        : current.dueTime || '';

    const updated = {
      ...current,
      listId: targetList.id,
      listTitle: targetList.title,
      title: updates.title !== undefined ? updates.title.trim() : current.title,
      notes: updates.notes !== undefined ? updates.notes : current.notes,
      due: nextDue,
      dueTime: nextDueTime,
      status: updates.status !== undefined ? updates.status : current.status,
      completed:
        updates.status === 'completed'
          ? new Date().toISOString()
          : updates.status === 'needsAction'
            ? null
            : current.completed,
      updated: new Date().toISOString(),
    };
    this.data.tasks[idx] = updated;
    this._save();
    return structuredClone(updated);
  }

  deleteTask(_listId, taskId) {
    this.data.tasks = this.data.tasks.filter((t) => t.id !== taskId);
    this._save();
  }
}
