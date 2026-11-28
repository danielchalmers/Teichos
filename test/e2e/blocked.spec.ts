import { test, expect } from './fixtures';
import {
  captureScreenshot,
  createStorageData,
  defaultGroup,
  expectAllowed,
  expectBlocked,
  expectOnBlockedPage,
  mockAllowedPage,
  readStorage,
  seedStorage,
  showBlockPageDetails,
  waitForOptionsReady,
} from './helpers';
import { PAGES } from '../../src/shared/constants';
import { formatUntil } from '../../src/shared/utils/schedules';

const PREVIEW_NOTE = 'Preview with sample data.';

test('go back steps back in history so forward returns to the block page', async ({
  context,
  extensionPage,
  page,
}, testInfo) => {
  const blockedUrl = 'https://blocked.example.invalid/focus';
  const allowedUrl = 'https://allowed.example.test/landing';

  await context.route(allowedUrl, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><title>Allowed</title><main>Allowed page <a href="${blockedUrl}">Open blocked page</a></main>`,
    });
  });

  await page.goto(extensionPage(PAGES.OPTIONS));
  await seedStorage(
    page,
    createStorageData({
      filters: [
        {
          id: 'blocked-page-filter',
          pattern: 'blocked.example.invalid',
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'contains',
          description: 'Blocked Page',
        },
      ],
    })
  );
  await page.goto(allowedUrl);
  await page.getByRole('link', { name: 'Open blocked page' }).click();
  await expectOnBlockedPage(page, blockedUrl);
  await captureScreenshot(page, testInfo, 'blocked-page.png');

  await showBlockPageDetails(page);
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect.poll(() => page.url(), { timeout: 15_000 }).toBe(allowedUrl);
  await expect(page.getByText('Allowed page')).toBeVisible();

  // Forward returns to the block page, and Go back leaves it again. The blocked address can commit
  // just before the block page replaces it; Forward then lands there and is blocked afresh, which
  // replaces that navigation.
  await page.goForward().catch(() => undefined);
  await expectOnBlockedPage(page, blockedUrl);
  await showBlockPageDetails(page);
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect.poll(() => page.url(), { timeout: 15_000 }).toBe(allowedUrl);

  // Going back leaves no state behind that would let the next blocked navigation through.
  await page.getByRole('link', { name: 'Open blocked page' }).click();
  await expectOnBlockedPage(page, blockedUrl);
});

test('opens settings from the blocked page', async ({ context, extensionPage, page }) => {
  await page.goto(extensionPage(PAGES.BLOCKED));
  await showBlockPageDetails(page);

  const optionsPagePromise = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Manage filters' }).click();
  const optionsPage = await optionsPagePromise;
  await optionsPage.waitForLoadState();

  await expect(optionsPage.getByRole('heading', { name: 'Teichos' })).toBeVisible();
  await expect.poll(() => new URL(optionsPage.url()).pathname).toBe(`/${PAGES.OPTIONS}`);
});

test('renders the blocked url and responsible filter from block id state', async ({
  extensionPage,
  page,
}) => {
  const targetUrl = 'https://blocked-state.example.test/focus';

  await page.goto(extensionPage(PAGES.OPTIONS));
  await seedStorage(
    page,
    createStorageData({
      filters: [
        {
          id: 'blocked-state-filter',
          pattern: 'blocked-state.example.test',
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'contains',
          description: 'Blocked State',
        },
      ],
      rulesVersion: 1,
    })
  );

  await expectBlocked(page, targetUrl);
  await showBlockPageDetails(page);
  await expect(page.getByLabel('Responsible filter')).toContainText('Blocked State');
  await expect(page.getByLabel('Responsible filter')).toContainText('blocked-state.example.test');
  // With a single filter there are no others to name.
  await expect(page.locator('#other-filters')).toBeHidden();
});

test('shows the message of the group whose filter blocked the page', async ({
  extensionPage,
  page,
}) => {
  const standardMessage = 'This page has been blocked by Teichos based on your filter settings.';
  // 00:00–23:59 includes its end minute, so this group is active whenever the test runs.
  const allDayGroup = {
    id: 'all-day-group',
    name: 'All day',
    schedules: [{ daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '00:00', endTime: '23:59' }],
    is24x7: false,
    enabled: true,
    blockPageMessage: 'Back to work.',
  };
  const plainGroup = { id: 'plain-group', name: 'Plain', schedules: [], is24x7: true };
  const filter = (id: string, groupId: string, expiresAt?: number) => ({
    id,
    pattern: `${id}.example.test`,
    groupId,
    enabled: true,
    matchMode: 'domain' as const,
    ...(expiresAt ? { expiresAt } : {}),
  });

  await page.goto(extensionPage(PAGES.OPTIONS));
  await seedStorage(
    page,
    createStorageData({
      groups: [{ ...defaultGroup, blockPageMessage: 'Not now.' }, allDayGroup, plainGroup],
      filters: [
        filter('work', allDayGroup.id),
        filter('quick', defaultGroup.id, Date.now() + 30 * 60_000),
        filter('plain', plainGroup.id),
      ],
    })
  );
  const message = page.locator('#block-message');

  // The message replaces the standard sentence under the heading, before Learn more.
  await expectBlocked(page, 'https://work.example.test/');
  await expect(message).toHaveText('Back to work.');
  await expect(message).toBeVisible();
  await expect(page.locator('#block-extras')).toBeHidden();

  // A temporary block ignores its group's schedule, but sits in the default group and says its
  // message.
  await expectBlocked(page, 'https://quick.example.test/');
  await expect(message).toHaveText('Not now.');

  // A group with no message keeps the standard sentence, as does the preview's sample group.
  await expectBlocked(page, 'https://plain.example.test/');
  await expect(message).toHaveText(standardMessage);
  await expect(message).toBeVisible();
  await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
  await expect(message).toHaveText(standardMessage);
  await expect(message).toBeVisible();
});

test('names an unnamed filter once, by its pattern', async ({ extensionPage, page }) => {
  await page.goto(extensionPage(PAGES.OPTIONS));
  await seedStorage(
    page,
    createStorageData({
      filters: [
        {
          id: 'unnamed-filter',
          pattern: 'unnamed.example.test',
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'domain',
        },
        {
          id: 'blank-name-filter',
          pattern: 'blank-name.example.test',
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'domain',
          description: '   ',
        },
        {
          id: 'named-filter',
          pattern: 'named.example.test',
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'domain',
          description: 'Named',
        },
      ],
      rulesVersion: 1,
    })
  );

  // The pattern has its own row, so a Filter row would only repeat it.
  const details = page.getByLabel('Responsible filter');
  const terms = details.locator('dt:visible');
  for (const host of ['unnamed.example.test', 'blank-name.example.test']) {
    await expectBlocked(page, `https://${host}/focus`);
    await showBlockPageDetails(page);
    await expect(terms).toHaveText(['Pattern', 'Match', 'Group', 'Schedule']);
    await expect(page.locator('#responsible-filter-pattern')).toHaveText(host);
    await expect(details.getByText(host, { exact: true })).toHaveCount(1);
  }

  await expectBlocked(page, 'https://named.example.test/focus');
  await showBlockPageDetails(page);
  await expect(terms).toHaveText(['Filter', 'Pattern', 'Match', 'Group', 'Schedule']);
  await expect(page.locator('#responsible-filter-name')).toHaveText('Named');
});

test('says when a temporary block ends instead of only the group schedule', async ({
  extensionPage,
  page,
}) => {
  const expiresAt = Date.now() + 30 * 60_000;
  // 00:00–23:59 includes its end minute, so this group is active whenever the test runs.
  const allDayGroup = {
    id: 'all-day-group',
    name: 'All day',
    schedules: [
      { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '00:00', endTime: '23:59' },
      { daysOfWeek: [1, 2, 3, 4, 5], startTime: '09:00', endTime: '17:00' },
    ],
    is24x7: false,
    enabled: true,
  };

  await page.goto(extensionPage(PAGES.OPTIONS));
  await seedStorage(
    page,
    createStorageData({
      groups: [defaultGroup, allDayGroup],
      filters: [
        {
          id: 'quick-block-filter',
          pattern: 'quick-block.example.test',
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'contains',
          expiresAt,
        },
        {
          id: 'timed-block-filter',
          pattern: 'timed-block.example.test',
          groupId: allDayGroup.id,
          enabled: true,
          matchMode: 'contains',
          expiresAt,
        },
      ],
    })
  );
  // Format the expected end time the way the block page does, in the browser's own locale.
  const locale = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().locale);
  const until = (): string => formatUntil(expiresAt, Date.now(), locale);

  // A quick block lands in the 24/7 group, where "Always active" alone would read as permanent.
  await expectBlocked(page, 'https://quick-block.example.test/focus');
  await expect(page.getByText(PREVIEW_NOTE)).toBeHidden();
  await showBlockPageDetails(page);
  await expect(page.locator('#responsible-filter-group')).toHaveText(defaultGroup.name);
  await expect(page.locator('#responsible-filter-schedule')).toHaveText(`Temporary · ${until()}`);
  await expect(page.getByRole('button', { name: 'Continue anyway' })).toBeEnabled();

  // In a scheduled group the schedule stays, followed by when the temporary filter ends.
  await page.setViewportSize({ width: 375, height: 812 });
  await expectBlocked(page, 'https://timed-block.example.test/focus');
  await showBlockPageDetails(page);
  const schedule = page.locator('#responsible-filter-schedule');
  await expect(schedule).toHaveText(
    `Daily 12:00 AM – 11:59 PM; Mon–Fri 9:00 AM – 5:00 PM · ${until()}`
  );
  // On a narrow screen the text wraps between schedules, never inside a range like
  // 9:00 AM – 5:00 PM.
  const partLineCounts = await schedule
    .locator('.schedule-part')
    .evaluateAll((parts) =>
      parts.map((part) =>
        Math.round(
          part.getBoundingClientRect().height / parseFloat(getComputedStyle(part).lineHeight)
        )
      )
    );
  expect(partLineCounts).toEqual([1, 1, 1]);
});

test('Continue anyway bypasses the filter for the rest of that tab only', async ({
  context,
  extensionPage,
  page,
}) => {
  const targetUrl = 'https://bypass.example.test/bypass-focus';
  await mockAllowedPage(page, targetUrl, 'Bypass allowed');

  await page.goto(extensionPage(PAGES.OPTIONS));
  await seedStorage(
    page,
    createStorageData({
      filters: [
        {
          id: 'bypass-filter',
          pattern: 'bypass.example.test/bypass',
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'contains',
          description: 'Bypass Filter',
        },
      ],
    })
  );

  await expectBlocked(page, targetUrl);
  await showBlockPageDetails(page);
  await expect(page.getByRole('button', { name: 'Continue anyway' })).toBeVisible();

  await page.getByRole('button', { name: 'Continue anyway' }).click();
  await expect(page).toHaveURL(targetUrl);
  await expect(page.getByText('Bypass allowed')).toBeVisible();
  await expectAllowed(page, targetUrl);

  // The bypass covers every page the filter blocks in this tab, but not other tabs.
  const otherUrl = 'https://bypass.example.test/bypass-other';
  await mockAllowedPage(page, otherUrl, 'Other bypassed page');
  await expectAllowed(page, otherUrl);
  await expect(page.getByText('Other bypassed page')).toBeVisible();
  const otherTab = await context.newPage();
  await otherTab.goto('https://bypass.example.test/');
  await expectBlocked(otherTab, targetUrl);
});

test('Continue anyway passes every filter that blocks the page in one step', async ({
  extensionPage,
  page,
}) => {
  const targetUrl = 'https://overlap.example.test/org/repo/pulls';
  await mockAllowedPage(page, targetUrl, 'Overlap allowed');

  await page.goto(extensionPage(PAGES.OPTIONS));
  await seedStorage(
    page,
    createStorageData({
      filters: [
        {
          id: 'overlap-broad',
          pattern: 'overlap.example.test',
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'contains',
          description: 'Overlap',
        },
        {
          id: 'overlap-exact',
          pattern: targetUrl,
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'exact',
        },
      ],
    })
  );

  await expectBlocked(page, targetUrl);
  await showBlockPageDetails(page);
  await expect(page.locator('#responsible-filter-name')).toHaveText('Overlap');
  await expect(page.locator('#other-filters')).toBeVisible();
  await expect(page.locator('#other-filters-list')).toHaveText(targetUrl);

  await page.getByRole('button', { name: 'Continue anyway' }).click();
  await expect(page).toHaveURL(targetUrl);
  await expect(page.getByText('Overlap allowed')).toBeVisible();
  await expectAllowed(page, targetUrl);
});

test('renders a sample block in preview mode', async ({ extensionPage, page }) => {
  await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
  await expect(page.getByRole('heading', { name: 'Page blocked' })).toBeVisible();
  await expect(page.getByLabel('Blocked URL')).toHaveText('https://www.example.com/');
  await showBlockPageDetails(page);
  await expect(page.getByLabel('Responsible filter')).toContainText('Example filter');
  await expect(page.getByLabel('Responsible filter')).toContainText('example.com');
  await expect(page.getByLabel('Responsible filter')).toContainText('Example group');
  await expect(page.locator('#responsible-filter-match')).toHaveText('Domain');
  await expect(page.locator('#responsible-filter-schedule')).toHaveText('Always active');
  await expect(page.locator('#continue')).toBeVisible();
});

test('hides details and actions behind the Learn more link by default', async ({
  extensionPage,
  page,
}) => {
  await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
  const heading = page.getByRole('heading', { name: 'Page blocked' });
  await expect(heading).toBeVisible();
  const headingBox = await heading.boundingBox();
  expect(headingBox).not.toBeNull();

  const learnMore = page.getByRole('button', { name: 'Learn more' });
  await expect(learnMore).toBeVisible();
  await expect(page.getByLabel('Blocked URL')).toBeHidden();
  await expect(page.getByLabel('Responsible filter')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Go back' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Manage filters' })).toBeHidden();

  await learnMore.click();
  await expect(page.getByLabel('Blocked URL')).toBeVisible();
  await expect(page.getByLabel('Responsible filter')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Manage filters' })).toBeVisible();
  await expect(learnMore).toBeHidden();
  // The button hides itself, so focus moves to the revealed details instead of the body.
  await expect(page.getByRole('group', { name: 'Block details' })).toBeFocused();
  // The page stays centered, so the reveal eases the heading upward rather than only growing down.
  await expect.poll(async () => (await heading.boundingBox())?.y).toBeLessThan(headingBox?.y ?? 0);
  // The copy of the link that fades out in its place is removed once the reveal ends.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  await expect(page.locator('.learn-more-fading')).toHaveCount(0);
});

test('the Learn more link starts fading exactly where it stood, at any display scale', async ({
  extensionPage,
  page,
}) => {
  // Windows display scaling gives fractional pixels, where a copy positioned from rounded
  // offsetTop and offsetWidth sat half a pixel low and could wrap "more" onto a second line.
  const cdp = await page.context().newCDPSession(page);
  for (const deviceScaleFactor of [1, 1.25, 1.5, 1.75]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1100,
      height: 760,
      deviceScaleFactor,
      mobile: false,
    });
    await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
    await expect(page.getByRole('button', { name: 'Learn more' })).toBeVisible();

    const start = await page.evaluate(() => {
      const textBox = (element: Element): { lines: number; top: number; left: number } => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const rects = [...range.getClientRects()];
        return { lines: rects.length, top: rects[0]?.top ?? NaN, left: rects[0]?.left ?? NaN };
      };
      const link = document.getElementById('learn-more');
      if (!link) throw new Error('Learn more is missing');
      const before = textBox(link);
      link.click();
      // Hold the reveal at its first frame, where the copy should cover the link exactly.
      for (const animation of document.getAnimations()) animation.pause();
      const copy = document.querySelector('.learn-more-fading');
      if (!copy) throw new Error('The fading copy is missing');
      const after = textBox(copy);
      return { lines: after.lines, dx: after.left - before.left, dy: after.top - before.top };
    });

    expect(start.lines, `lines at ${String(deviceScaleFactor)}x`).toBe(1);
    expect(Math.abs(start.dx), `dx at ${String(deviceScaleFactor)}x`).toBeLessThan(0.05);
    expect(Math.abs(start.dy), `dy at ${String(deviceScaleFactor)}x`).toBeLessThan(0.05);
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
});

test('opens the details without motion when reduced motion is requested', async ({
  extensionPage,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
  await page.getByRole('button', { name: 'Learn more' }).click();

  await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(page.locator('.learn-more-fading')).toHaveCount(0);
});

test('opens the details without a passing scrollbar, and short windows still scroll', async ({
  extensionPage,
  page,
}) => {
  for (const height of [800, 480]) {
    await page.setViewportSize({ width: 1000, height });
    await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
    const learnMore = page.getByRole('button', { name: 'Learn more' });
    await expect(learnMore).toBeVisible();

    // Sample every frame of the reveal for how far the page could scroll.
    const samplingDone = page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let maxOverflow = 0;
          const sample = (): void => {
            const root = document.documentElement;
            maxOverflow = Math.max(maxOverflow, root.scrollHeight - root.clientHeight);
            const revealed = document.getElementById('block-extras')?.hidden === false;
            if (revealed && document.getAnimations().length === 0) {
              resolve(maxOverflow);
              return;
            }
            requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        })
    );
    await learnMore.click();
    const maxOverflow = await samplingDone;
    const finalOverflow = await page.evaluate(
      () => document.documentElement.scrollHeight - document.documentElement.clientHeight
    );

    // The column glides up into place, which must not briefly make the page scrollable.
    expect(maxOverflow).toBeLessThanOrEqual(finalOverflow);
    if (height === 800) {
      expect(finalOverflow).toBe(0);
    } else {
      expect(finalOverflow).toBeGreaterThan(0);
      const manageFilters = page.getByRole('button', { name: 'Manage filters' });
      await manageFilters.scrollIntoViewIfNeeded();
      await expect(manageFilters).toBeInViewport();
    }
  }
});

test('places the page a little above the middle of the window', async ({ extensionPage, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
  await expect(page.getByRole('heading', { name: 'Page blocked' })).toBeVisible();

  const box = await page.locator('main').boundingBox();
  expect(box).not.toBeNull();
  const spaceAbove = box?.y ?? 0;
  const spaceBelow = 800 - spaceAbove - (box?.height ?? 0);
  // The free space is shared 3:4 above and below rather than the page being anchored to the top.
  expect(spaceAbove / spaceBelow).toBeCloseTo(3 / 4, 1);
});

test('stacks the actions full width on narrow screens, primary first', async ({
  extensionPage,
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
  await showBlockPageDetails(page);

  const actionsBox = await page.locator('#block-extras .actions').boundingBox();
  expect(actionsBox).not.toBeNull();
  let previousBottom = -1;
  for (const name of ['Go back', 'Continue anyway', 'Manage filters']) {
    const box = await page.getByRole('button', { name }).boundingBox();
    expect(box).toMatchObject({ x: actionsBox?.x, width: actionsBox?.width });
    expect(box?.y).toBeGreaterThan(previousBottom);
    previousBottom = (box?.y ?? 0) + (box?.height ?? 0);
  }
});

test('expands details by default when the global setting is enabled', async ({
  extensionPage,
  page,
}) => {
  await page.goto(extensionPage(PAGES.OPTIONS));
  await waitForOptionsReady(page);
  await page.locator('#global-expand-details').check();
  await expect.poll(async () => (await readStorage(page))?.expandBlockPageDetails).toBe(true);

  await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
  await expect(page.getByRole('heading', { name: 'Page blocked' })).toBeVisible();
  await expect(page.getByLabel('Blocked URL')).toBeVisible();
  await expect(page.getByLabel('Responsible filter')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Learn more' })).toBeHidden();
});

test('previews the block page from the options global settings', async ({
  context,
  extensionPage,
  page,
}) => {
  await page.goto(extensionPage(PAGES.OPTIONS));
  await waitForOptionsReady(page);

  const previewPagePromise = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Preview block page' }).click();
  const previewPage = await previewPagePromise;
  await previewPage.waitForLoadState('domcontentloaded');

  await expect.poll(() => new URL(previewPage.url()).pathname).toBe(`/${PAGES.BLOCKED}`);
  await expect(previewPage.getByRole('heading', { name: 'Page blocked' })).toBeVisible();
  await expect(previewPage.getByLabel('Blocked URL')).toHaveText('https://www.example.com/');
  await showBlockPageDetails(previewPage);
  await expect(previewPage.locator('#continue')).toBeVisible();
});

test('labels the preview, keeps Continue anyway inactive, and closes it with Go back', async ({
  context,
  extensionPage,
  page,
}) => {
  await page.goto(extensionPage(PAGES.OPTIONS));
  await waitForOptionsReady(page);
  // Another tab after Settings is where Chrome would land on its own when the preview closes.
  const otherPage = await context.newPage();
  await otherPage.goto('about:blank');
  await page.bringToFront();

  const previewPagePromise = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Preview block page' }).click();
  const previewPage = await previewPagePromise;
  await previewPage.waitForLoadState('domcontentloaded');

  // The note sits outside the collapsed details, so the sample is labelled before Learn more.
  await expect(previewPage.getByText(PREVIEW_NOTE)).toBeVisible();
  await expect(previewPage.locator('#block-extras')).toBeHidden();

  await showBlockPageDetails(previewPage);
  const continueButton = previewPage.getByRole('button', { name: 'Continue anyway' });
  await expect(continueButton).toBeVisible();
  await expect(continueButton).toBeDisabled();
  await expect(continueButton).toHaveAccessibleDescription(PREVIEW_NOTE);

  // The preview has no page to return to, so Go back closes it and leaves Settings open.
  const previewClosed = previewPage.waitForEvent('close');
  await previewPage.getByRole('button', { name: 'Go back' }).click();
  await previewClosed;
  expect(context.pages()).toContain(page);
  await expect(page.getByRole('button', { name: 'Preview block page' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(async () => (await chrome.tabs.getCurrent())?.active))
    .toBe(true);
});

test('Close tab keeps the window open when the block page is its only tab', async ({
  context,
  extensionPage,
  page,
}) => {
  await page.goto(extensionPage(PAGES.OPTIONS));
  // Like Chrome opened from a link to a blocked site: one window, one tab.
  const blockPagePromise = context.waitForEvent('page');
  const windowId = await page.evaluate(async (url) => {
    const window = await chrome.windows.create({ url });
    return window?.id;
  }, extensionPage(PAGES.BLOCKED));
  const blockPage = await blockPagePromise;
  await expect(blockPage.getByRole('heading', { name: 'Page blocked' })).toBeVisible();

  await showBlockPageDetails(blockPage);
  const closed = blockPage.waitForEvent('close');
  await blockPage.getByRole('button', { name: 'Close tab' }).click();
  await closed;

  // The window stays, with a New Tab page in place of the block page.
  const remaining = await page.evaluate(async (id) => {
    const tabs = await chrome.tabs.query({ windowId: id });
    return tabs.map((tab) => tab.pendingUrl ?? tab.url);
  }, windowId);
  expect(remaining).toHaveLength(1);
  expect(remaining[0]).not.toContain(PAGES.BLOCKED);
});

test('names the blocked site in the tab title', async ({ context, extensionPage, page }) => {
  await page.goto(extensionPage(PAGES.OPTIONS));
  await seedStorage(
    page,
    createStorageData({
      filters: [
        {
          id: 'title-filter',
          pattern: 'titled.example.invalid',
          groupId: defaultGroup.id,
          enabled: true,
          matchMode: 'domain',
        },
      ],
    })
  );

  // The site only, without "www." or the rest of the address, and first so a narrow tab keeps it.
  await expectBlocked(page, 'https://www.titled.example.invalid/watch?v=private#part');
  await expect(page).toHaveTitle('titled.example.invalid blocked · Teichos');

  await expectBlocked(page, 'https://news.titled.example.invalid:8443/');
  await expect(page).toHaveTitle('news.titled.example.invalid blocked · Teichos');

  // The preview names its sample site, as a real block would.
  await page.goto(`${extensionPage(PAGES.BLOCKED)}?preview=1`);
  await expect(page).toHaveTitle('example.com blocked · Teichos');

  // With no block state there is no site to name. A new tab, as this one has a block on record.
  const strayPage = await context.newPage();
  await strayPage.goto(extensionPage(PAGES.BLOCKED));
  await expect(strayPage.getByLabel('Blocked URL')).toHaveText('Block details unavailable');
  await expect(strayPage).toHaveTitle('Blocked · Teichos');
});

test('handles missing or stale block ids safely and still goes back', async ({
  extensionPage,
  page,
}) => {
  await page.goto(extensionPage(PAGES.BLOCKED));
  await expect(page.getByLabel('Blocked URL')).toHaveText('Block details unavailable');

  await showBlockPageDetails(page);
  // With no block state there is no filter to describe and no page to continue to.
  await expect(page.getByLabel('Responsible filter')).toBeHidden();
  await expect(page.locator('#continue')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Manage filters' })).toBeVisible();

  const unavailableBlockPage = `${extensionPage(PAGES.BLOCKED)}?url=${encodeURIComponent('https://blocked.example.invalid')}`;
  await page.goto(unavailableBlockPage);
  await expect(page.getByLabel('Blocked URL')).toHaveText('Block details unavailable');

  await page.goto(`${extensionPage(PAGES.BLOCKED)}?blockId=missing-block`);
  await expect(page.getByRole('heading', { name: 'Page blocked' })).toBeVisible();
  await expect(page.getByLabel('Blocked URL')).toHaveText('Block details unavailable');

  // A stale block still steps back through the tab's history, though nothing was recorded for it.
  await showBlockPageDetails(page);
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect.poll(() => page.url()).toBe(unavailableBlockPage);
});

test('a block page restored after a browser restart works again', async ({
  context,
  extensionPage,
  page,
}) => {
  const blockedUrl = 'https://restored.example.invalid/focus';
  const blockingData = createStorageData({
    filters: [
      {
        id: 'restored-filter',
        pattern: 'restored.example.invalid',
        groupId: defaultGroup.id,
        enabled: true,
        matchMode: 'domain',
        description: 'Restored',
      },
    ],
  });
  const optionsPage = await context.newPage();
  await optionsPage.goto(extensionPage(PAGES.OPTIONS));
  await seedStorage(optionsPage, blockingData);
  await expectBlocked(page, blockedUrl);

  // A restart clears session storage, where the block is recorded, and the restored tab reopens
  // the block page it was showing.
  await optionsPage.evaluate(() => chrome.storage.session.clear());
  await page.reload();
  await expectOnBlockedPage(page, blockedUrl);
  await expect(page).toHaveTitle('restored.example.invalid blocked · Teichos');
  await showBlockPageDetails(page);
  await expect(page.getByLabel('Responsible filter')).toContainText('Restored');
  await expect(page.locator('#continue')).toBeVisible();

  // The block is on record again, so the tab is released when it ends.
  await seedStorage(optionsPage, createStorageData());
  await expect.poll(() => page.url()).toBe(blockedUrl);

  // A block that ended while the browser was closed releases the tab as soon as it is restored.
  await seedStorage(optionsPage, blockingData);
  await expectBlocked(page, blockedUrl);
  await optionsPage.evaluate(() => chrome.storage.session.clear());
  await seedStorage(optionsPage, createStorageData());
  await page.reload().catch(() => undefined);
  await expect.poll(() => page.url()).toBe(blockedUrl);
});

test('offers Close tab when the block page is the first page in its tab', async ({
  context,
  extensionPage,
  page,
}) => {
  await page.goto(extensionPage(PAGES.OPTIONS));
  // Opened the way a link opens a blocked site in a new tab: the block page is the only entry.
  const blockPagePromise = context.waitForEvent('page');
  await page.evaluate(async (url) => {
    const opener = await chrome.tabs.getCurrent();
    await chrome.tabs.create({ url, ...(opener?.id ? { openerTabId: opener.id } : {}) });
  }, extensionPage(PAGES.BLOCKED));
  const blockPage = await blockPagePromise;
  await expect(blockPage.getByRole('heading', { name: 'Page blocked' })).toBeVisible();

  await showBlockPageDetails(blockPage);
  await expect(blockPage.getByRole('button', { name: 'Go back' })).toHaveCount(0);
  const closed = blockPage.waitForEvent('close');
  await blockPage.getByRole('button', { name: 'Close tab' }).click();
  await closed;
  // Closing returns to the tab that opened it.
  await expect
    .poll(() => page.evaluate(async () => (await chrome.tabs.getCurrent())?.active))
    .toBe(true);
});
