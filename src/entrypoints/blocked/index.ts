/**
 * Blocked Page Entry Point
 * Displays information about the blocked URL and provides navigation options
 */

import { sendExtensionMessage } from '../../shared/api/messaging';
import { openOptionsPage } from '../../shared/api/runtime';
import { loadData } from '../../shared/api/storage';
import { createTab, queryTabs, removeTabs, updateTab } from '../../shared/api/tabs';
import {
  MessageType,
  type BlockedFilterSnapshot,
  type BlockedPageState,
  type FilterMatchMode,
  type GetBlockedPageStateResponse,
} from '../../shared/types';
import { getElementByIdOrNull } from '../../shared/utils/dom';
import {
  formatGroupScheduleSummary,
  formatScheduleSummary,
  formatUntil,
} from '../../shared/utils/schedules';

interface BlockedPageViewModel {
  readonly targetUrl: string;
  readonly state?: BlockedPageState;
}

/**
 * Initialize blocked page
 */
async function init(): Promise<void> {
  const goBackButton = getElementByIdOrNull<HTMLButtonElement>('go-back');
  // With nothing to go back to, Go back would do nothing; offer to close the tab instead, as
  // uBlock Origin's block page does. History length is known at once, so this is set before the
  // details can be opened. The preview keeps the label of the page it previews.
  if (goBackButton && !isPreviewMode() && !hasEarlierEntry()) {
    goBackButton.textContent = 'Close tab';
  }
  goBackButton?.addEventListener('click', () => {
    void handleGoBack().catch((error: unknown) => {
      console.error('Failed to navigate back:', error);
    });
  });

  const continueButton = getElementByIdOrNull('continue');
  continueButton?.addEventListener('click', () => {
    void handleContinue().catch((error: unknown) => {
      console.error('Failed to continue past block:', error);
    });
  });

  const learnMoreButton = getElementByIdOrNull('learn-more');
  learnMoreButton?.addEventListener('click', () => {
    revealExtras();
    // The button hides itself, so move focus to what it revealed rather than losing it.
    getElementByIdOrNull('block-extras')?.focus({ preventScroll: true });
  });

  // Set up options button
  const openOptionsButton = getElementByIdOrNull('open-options');
  openOptionsButton?.addEventListener('click', () => {
    openOptionsPage().catch((error: unknown) => {
      console.error('Failed to open options page:', error);
    });
  });

  await renderPage();
}

/**
 * The page renders once from the snapshot captured at the time of the block and never reacts to
 * later settings changes; if the block ends, the background redirects this tab to the target.
 */
async function renderPage(): Promise<void> {
  const state = await getBlockedPageState();
  renderMessage(state);
  renderTitle(state);
  renderPreviewNote();
  renderBlockedUrl(state);
  renderResponsibleFilter(state);
  renderActions(state);
  await renderExtrasExpansion();
}

/**
 * Details and action buttons stay collapsed behind the "Learn more" link unless the global
 * "expand details by default" setting is enabled. The page starts collapsed, so the setting only
 * ever expands it; a Learn more click made before the setting loads is never undone.
 */
async function renderExtrasExpansion(): Promise<void> {
  let expandByDefault = false;
  try {
    const data = await loadData();
    expandByDefault = data.expandBlockPageDetails === true;
  } catch (error: unknown) {
    console.warn('[Teichos] Failed to load block page display settings:', error);
  }

  if (expandByDefault) {
    setExtrasExpanded(true);
  }
}

/**
 * Opens the details from a Learn more click; details expanded by default by the setting appear at
 * once instead. The page is laid out at full size straight away and then animated from where it
 * was: the centered column glides up by the distance it moved, the link fades out in place and the
 * details fade in while rising a few pixels, so nothing grows or is clipped on the way.
 */
function revealExtras(): void {
  const container = document.querySelector<HTMLElement>('main.container');
  const extras = getElementByIdOrNull<HTMLElement>('block-extras');
  const learnMoreButton = getElementByIdOrNull<HTMLButtonElement>('learn-more');
  if (
    !container ||
    !extras ||
    !learnMoreButton ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    setExtrasExpanded(true);
    return;
  }

  const startTop = container.getBoundingClientRect().top;
  const fadingLink = createFadingLink(learnMoreButton, container);
  setExtrasExpanded(true);
  container.append(fadingLink);
  const shift = startTop - container.getBoundingClientRect().top;

  const easing = getComputedStyle(document.documentElement).getPropertyValue('--ease').trim();
  if (Math.abs(shift) > 0.5) {
    container.animate([{ transform: `translateY(${String(shift)}px)` }, { transform: 'none' }], {
      duration: 380,
      easing,
    });
  }
  extras.animate(
    [
      { opacity: 0, transform: 'translateY(12px)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 360, delay: 60, easing, fill: 'backwards' }
  );
  const fade = fadingLink.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.96)' }], {
    duration: 140,
    easing,
    fill: 'forwards',
  });
  fade.onfinish = (): void => {
    fadingLink.remove();
  };
  fade.oncancel = fade.onfinish;
}

/**
 * A decorative copy of the Learn more link, pinned where the link sits in the container, that
 * fades out on top of the details once the real link is hidden. It is placed from the link's
 * exact box: offsetTop and offsetWidth round to whole pixels, which sat the copy half a pixel low
 * and made it narrower than its text, so "more" wrapped onto a second line as it faded.
 */
function createFadingLink(learnMoreButton: HTMLButtonElement, container: HTMLElement): HTMLElement {
  const linkBox = learnMoreButton.getBoundingClientRect();
  const containerBox = container.getBoundingClientRect();
  const copy = document.createElement('span');
  copy.className = 'text-link learn-more-fading';
  copy.textContent = learnMoreButton.textContent.trim();
  copy.setAttribute('aria-hidden', 'true');
  copy.style.top = `${String(linkBox.top - containerBox.top - container.clientTop)}px`;
  copy.style.left = `${String(linkBox.left - containerBox.left - container.clientLeft)}px`;
  copy.style.width = `${String(linkBox.width)}px`;
  return copy;
}

function setExtrasExpanded(expanded: boolean): void {
  const extras = getElementByIdOrNull<HTMLElement>('block-extras');
  if (extras) {
    extras.hidden = !expanded;
  }

  const learnMoreButton = getElementByIdOrNull<HTMLButtonElement>('learn-more');
  if (learnMoreButton) {
    learnMoreButton.hidden = expanded;
    learnMoreButton.setAttribute('aria-expanded', String(expanded));
  }
}

async function getBlockedPageState(): Promise<BlockedPageViewModel> {
  if (isPreviewMode()) {
    return getSampleBlockedPageState();
  }

  try {
    const blockId = getBlockedPageBlockId();
    const rememberedTargetUrl = getRememberedTargetUrl();
    const response = await sendExtensionMessage({
      type: MessageType.GET_BLOCKED_PAGE_STATE,
      ...(blockId ? { blockId } : {}),
      ...(rememberedTargetUrl ? { targetUrl: rememberedTargetUrl } : {}),
    });

    if (!isBlockedPageStateResponse(response)) {
      return getUnavailableBlockedPageState();
    }

    if (response.status === 'blocked') {
      rememberTargetUrl(response.state.targetUrl);
      return {
        targetUrl: response.state.targetUrl,
        state: response.state,
      };
    }
  } catch (error: unknown) {
    console.warn('[Teichos] Failed to load blocked tab state:', error);
  }

  return getUnavailableBlockedPageState();
}

function getBlockedPageBlockId(): string | undefined {
  const blockId = new URLSearchParams(window.location.search).get('blockId');
  if (blockId === null) {
    return undefined;
  }

  const trimmedBlockId = blockId.trim();
  if (trimmedBlockId.length === 0) {
    return undefined;
  }

  return trimmedBlockId;
}

/**
 * Keep the blocked address in this page's own history entry. The block itself lives in session
 * storage, which is cleared when the browser closes, while a restored tab reopens this page; the
 * entry's state comes back with it and lets the background bring the block back. It is kept here
 * rather than in the page's address or in stored settings because history state stays on this
 * device, is never synced, and goes when the tab does.
 */
function rememberTargetUrl(targetUrl: string): void {
  if (getRememberedTargetUrl() !== targetUrl) {
    window.history.replaceState({ targetUrl }, '');
  }
}

function getRememberedTargetUrl(): string | undefined {
  const state: unknown = window.history.state;
  return typeof state === 'object' &&
    state !== null &&
    'targetUrl' in state &&
    typeof state.targetUrl === 'string'
    ? state.targetUrl
    : undefined;
}

function getUnavailableBlockedPageState(): BlockedPageViewModel {
  return { targetUrl: 'Block details unavailable' };
}

/**
 * Whether the page was opened as a preview via the `preview` query param rather than a real block.
 */
function isPreviewMode(): boolean {
  return new URLSearchParams(window.location.search).get('preview') !== null;
}

/**
 * Build a representative sample block so users can preview the page from the options screen
 * without needing to actually trigger a block.
 */
function getSampleBlockedPageState(): BlockedPageViewModel {
  const targetUrl = 'https://www.example.com/';
  return {
    targetUrl,
    state: {
      blockId: 'preview',
      tabId: -1,
      targetUrl,
      blockedBy: { filterId: 'preview-filter', groupId: 'preview-group' },
      blockedAt: 0,
      filter: {
        id: 'preview-filter',
        pattern: 'example.com',
        matchMode: 'domain',
        description: 'Example filter',
      },
      group: {
        id: 'preview-group',
        name: 'Example group',
        schedules: [],
        is24x7: true,
        enabled: true,
      },
      effectiveState: {
        filterEnabled: true,
        groupActive: true,
        snoozeActive: false,
      },
    },
  };
}

function isBlockedPageStateResponse(response: unknown): response is GetBlockedPageStateResponse {
  if (!response || typeof response !== 'object' || !('status' in response)) {
    return false;
  }

  if (response.status === 'unavailable') {
    return true;
  }

  return (
    response.status === 'blocked' &&
    'state' in response &&
    typeof response.state === 'object' &&
    response.state !== null &&
    'targetUrl' in response.state &&
    typeof response.state.targetUrl === 'string' &&
    'filter' in response.state &&
    typeof response.state.filter === 'object' &&
    response.state.filter !== null &&
    'pattern' in response.state.filter &&
    typeof response.state.filter.pattern === 'string' &&
    'matchMode' in response.state.filter &&
    isFilterMatchMode(response.state.filter.matchMode)
  );
}

async function handleGoBack(): Promise<void> {
  // A preview has no page to return to, so close it and return to the tab that opened it. A tab
  // that opened straight onto the block page has none either; its button reads Close tab.
  if (isPreviewMode() || !hasEarlierEntry()) {
    await closeThisTab();
    return;
  }

  const response = await sendExtensionMessage({
    type: MessageType.GO_BACK_ACTIVE_TAB,
  });

  if (!response.restored) {
    console.warn('[Teichos] No restorable tab target is available.');
  }
}

/**
 * Whether the tab has a history entry before this page. Session history length counts every
 * entry, so this misses only the rare tab with forward entries and nothing behind.
 */
function hasEarlierEntry(): boolean {
  return window.history.length > 1;
}

async function closeThisTab(): Promise<void> {
  const tab = await chrome.tabs.getCurrent();
  if (typeof tab?.id === 'number') {
    // Return to the tab that opened this one (Settings for a preview, the page whose link opened a
    // blocked site); Chrome may otherwise activate a neighbouring tab.
    if (typeof tab.openerTabId === 'number') {
      // The opener may have been closed since; closing this tab still works without it.
      await updateTab(tab.openerTabId, { active: true }).catch(() => undefined);
    }
    // Closing a window's last tab closes the window, and with it the whole browser when Chrome was
    // opened from a link to a blocked site. Leave a New Tab page in its place instead.
    const windowTabs = await queryTabs({ windowId: tab.windowId });
    if (windowTabs.length <= 1) {
      await createTab({ windowId: tab.windowId, active: true });
    }
    await removeTabs([tab.id]);
    return;
  }

  window.close();
}

async function handleContinue(): Promise<void> {
  // The sample block has nothing to bypass. The button is disabled there; this guards stray calls.
  if (isPreviewMode()) {
    return;
  }

  const blockId = getBlockedPageBlockId();
  const response = await sendExtensionMessage({
    type: MessageType.CONTINUE_ACTIVE_TAB,
    ...(blockId ? { blockId } : {}),
  });

  if (!response.continued) {
    console.warn('[Teichos] No bypass is available for this tab.');
  }
}

/**
 * The sentence under the heading: the message of the group whose filter blocked the page, or the
 * standard one. A temporary block sits in the default group, so it shows that group's message.
 * The sentence stays hidden until now, so it never changes in front of the reader.
 */
function renderMessage(state: BlockedPageViewModel): void {
  const messageElement = getElementByIdOrNull('block-message');
  if (!messageElement) {
    return;
  }

  const groupMessage = state.state?.group?.blockPageMessage?.trim();
  if (groupMessage) {
    messageElement.textContent = groupMessage;
  }
  revealMessage();
}

function revealMessage(): void {
  getElementByIdOrNull('block-message')?.removeAttribute('data-pending');
}

/**
 * The preview looks like a real block, so it says it uses sample data. The note sits outside the
 * collapsible details so it shows before Learn more is clicked.
 */
function renderPreviewNote(): void {
  const previewNote = getElementByIdOrNull<HTMLElement>('preview-note');
  if (previewNote) {
    previewNote.hidden = !isPreviewMode();
  }
}

/**
 * Name the blocked site in the tab title, so several blocked tabs can be told apart. The site
 * comes first because a narrow tab keeps only the start of its title. Only the site is named,
 * never the rest of the address, which stays behind Learn more.
 */
function renderTitle(state: BlockedPageViewModel): void {
  const site = state.state ? getSiteName(state.targetUrl) : null;
  if (site) {
    document.title = `${site} blocked · Teichos`;
  }
}

/** A URL's host without a leading "www.", or null when it has none (a file, a malformed URL). */
function getSiteName(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

function renderBlockedUrl(state: BlockedPageViewModel): void {
  const blockedUrlElement = getElementByIdOrNull('blocked-url');
  if (blockedUrlElement) {
    if (state.state) {
      setUrlText(blockedUrlElement, state.targetUrl);
    } else {
      blockedUrlElement.textContent = state.targetUrl;
    }
    // Without block state the slot holds a message rather than an address, so it is not set as code.
    blockedUrlElement.classList.toggle('is-unavailable', !state.state);
  }
}

/**
 * Set a URL as text with a line-break opportunity after each separator (but not inside "//"), so a
 * long address wraps between its parts, e.g. "…/comments/1abc23/" | "whats_your_…", instead of
 * mid-word. The text content is unchanged.
 */
function setUrlText(element: HTMLElement, url: string): void {
  const parts = url.split(/(?<=[/?&=#])(?!\/)/);
  element.replaceChildren(
    ...parts.flatMap((part, index) =>
      index === 0 ? [part] : [document.createElement('wbr'), part]
    )
  );
}

function renderResponsibleFilter(state: BlockedPageViewModel): void {
  const detailSection = getElementByIdOrNull<HTMLElement>('responsible-filter');
  if (!detailSection) {
    return;
  }

  if (!state.state) {
    detailSection.hidden = true;
    return;
  }

  // A filter with no name is known by its pattern, which has its own row, so the name row would
  // only repeat it. Settings lists an unnamed filter the same way, by its pattern alone.
  const name = state.state.filter.description?.trim() ?? '';
  const nameRow = getElementByIdOrNull<HTMLElement>('responsible-filter-name-row');
  if (nameRow) {
    nameRow.hidden = name === '';
  }
  setText('responsible-filter-name', name);
  setText('responsible-filter-pattern', state.state.filter.pattern);
  setText('responsible-filter-match', formatMatchMode(state.state.filter.matchMode));
  setText('responsible-filter-group', state.state.group?.name ?? 'Unknown group');
  renderSchedule(state.state);
  renderOtherFilters(state.state);

  detailSection.hidden = false;
}

/**
 * Other filters that also block the page, one per line. Continue anyway passes them too, so the
 * page names each one rather than letting it be bypassed unseen.
 */
function renderOtherFilters(state: BlockedPageState): void {
  const row = getElementByIdOrNull<HTMLElement>('other-filters');
  const list = getElementByIdOrNull('other-filters-list');
  if (!row || !list) {
    return;
  }

  const otherFilters = state.otherFilters ?? [];
  list.replaceChildren(
    ...otherFilters.map((filter) => {
      const item = document.createElement('span');
      item.className = 'other-filter';
      item.textContent = getFilterDisplayName(filter);
      return item;
    })
  );
  row.hidden = otherFilters.length === 0;
}

/**
 * The group's schedule, plus when the block ends if a temporary filter caused it, e.g.
 * "Temporary · until 3:45 PM". Temporary blocks usually sit in the 24/7 group, where "Always
 * active" alone would read as a permanent block.
 */
function renderSchedule(state: BlockedPageState): void {
  const scheduleElement = getElementByIdOrNull('responsible-filter-schedule');
  if (!scheduleElement) {
    return;
  }

  const { filter, group } = state;
  const expiresAt =
    typeof filter.expiresAt === 'number' && Number.isFinite(filter.expiresAt)
      ? filter.expiresAt
      : undefined;
  const summaries = getScheduleSummaries(group, expiresAt !== undefined);

  // Each part is its own box ending in its separator, so a long schedule wraps between parts
  // rather than inside a range like "9:00 AM – 5:00 PM", and no wrapped line starts with a
  // separator.
  const parts = summaries.map((summary, index) =>
    index < summaries.length - 1 ? `${summary};` : summary
  );
  if (expiresAt !== undefined) {
    parts.push(`${parts.pop() ?? ''} ·`, formatUntil(expiresAt));
  }

  scheduleElement.replaceChildren(
    ...parts.flatMap((part, index) => {
      const partElement = document.createElement('span');
      partElement.className = 'schedule-part';
      partElement.textContent = part;
      return index === 0 ? [partElement] : [' ', partElement];
    })
  );
}

/**
 * One summary per schedule, which joined with "; " is the text of formatGroupScheduleSummary. A
 * temporary filter in the 24/7 group, where quick blocks land, reads "Temporary" instead.
 */
function getScheduleSummaries(group: BlockedPageState['group'], isTemporary: boolean): string[] {
  if (!group || group.is24x7) {
    if (isTemporary) {
      return ['Temporary'];
    }

    return [group ? formatGroupScheduleSummary(group) : 'Unavailable'];
  }

  return group.schedules.length > 0
    ? group.schedules.map((schedule) => formatScheduleSummary(schedule))
    : [formatGroupScheduleSummary(group)];
}

function renderActions(state: BlockedPageViewModel): void {
  const continueButton = getElementByIdOrNull<HTMLButtonElement>('continue');
  if (continueButton) {
    continueButton.hidden = !state.state;
    // The preview keeps the button so its layout matches a real block, but there is nothing to
    // continue to, so it is disabled; the preview note is its description.
    if (isPreviewMode()) {
      continueButton.disabled = true;
      continueButton.setAttribute('aria-describedby', 'preview-note');
    }
  }
}

function setText(elementId: string, value: string): void {
  const element = getElementByIdOrNull(elementId);
  if (element) {
    element.textContent = value;
  }
}

function getFilterDisplayName(filter: BlockedFilterSnapshot): string {
  const name = filter.description?.trim();
  if (typeof name === 'string' && name.length > 0) {
    return name;
  }

  return filter.pattern;
}

function formatMatchMode(matchMode: FilterMatchMode): string {
  if (matchMode === 'domain') {
    return 'Domain';
  }

  if (matchMode === 'regex') {
    return 'Regular expression';
  }

  if (matchMode === 'exact') {
    return 'Exact URL';
  }

  return 'Contains text';
}

function isFilterMatchMode(value: unknown): value is FilterMatchMode {
  return value === 'domain' || value === 'contains' || value === 'exact' || value === 'regex';
}

// Initialize on load
void init().catch((error: unknown) => {
  console.error('Failed to initialize blocked page:', error);
  // Whatever failed, the page still says why it is here.
  revealMessage();
});
