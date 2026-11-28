import { describe, expect, it, vi } from 'vitest';

import {
  isToolbarIconPinned,
  onToolbarIconPinChange,
  showSnoozeOnToolbarIcon,
  SNOOZE_BADGE,
} from '../../../src/shared/api/action';
import { formatUntil } from '../../../src/shared/utils/schedules';
import { getChromeMock } from '../../fixtures/chrome-mocks';

const NAME = 'Teichos: Website Blocker';
const NOW = new Date('2025-01-15T10:30:00Z').getTime();

describe('shared/api/action', () => {
  it.each([
    { isOnToolbar: true, pinned: true },
    { isOnToolbar: false, pinned: false },
  ])('reports isOnToolbar $isOnToolbar as pinned $pinned', async ({ isOnToolbar, pinned }) => {
    getChromeMock().action.getUserSettings.mockResolvedValue({ isOnToolbar });

    await expect(isToolbarIconPinned()).resolves.toBe(pinned);
  });

  it.each([
    { label: 'nothing', settings: undefined },
    { label: 'no isOnToolbar', settings: {} },
    { label: 'an isOnToolbar that is not a boolean', settings: { isOnToolbar: 'no' } },
  ])('counts $label from Chrome as pinned, so nothing asks for a pin', async ({ settings }) => {
    getChromeMock().action.getUserSettings.mockResolvedValue(settings);

    await expect(isToolbarIconPinned()).resolves.toBe(true);
  });

  it('counts a failed read as pinned', async () => {
    getChromeMock().action.getUserSettings.mockRejectedValue(new Error('no action'));

    await expect(isToolbarIconPinned()).resolves.toBe(true);
  });

  it('calls the listener when the pin changes', () => {
    const listener = vi.fn();

    onToolbarIconPinChange(listener);
    getChromeMock().action.onUserSettingsChanged.addListener.mock.calls[0]?.[0]({
      isOnToolbar: true,
    });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does without the pin event on a Chrome that has none', () => {
    const { action } = getChromeMock();
    const { onUserSettingsChanged } = action;
    Reflect.deleteProperty(action, 'onUserSettingsChanged');

    try {
      expect(() => onToolbarIconPinChange(vi.fn())).not.toThrow();
    } finally {
      action.onUserSettingsChanged = onUserSettingsChanged;
    }
  });

  it('marks the toolbar icon with a badge and the end of a snooze', async () => {
    const { action } = getChromeMock();
    const until = NOW + 45 * 60_000;

    await showSnoozeOnToolbarIcon({ active: true, until }, NOW);

    expect(action.setBadgeText).toHaveBeenCalledWith({ text: 'zz' });
    expect(action.setBadgeBackgroundColor).toHaveBeenCalledWith({ color: SNOOZE_BADGE.color });
    expect(action.setBadgeTextColor).toHaveBeenCalledWith({ color: SNOOZE_BADGE.textColor });
    expect(action.setTitle).toHaveBeenCalledWith({
      title: `${NAME} · Snoozed ${formatUntil(until, NOW)}`,
    });
  });

  it('says a snooze with no end lasts until it is resumed', async () => {
    const { action } = getChromeMock();

    await showSnoozeOnToolbarIcon({ active: true }, NOW);

    expect(action.setBadgeText).toHaveBeenCalledWith({ text: 'zz' });
    expect(action.setTitle).toHaveBeenCalledWith({
      title: `${NAME} · Snoozed until you resume it`,
    });
  });

  it.each([
    { label: 'no snooze', snooze: { active: false } },
    { label: 'a snooze that has run out', snooze: { active: true, until: NOW - 1 } },
  ])('restores the plain toolbar icon for $label', async ({ snooze }) => {
    const { action } = getChromeMock();

    await showSnoozeOnToolbarIcon(snooze, NOW);

    expect(action.setBadgeText).toHaveBeenCalledWith({ text: '' });
    expect(action.setTitle).toHaveBeenCalledWith({ title: NAME });
    expect(action.setBadgeBackgroundColor).not.toHaveBeenCalled();
  });
});
