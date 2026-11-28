/**
 * Chrome API mocks for testing
 */

import { vi } from 'vitest';

interface MockStorage {
  _data: Map<string, unknown>;
  _reset: () => void;
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

interface ChromeMock {
  storage: {
    sync: MockStorage;
    local: MockStorage;
    session: MockStorage;
    onChanged: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
  };
  alarms: {
    create: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
    onAlarm: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
  };
  tabs: {
    update: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    goBack: ReturnType<typeof vi.fn>;
    onUpdated: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
    onRemoved: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
    onReplaced: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
  };
  webNavigation: {
    onBeforeNavigate: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
    onHistoryStateUpdated: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
    onReferenceFragmentUpdated: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
    onCommitted: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
  };
  runtime: {
    id: string;
    lastError?: { message: string };
    getURL: ReturnType<typeof vi.fn>;
    getManifest: ReturnType<typeof vi.fn>;
    openOptionsPage: ReturnType<typeof vi.fn>;
    sendMessage: ReturnType<typeof vi.fn>;
    onMessage: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
    onInstalled: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
    onStartup: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
  };
  extension: {
    inIncognitoContext: boolean;
  };
  action: {
    getUserSettings: ReturnType<typeof vi.fn>;
    setBadgeText: ReturnType<typeof vi.fn>;
    setBadgeBackgroundColor: ReturnType<typeof vi.fn>;
    setBadgeTextColor: ReturnType<typeof vi.fn>;
    setTitle: ReturnType<typeof vi.fn>;
    onUserSettingsChanged: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
  };
}

export function createMockTab(overrides: Partial<chrome.tabs.Tab> = {}): chrome.tabs.Tab {
  return {
    active: false,
    audible: false,
    autoDiscardable: true,
    discarded: false,
    frozen: false,
    groupId: -1,
    highlighted: false,
    id: 1,
    incognito: false,
    index: 0,
    lastAccessed: Date.now(),
    mutedInfo: { muted: false },
    pinned: false,
    selected: false,
    status: 'complete',
    title: 'Test tab',
    url: 'https://example.com',
    windowId: 1,
    ...overrides,
  };
}

function createMockStorage(): MockStorage {
  const data = new Map<string, unknown>();

  return {
    _data: data,
    _reset: () => data.clear(),
    get: vi.fn((keys: string | string[] | null) => {
      const result: Record<string, unknown> = {};
      const keyArray = keys === null ? [...data.keys()] : Array.isArray(keys) ? keys : [keys];
      keyArray.forEach((key) => {
        if (data.has(key)) {
          result[key] = data.get(key);
        }
      });
      return Promise.resolve(result);
    }),
    set: vi.fn((items: Record<string, unknown>) => {
      Object.entries(items).forEach(([key, value]) => {
        data.set(key, value);
      });
      return Promise.resolve();
    }),
    remove: vi.fn((keys: string | string[]) => {
      const keyArray = Array.isArray(keys) ? keys : [keys];
      keyArray.forEach((key) => {
        data.delete(key);
      });
      return Promise.resolve();
    }),
  };
}

export function createChromeMock(): ChromeMock {
  return {
    storage: {
      sync: createMockStorage(),
      local: createMockStorage(),
      session: createMockStorage(),
      onChanged: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    alarms: {
      create: vi.fn(),
      clear: vi.fn(() => Promise.resolve(true)),
      onAlarm: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    tabs: {
      update: vi.fn(
        (
          tabId: number,
          updateProps: chrome.tabs.UpdateProperties,
          callback?: (tab: chrome.tabs.Tab) => void
        ) => {
          callback?.(createMockTab({ id: tabId, ...updateProps }));
        }
      ),
      query: vi.fn((_: chrome.tabs.QueryInfo, callback?: (tabs: chrome.tabs.Tab[]) => void) => {
        callback?.([]);
      }),
      get: vi.fn((tabId: number, callback?: (tab: chrome.tabs.Tab) => void) => {
        callback?.(createMockTab({ id: tabId }));
      }),
      create: vi.fn(
        (createProps: chrome.tabs.CreateProperties, callback?: (tab: chrome.tabs.Tab) => void) => {
          callback?.(createMockTab(createProps));
        }
      ),
      remove: vi.fn((_: number | number[], callback?: () => void) => {
        callback?.();
      }),
      goBack: vi.fn((_: number, callback?: () => void) => {
        callback?.();
      }),
      onUpdated: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onRemoved: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onReplaced: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    webNavigation: {
      onBeforeNavigate: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onHistoryStateUpdated: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onReferenceFragmentUpdated: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onCommitted: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    runtime: {
      id: 'test-extension-id',
      lastError: undefined,
      getURL: vi.fn((path: string) => `chrome-extension://test-extension-id/${path}`),
      getManifest: vi.fn(() => ({ name: 'Teichos: Website Blocker' })),
      openOptionsPage: vi.fn((callback?: () => void) => {
        callback?.();
      }),
      sendMessage: vi.fn(() => Promise.resolve(undefined)),
      onMessage: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onInstalled: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onStartup: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    extension: {
      inIncognitoContext: false,
    },
    action: {
      getUserSettings: vi.fn(() => Promise.resolve({ isOnToolbar: false })),
      setBadgeText: vi.fn(() => Promise.resolve()),
      setBadgeBackgroundColor: vi.fn(() => Promise.resolve()),
      setBadgeTextColor: vi.fn(() => Promise.resolve()),
      setTitle: vi.fn(() => Promise.resolve()),
      onUserSettingsChanged: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
  };
}

export function getChromeMock(): ChromeMock {
  return globalThis.chrome as unknown as ChromeMock;
}
