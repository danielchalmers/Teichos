import { describe, expect, it } from 'vitest';
import {
  createDefaultGroup,
  exportData,
  importData,
  parseImportedData,
  serializeDataForExport,
} from '../../../src/shared/api/storage';
import { getSessionSnooze } from '../../../src/shared/api/session';
import type { StorageData } from '../../../src/shared/types';
import { DEFAULT_GROUP_ID, STORAGE_KEY } from '../../../src/shared/types';
import { getChromeMock } from '../../fixtures/chrome-mocks';

function createSampleData(): StorageData {
  return {
    groups: [
      createDefaultGroup(),
      {
        id: 'work-hours',
        name: 'Work Hours',
        is24x7: false,
        enabled: true,
        schedules: [{ daysOfWeek: [1, 2, 3, 4, 5], startTime: '09:00', endTime: '17:00' }],
      },
    ],
    filters: [
      {
        id: 'contains-filter',
        pattern: 'news.example.test',
        groupId: DEFAULT_GROUP_ID,
        enabled: true,
        matchMode: 'contains',
        description: 'News',
      },
      {
        id: 'regex-filter',
        pattern: '^https://work\\.example\\.test/tasks/\\d+$',
        groupId: 'work-hours',
        enabled: true,
        matchMode: 'regex',
      },
    ],
    whitelist: [
      {
        id: 'allow-docs',
        pattern: 'https://work.example.test/docs',
        groupId: 'work-hours',
        enabled: true,
        matchMode: 'exact',
      },
    ],
    snooze: { active: true, until: 1_234_567_890 },
    expandBlockPageDetails: false,
    rulesVersion: 4,
    schemaVersion: 2,
  };
}

describe('storage import/export', () => {
  it('serializes exported data as formatted json', () => {
    const serialized = serializeDataForExport(createSampleData());

    expect(serialized.endsWith('\n')).toBe(true);
    expect(JSON.parse(serialized)).toEqual(createSampleData());
  });

  it('parses valid imports and adds the default group when missing', () => {
    const parsed = parseImportedData(
      JSON.stringify({
        groups: [
          {
            id: 'work-hours',
            name: 'Work Hours',
            is24x7: false,
            schedules: [{ daysOfWeek: [1, 2], startTime: '09:00', endTime: '17:00' }],
          },
        ],
        filters: [
          {
            id: 'work-filter',
            pattern: 'work.example.test',
            groupId: 'work-hours',
            enabled: true,
            matchMode: 'contains',
          },
        ],
        whitelist: [],
      })
    );

    expect(parsed.groups.map((group) => group.id)).toEqual([DEFAULT_GROUP_ID, 'work-hours']);
  });

  it('normalizes legacy whitelist imports', () => {
    const parsed = parseImportedData(
      JSON.stringify({
        filters: [],
        whitelist: [{ id: 'legacy-whitelist', pattern: 'allowed.example.test', enabled: true }],
      })
    );

    expect(parsed).toMatchObject({
      groups: [createDefaultGroup()],
      whitelist: [
        {
          id: 'legacy-whitelist',
          pattern: 'allowed.example.test',
          enabled: true,
          groupId: DEFAULT_GROUP_ID,
          // A file from before domain matching is migrated like synced data.
          matchMode: 'domain',
        },
      ],
      snooze: { active: false },
      rulesVersion: 0,
      schemaVersion: 2,
    });
  });

  it('rejects invalid json imports', () => {
    expect(() => parseImportedData('{')).toThrow('Settings file is not valid JSON.');
  });

  const validFilter = {
    id: 'filter-1',
    pattern: 'news.example.test',
    groupId: DEFAULT_GROUP_ID,
    enabled: true,
    matchMode: 'contains',
  };
  const validException = {
    id: 'exception-1',
    pattern: 'news.example.test/docs',
    groupId: DEFAULT_GROUP_ID,
    enabled: true,
    matchMode: 'contains',
  };
  const scheduledGroup = (schedule: Record<string, unknown>): Record<string, unknown> => ({
    id: 'work-hours',
    name: 'Work Hours',
    is24x7: false,
    schedules: [{ daysOfWeek: [1], startTime: '09:00', endTime: '17:00', ...schedule }],
  });

  it.each([
    { label: 'a json array', file: [], error: 'Settings file must contain a JSON object.' },
    { label: 'json null', file: null, error: 'Settings file must contain a JSON object.' },
    {
      label: 'an object without Teichos collections',
      file: { version: 1 },
      error: 'Settings file does not contain Teichos data.',
    },
    {
      label: 'filters that are not a list',
      file: { filters: { 'filter-1': validFilter } },
      error: 'Settings file contains invalid filters.',
    },
    {
      label: 'a null filter entry',
      file: { filters: [validFilter, null] },
      error: 'Settings file contains invalid filters.',
    },
    {
      // A blank pattern matches every URL, so it would block the whole web.
      label: 'a whitespace-only filter pattern',
      file: { filters: [{ ...validFilter, pattern: '   ' }] },
      error: 'Settings file contains invalid filters.',
    },
    {
      label: 'an unknown match mode',
      file: { filters: [{ ...validFilter, matchMode: 'glob' }] },
      error: 'Settings file contains invalid filters.',
    },
    {
      label: 'a non-numeric temporary filter expiry',
      file: { filters: [{ ...validFilter, expiresAt: 'tomorrow' }] },
      error: 'Settings file contains invalid filters.',
    },
    {
      // A blank exception would disable every filter in its group.
      label: 'a blank exception pattern',
      file: { whitelist: [{ ...validException, pattern: '' }] },
      error: 'Settings file contains invalid exceptions.',
    },
    {
      label: 'an unpadded schedule time',
      file: { groups: [scheduledGroup({ startTime: '9:00' })] },
      error: 'Settings file contains invalid groups.',
    },
    {
      label: 'an out-of-range schedule day',
      file: { groups: [scheduledGroup({ daysOfWeek: [7] })] },
      error: 'Settings file contains invalid groups.',
    },
    {
      label: 'a block page message that is not text',
      file: { groups: [{ ...createDefaultGroup(), blockPageMessage: ['Back to work.'] }] },
      error: 'Settings file contains invalid groups.',
    },
    {
      label: 'a snooze that is not an object',
      file: { filters: [], snooze: 'on' },
      error: 'Settings file contains an invalid snooze state.',
    },
    {
      label: 'a malformed snooze',
      file: { filters: [], snooze: { active: 'yes' } },
      error: 'Settings file contains an invalid snooze state.',
    },
    {
      label: 'a non-numeric rules version',
      file: { filters: [], rulesVersion: '3' },
      error: 'Settings file contains an invalid rules version.',
    },
    {
      label: 'duplicate filter ids',
      file: { filters: [validFilter, { ...validFilter, pattern: 'other.example.test' }] },
      error: 'Imported settings contain duplicate filter ids.',
    },
    {
      label: 'duplicate exception ids',
      file: { whitelist: [validException, { ...validException, pattern: 'other.example.test' }] },
      error: 'Imported settings contain duplicate exception ids.',
    },
    {
      label: 'an invalid regex exception',
      file: { whitelist: [{ ...validException, pattern: '(', matchMode: 'regex' }] },
      error: 'Imported exception "exception-1" has an invalid regex pattern.',
    },
    {
      label: 'a regex filter prone to catastrophic backtracking',
      file: { filters: [{ ...validFilter, pattern: '(a+)+$', matchMode: 'regex' }] },
      error: 'Imported filter "filter-1" has an invalid regex pattern.',
    },
    {
      label: 'an invalid legacy isRegex filter',
      file: { filters: [{ ...validFilter, pattern: '(', matchMode: undefined, isRegex: true }] },
      error: 'Imported filter "filter-1" has an invalid regex pattern.',
    },
    {
      label: 'a domain filter that names a page rather than a site',
      file: { filters: [{ ...validFilter, pattern: 'example.test/page', matchMode: 'domain' }] },
      error: 'Imported filter "filter-1" has a domain pattern that is not a site.',
    },
    {
      label: 'a domain exception that is not a site',
      file: { whitelist: [{ ...validException, pattern: 'not a site', matchMode: 'domain' }] },
      error: 'Imported exception "exception-1" has a domain pattern that is not a site.',
    },
  ])('rejects $label', ({ file, error }) => {
    expect(() => parseImportedData(JSON.stringify(file))).toThrow(error);
  });

  it('rejects imports with an invalid expand block page details preference', () => {
    expect(() =>
      parseImportedData(
        JSON.stringify({
          groups: [createDefaultGroup()],
          filters: [],
          whitelist: [],
          expandBlockPageDetails: 'yes',
        })
      )
    ).toThrow('Settings file contains an invalid block page details preference.');
  });

  it("keeps a group's block page message on export and import", () => {
    const data = createSampleData();
    const withMessage: StorageData = {
      ...data,
      groups: data.groups.map((group) =>
        group.id === 'work-hours' ? { ...group, blockPageMessage: 'Back to work.' } : group
      ),
    };

    const parsed = parseImportedData(serializeDataForExport(withMessage));

    expect(parsed.groups.find((group) => group.id === 'work-hours')?.blockPageMessage).toBe(
      'Back to work.'
    );
  });

  it('preserves the expand block page details preference on import', () => {
    const parsed = parseImportedData(
      JSON.stringify({
        ...createSampleData(),
        expandBlockPageDetails: true,
      })
    );

    expect(parsed.expandBlockPageDetails).toBe(true);
  });

  it('rejects imports with duplicate ids', () => {
    expect(() =>
      parseImportedData(
        JSON.stringify({
          groups: [createDefaultGroup(), { ...createDefaultGroup() }],
          filters: [],
          whitelist: [],
        })
      )
    ).toThrow('Imported settings contain duplicate group ids.');
  });

  it('rejects imports with unknown group references', () => {
    expect(() =>
      parseImportedData(
        JSON.stringify({
          groups: [createDefaultGroup()],
          filters: [
            {
              id: 'orphaned-filter',
              pattern: 'orphaned.example.test',
              groupId: 'missing-group',
              enabled: true,
              matchMode: 'contains',
            },
          ],
          whitelist: [],
        })
      )
    ).toThrow('Imported filter "orphaned-filter" references an unknown group.');
  });

  it('rejects an exception that references an unknown group instead of moving it to 24/7', () => {
    // Repairing this reference would put the exception in the 24/7 group, where it switches off
    // the matching always-on filter the file never asked to loosen.
    expect(() =>
      parseImportedData(
        JSON.stringify({
          groups: [createDefaultGroup()],
          filters: [
            {
              id: 'always-youtube',
              pattern: 'youtube.com',
              groupId: DEFAULT_GROUP_ID,
              enabled: true,
              matchMode: 'contains',
            },
          ],
          whitelist: [
            {
              id: 'orphaned-exception',
              pattern: 'youtube.com',
              groupId: 'deleted-work-group',
              enabled: true,
              matchMode: 'contains',
            },
          ],
        })
      )
    ).toThrow('Imported exception "orphaned-exception" references an unknown group.');
  });

  it('keeps a legacy exception with no group in the 24/7 group', () => {
    const imported = parseImportedData(
      JSON.stringify({
        groups: [createDefaultGroup()],
        filters: [],
        whitelist: [
          {
            id: 'legacy-exception',
            pattern: 'docs.example.test',
            enabled: true,
          },
        ],
      })
    );

    expect(imported.whitelist).toEqual([
      expect.objectContaining({ id: 'legacy-exception', groupId: DEFAULT_GROUP_ID }),
    ]);
  });

  it('rejects imports with invalid regex patterns', () => {
    expect(() =>
      parseImportedData(
        JSON.stringify({
          groups: [createDefaultGroup()],
          filters: [
            {
              id: 'broken-filter',
              pattern: '(',
              groupId: DEFAULT_GROUP_ID,
              enabled: true,
              matchMode: 'regex',
            },
          ],
          whitelist: [],
        })
      )
    ).toThrow('Imported filter "broken-filter" has an invalid regex pattern.');
  });

  it('imports settings, increments rules version, and syncs session snooze', async () => {
    getChromeMock().storage.sync._data.set(STORAGE_KEY, {
      ...createSampleData(),
      rulesVersion: 9,
    });

    const imported = await importData(JSON.stringify(createSampleData()));
    const stored = getChromeMock().storage.sync._data.get(STORAGE_KEY) as StorageData;

    expect(imported).toEqual(createSampleData());
    expect(stored.rulesVersion).toBe(10);
    expect(await getSessionSnooze()).toEqual(createSampleData().snooze);
  });

  it('leaves stored settings and session snooze untouched when an import is rejected', async () => {
    const chromeMock = getChromeMock();
    chromeMock.storage.sync._data.set(STORAGE_KEY, createSampleData());

    await expect(
      importData(JSON.stringify({ ...createSampleData(), filters: [{ id: 'broken' }] }))
    ).rejects.toThrow('Settings file contains invalid filters.');

    expect(chromeMock.storage.sync.set).not.toHaveBeenCalled();
    expect(chromeMock.storage.session.set).not.toHaveBeenCalled();
    expect(chromeMock.storage.sync._data.get(STORAGE_KEY)).toEqual(createSampleData());
  });

  it('exports the currently stored settings', async () => {
    getChromeMock().storage.sync._data.set(STORAGE_KEY, createSampleData());

    const serialized = await exportData();

    expect(JSON.parse(serialized)).toEqual(createSampleData());
  });
});
