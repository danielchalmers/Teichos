/**
 * Typed wrapper for chrome.action API
 */

import type { SnoozeState } from '../types';
import { isSnoozeActive } from '../filtering/schedules';
import { formatSnoozeEnd } from '../utils/schedules';

/**
 * Whether the toolbar icon is pinned. Only a clear "no" from Chrome counts as unpinned, so a
 * failed or unexpected answer never asks the user to pin an icon that may already be there.
 */
export async function isToolbarIconPinned(): Promise<boolean> {
  try {
    const settings: unknown = await chrome.action.getUserSettings();
    const unpinned =
      typeof settings === 'object' &&
      settings !== null &&
      'isOnToolbar' in settings &&
      settings.isOnToolbar === false;
    return !unpinned;
  } catch {
    return true;
  }
}

/**
 * Call `listener` when the user pins or unpins the toolbar icon. Chrome before 130 has no event
 * for it, hence the `?.`: there the answer is only read again the next time something asks.
 */
export function onToolbarIconPinChange(listener: () => void): void {
  chrome.action.onUserSettingsChanged?.addListener(() => {
    listener();
  });
}

/**
 * The toolbar icon's badge while filtering is snoozed: "zz" on the popup's snoozed sky blue
 * (`--status-snoozed` in theme.css). Chrome draws the badge outside any page, so it can't follow
 * the light or dark theme; it takes the light theme's shade, which white text reads clearly on.
 */
export const SNOOZE_BADGE = { text: 'zz', color: '#007bad', textColor: '#ffffff' } as const;

/**
 * Mark the toolbar icon while filtering is snoozed: a badge, and a tooltip that says when the
 * snooze ends, like "Snoozed until 3:45 PM". Otherwise a snooze shows only in the popup and
 * Settings, and one with no end is easy to forget. Without a snooze, the icon is left as the
 * manifest sets it: no badge, and the extension's name as the tooltip.
 */
export async function showSnoozeOnToolbarIcon(
  snooze: SnoozeState,
  now = Date.now()
): Promise<void> {
  const name = chrome.runtime.getManifest().name;
  if (!isSnoozeActive(snooze, now)) {
    await Promise.all([
      chrome.action.setBadgeText({ text: '' }),
      chrome.action.setTitle({ title: name }),
    ]);
    return;
  }

  await Promise.all([
    chrome.action.setBadgeBackgroundColor({ color: SNOOZE_BADGE.color }),
    chrome.action.setBadgeTextColor({ color: SNOOZE_BADGE.textColor }),
    chrome.action.setBadgeText({ text: SNOOZE_BADGE.text }),
    chrome.action.setTitle({ title: `${name} · Snoozed ${formatSnoozeEnd(snooze, now)}` }),
  ]);
}
