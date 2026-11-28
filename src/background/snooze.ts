/**
 * Keeps the snooze alarm, the session copy of the snooze and the toolbar icon in sync with stored
 * snooze settings.
 */

import { showSnoozeOnToolbarIcon } from '../shared/api/action';
import { setSessionSnooze } from '../shared/api/session';
import { updateData } from '../shared/api/storage';
import { ALARMS } from '../shared/constants';
import { isSnoozeExpired } from '../shared/filtering/schedules';
import type { SnoozeState } from '../shared/types';
import { hasSettingsChange } from '../shared/storage/syncLayout';

const INACTIVE_SNOOZE: SnoozeState = { active: false };

let didRegisterListeners = false;
let syncQueue: Promise<void> = Promise.resolve();

function syncAlarmFromSnooze(snooze: SnoozeState): void {
  if (!snooze.active) {
    void chrome.alarms.clear(ALARMS.SNOOZE_EXPIRATION);
    return;
  }

  if (isSnoozeExpired(snooze)) {
    void chrome.alarms.clear(ALARMS.SNOOZE_EXPIRATION);
    return;
  }

  if (typeof snooze.until === 'number' && Number.isFinite(snooze.until)) {
    void chrome.alarms.create(ALARMS.SNOOZE_EXPIRATION, { when: snooze.until });
    return;
  }

  // "Always" snooze should not keep an alarm active.
  void chrome.alarms.clear(ALARMS.SNOOZE_EXPIRATION);
}

async function syncSnoozeFromStorage(): Promise<void> {
  // updateData retries on concurrent writes, so clearing an expired snooze cannot
  // clobber filters or groups another surface saved in the meantime.
  const data = await updateData((current) =>
    isSnoozeExpired(current.snooze) ? { ...current, snooze: INACTIVE_SNOOZE } : current
  );
  syncAlarmFromSnooze(data.snooze);
  await Promise.all([setSessionSnooze(data.snooze), showSnoozeOnToolbarIcon(data.snooze)]);
}

function queueSnoozeSync(): void {
  syncQueue = syncQueue
    .then(() => syncSnoozeFromStorage())
    .catch((error: unknown) => {
      console.error('[Teichos] Failed to sync snooze alarm:', error);
    });
}

export function registerSnoozeHandlers(): void {
  if (didRegisterListeners) {
    return;
  }
  didRegisterListeners = true;

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync' || !hasSettingsChange(changes)) {
      return;
    }
    queueSnoozeSync();
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== ALARMS.SNOOZE_EXPIRATION) {
      return;
    }
    queueSnoozeSync();
  });

  // Chrome forgets the toolbar icon's badge and tooltip when it closes. Listening for startup
  // wakes the background as Chrome opens, so a snooze that outlasted the restart is marked again.
  chrome.runtime.onStartup.addListener(() => {
    queueSnoozeSync();
  });

  queueSnoozeSync();
}
