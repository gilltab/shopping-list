/**
 * Botanical lifecycle engine for Apple Tree Tasks.
 *
 * Maps each Google Task's status and deadline to a rich organic lifecycle stage:
 *   sapling -> blossoming -> bearing -> ripening -> ripe -> overripe -> rotting -> withering -> dead
 * Plus special stages:
 *   perennial (no deadline) and harvested (completed).
 */

export const STAGES = {
  harvested: {
    id: 'harvested',
    name: 'Harvested',
    shortLabel: 'Harvested',
    order: 100,
    timelinePos: null,
    badgeTone: 'harvested',
    description: 'Task completed — apples safely gathered in the harvest basket.',
  },
  perennial: {
    id: 'perennial',
    name: 'Perennial',
    shortLabel: 'No deadline',
    order: 50,
    timelinePos: null,
    badgeTone: 'perennial',
    description: 'A calm evergreen tree without a deadline ticking down.',
  },
  sapling: {
    id: 'sapling',
    name: 'Sapling',
    shortLabel: 'Budding',
    order: 40,
    timelinePos: 2,
    badgeTone: 'healthy',
    description: 'Plenty of time left — young spring leaves and early buds.',
  },
  blossoming: {
    id: 'blossoming',
    name: 'Blossoming',
    shortLabel: 'Blossoming',
    order: 35,
    timelinePos: 12,
    badgeTone: 'healthy',
    description: 'Deadline approaching within two weeks — apple blossoms opening.',
  },
  bearing: {
    id: 'bearing',
    name: 'Bearing Fruit',
    shortLabel: 'Green Apples',
    order: 30,
    timelinePos: 22,
    badgeTone: 'bearing',
    description: 'Within a week of the deadline — crisp green apples growing.',
  },
  ripening: {
    id: 'ripening',
    name: 'Ripening',
    shortLabel: 'Ripening',
    order: 25,
    timelinePos: 30,
    badgeTone: 'ripening',
    description: '2–3 days left — apples blushing golden-coral on the boughs.',
  },
  ripe: {
    id: 'ripe',
    name: 'Peak Harvest',
    shortLabel: 'Ripe Now',
    order: 20,
    timelinePos: 36,
    badgeTone: 'ripe',
    description: 'Due today or tomorrow — glossy crimson apples ready to pick!',
  },
  overripe: {
    id: 'overripe',
    name: 'Overripe',
    shortLabel: 'Bruising',
    order: 15,
    timelinePos: 52,
    badgeTone: 'overripe',
    description: '1–3 days past deadline — apples bruising and beginning to fall.',
  },
  rotting: {
    id: 'rotting',
    name: 'Rotting',
    shortLabel: 'Rotting',
    order: 10,
    timelinePos: 66,
    badgeTone: 'rotting',
    description: '4–7 days overdue — fruit spoiling on the ground, canopy thinning.',
  },
  withering: {
    id: 'withering',
    name: 'Withering',
    shortLabel: 'Withering',
    order: 5,
    timelinePos: 84,
    badgeTone: 'withering',
    description: '8–14 days overdue — brittle twigs and last curling leaves.',
  },
  dead: {
    id: 'dead',
    name: 'Withered Tree',
    shortLabel: 'Dead',
    order: 0,
    timelinePos: 98,
    badgeTone: 'dead',
    description: 'More than two weeks overdue — bare skeletal tree in cracked earth.',
  },
};

export const LIFECYCLE_LEGEND_ORDER = [
  'sapling',
  'blossoming',
  'bearing',
  'ripening',
  'ripe',
  'overripe',
  'rotting',
  'withering',
  'dead',
  'harvested',
];

/**
 * Deterministic 32-bit FNV-1a hash from a string seed (task ID).
 */
export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || 'orchard');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Mulberry32 deterministic PRNG so every tree gets its own consistent silhouette.
 */
export function createRng(seedStr) {
  let a = hashString(seedStr) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DUE_TIME_TAG_RE = /\n?\[Due time:\s*(\d{2}:\d{2})\]\s*$/i;

/**
 * Extracts an embedded `[Due time: HH:MM]` tag from Google Tasks notes
 * (since Google Tasks API discards time components from its `due` field).
 */
export function extractDueTimeFromNotes(rawNotes) {
  const text = String(rawNotes || '');
  const match = text.match(DUE_TIME_TAG_RE);
  if (!match) {
    return { cleanNotes: text.trim(), dueTime: '' };
  }
  return {
    cleanNotes: text.replace(DUE_TIME_TAG_RE, '').trim(),
    dueTime: match[1],
  };
}

/**
 * Combines user notes and optional HH:MM dueTime for Google Tasks persistence.
 */
export function packNotesWithDueTime(cleanNotes, dueTime) {
  const stripped = String(cleanNotes || '').replace(DUE_TIME_TAG_RE, '').trim();
  const timeMatch = String(dueTime || '').match(/^(\d{2}):(\d{2})$/);
  if (!timeMatch) return stripped;
  const tag = `[Due time: ${timeMatch[1]}:${timeMatch[2]}]`;
  return stripped ? `${stripped}\n${tag}` : tag;
}

/**
 * Formats an HH:MM 24-hour time string into a friendly local label (e.g. "5:30 PM").
 */
export function formatFriendlyTime(dueTime) {
  const match = String(dueTime || '').match(/^(\d{2}):(\d{2})$/);
  if (!match) return '';
  const d = new Date(2026, 0, 1, Number(match[1]), Number(match[2]), 0, 0);
  return d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Parses a Google Tasks RFC 3339 date (e.g. "2026-12-15T00:00:00.000Z") or "YYYY-MM-DD"
 * as a local calendar date (with optional HH:MM time) so timezones never shift the due day.
 */
export function parseDueDateLocal(dueStr, dueTime = '') {
  if (!dueStr) return null;
  const match = String(dueStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const timeMatch = String(dueTime || '').match(/^(\d{2}):(\d{2})$/);
  if (timeMatch) {
    return new Date(year, month, day, Number(timeMatch[1]), Number(timeMatch[2]), 0, 0);
  }
  return new Date(year, month, day, 0, 0, 0, 0);
}

/**
 * Formats a Date as YYYY-MM-DD in local time.
 */
export function toLocalDateInputValue(dateOrStr) {
  if (!dateOrStr) return '';
  const d = typeof dateOrStr === 'string' ? parseDueDateLocal(dateOrStr) : dateOrStr;
  if (!d || Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Converts a local YYYY-MM-DD input value into Google Tasks RFC 3339 midnight UTC string.
 */
export function toGoogleTasksDue(dateInputVal) {
  if (!dateInputVal) return null;
  const match = String(dateInputVal).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}T00:00:00.000Z`;
}

/**
 * Returns local midnight Date for `referenceDate` shifted by `dayOffset`.
 */
export function getReferenceDay(dayOffset = 0, baseDate = new Date()) {
  const d = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    0,
    0,
    0,
    0
  );
  if (dayOffset) {
    d.setDate(d.getDate() + dayOffset);
  }
  return d;
}

/**
 * Computes the exact botanical lifecycle state of a task relative to a reference day/time.
 */
export function evaluateTaskLifecycle(task, dayOffset = 0, baseDate = new Date()) {
  const hasTime = Boolean(task.dueTime && /^\d{2}:\d{2}$/.test(task.dueTime));
  const timeSuffix = hasTime ? ` · ${formatFriendlyTime(task.dueTime)}` : '';

  if (task.status === 'completed') {
    const dueDate = parseDueDateLocal(task.due, task.dueTime);
    return {
      stage: STAGES.harvested,
      daysUntilDue: null,
      dueLabel: dueDate ? `${formatFriendlyDate(dueDate)}${timeSuffix}` : 'Completed',
      countdownText: 'Harvested',
      urgencyScore: 1000,
    };
  }

  const dueDate = parseDueDateLocal(task.due, task.dueTime);
  if (!dueDate) {
    return {
      stage: STAGES.perennial,
      daysUntilDue: null,
      dueLabel: 'No due date',
      countdownText: 'Perennial',
      urgencyScore: 500,
    };
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  let daysUntilDue;
  let countdownText;

  if (hasTime) {
    // Precise time-aware comparison (shifted by dayOffset for Time Preview)
    const refNow = new Date(baseDate.getTime() + dayOffset * msPerDay);
    const diffMs = dueDate.getTime() - refNow.getTime();
    daysUntilDue = diffMs / msPerDay;

    const absMin = Math.round(Math.abs(diffMs) / 60000);
    const hrs = Math.floor(absMin / 60);
    const mins = absMin % 60;
    const wholeDays = Math.floor(absMin / 1440);
    const remHrs = Math.floor((absMin % 1440) / 60);

    if (diffMs >= 0) {
      if (absMin < 1) {
        countdownText = 'Due right now';
      } else if (absMin < 60) {
        countdownText = `Due in ${absMin}m`;
      } else if (hrs < 24) {
        countdownText = mins > 0 ? `Due in ${hrs}h ${mins}m` : `Due in ${hrs}h`;
      } else if (wholeDays < 3) {
        countdownText = remHrs > 0 ? `In ${wholeDays}d ${remHrs}h` : `In ${wholeDays} days`;
      } else {
        countdownText = `In ${Math.ceil(daysUntilDue)} days`;
      }
    } else {
      if (absMin < 60) {
        countdownText = `${Math.max(1, absMin)}m overdue`;
      } else if (hrs < 24) {
        countdownText = mins > 0 ? `${hrs}h ${mins}m overdue` : `${hrs}h overdue`;
      } else if (wholeDays < 3) {
        countdownText = remHrs > 0 ? `${wholeDays}d ${remHrs}h overdue` : `${wholeDays}d overdue`;
      } else {
        countdownText = `${Math.ceil(Math.abs(daysUntilDue))} days overdue`;
      }
    }
  } else {
    const today = getReferenceDay(dayOffset, baseDate);
    daysUntilDue = Math.round((dueDate.getTime() - today.getTime()) / msPerDay);

    if (daysUntilDue === 0) {
      countdownText = 'Due today';
    } else if (daysUntilDue === 1) {
      countdownText = 'Due tomorrow';
    } else if (daysUntilDue > 1) {
      countdownText = `In ${daysUntilDue} days`;
    } else if (daysUntilDue === -1) {
      countdownText = '1 day overdue';
    } else {
      countdownText = `${Math.abs(daysUntilDue)} days overdue`;
    }
  }

  let stage;
  if (daysUntilDue > 14) {
    stage = STAGES.sapling;
  } else if (daysUntilDue > 7) {
    stage = STAGES.blossoming;
  } else if (daysUntilDue > 3) {
    stage = STAGES.bearing;
  } else if (daysUntilDue > 1) {
    stage = STAGES.ripening;
  } else if (daysUntilDue >= 0) {
    stage = STAGES.ripe;
  } else if (daysUntilDue >= -3) {
    stage = STAGES.overripe;
  } else if (daysUntilDue >= -7) {
    stage = STAGES.rotting;
  } else if (daysUntilDue >= -14) {
    stage = STAGES.withering;
  } else {
    stage = STAGES.dead;
  }

  return {
    stage,
    daysUntilDue,
    dueLabel: `${formatFriendlyDate(dueDate)}${timeSuffix}`,
    countdownText,
    urgencyScore: daysUntilDue,
  };
}

export function formatFriendlyDate(date) {
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

/**
 * Computes orchard-wide health summary metrics.
 */
export function summarizeOrchard(tasks, dayOffset = 0) {
  const counts = {
    total: tasks.length,
    active: 0,
    ripe: 0,
    growing: 0,
    rotting: 0,
    dead: 0,
    harvested: 0,
    perennial: 0,
  };

  for (const task of tasks) {
    const { stage } = evaluateTaskLifecycle(task, dayOffset);
    if (stage.id === 'harvested') {
      counts.harvested++;
    } else {
      counts.active++;
      if (stage.id === 'ripe') counts.ripe++;
      else if (stage.id === 'dead') counts.dead++;
      else if (stage.id === 'overripe' || stage.id === 'rotting' || stage.id === 'withering') {
        counts.rotting++;
      } else if (stage.id === 'perennial') {
        counts.perennial++;
      } else {
        counts.growing++;
      }
    }
  }

  return counts;
}
