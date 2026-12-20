/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import fs from 'fs';
import { expect, test } from '@playwright/test';

const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const TINY_PNG_BUFFER = Buffer.from(TINY_PNG_BASE64, 'base64');

const MOCK_MANGAS = [
    {
        __typename: 'MangaType',
        id: 10,
        title: 'Batman (2016)',
        thumbnailUrl: '/api/v1/manga/10/thumbnail',
        thumbnailUrlLastFetched: '0',
        inLibrary: true,
        initialized: true,
        sourceId: '1',
        genre: ['Action'],
        source: {
            __typename: 'SourceType',
            id: '1',
            name: 'Local source',
            displayName: 'Local source',
            iconUrl: '',
            isConfigurable: false,
            isNsfw: false,
            lang: 'en',
            supportsLatest: false,
        },
        meta: [],
        chapters: { __typename: 'ChapterNodeList', totalCount: 1 },
        trackRecords: { __typename: 'TrackRecordNodeList', totalCount: 0 },
    },
    {
        __typename: 'MangaType',
        id: 20,
        title: 'Detective Comics (2016)',
        thumbnailUrl: '/api/v1/manga/20/thumbnail',
        thumbnailUrlLastFetched: '0',
        inLibrary: true,
        initialized: true,
        sourceId: '1',
        genre: ['Mystery'],
        source: {
            __typename: 'SourceType',
            id: '1',
            name: 'Local source',
            displayName: 'Local source',
            iconUrl: '',
            isConfigurable: false,
            isNsfw: false,
            lang: 'en',
            supportsLatest: false,
        },
        meta: [],
        chapters: { __typename: 'ChapterNodeList', totalCount: 1 },
        trackRecords: { __typename: 'TrackRecordNodeList', totalCount: 0 },
    },
];

const MOCK_CHAPTERS = [
    {
        __typename: 'ChapterType',
        id: 101,
        mangaId: 10,
        name: 'Batman #1 - I Am Gotham',
        chapterNumber: 1,
        sourceOrder: 1,
        scanlator: 'DC',
        realUrl: null,
        isRead: true, // Already globally read to verify completedInList isolation
        isDownloaded: false,
        isBookmarked: false,
        pageCount: 1,
        lastPageRead: 0,
        uploadDate: '1700000000000',
        fetchedAt: '1700000000',
        lastReadAt: '0',
    },
    {
        __typename: 'ChapterType',
        id: 201,
        mangaId: 20,
        name: 'Detective Comics #934 - Rise of the Batmen',
        chapterNumber: 934,
        sourceOrder: 1,
        scanlator: 'DC',
        realUrl: null,
        isRead: false,
        isDownloaded: false,
        isBookmarked: false,
        pageCount: 2,
        lastPageRead: 0,
        uploadDate: '1700000000000',
        fetchedAt: '1700000000',
        lastReadAt: '0',
    },
];

const MOCK_PAGE_INFO = {
    __typename: 'PageInfo',
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
};

const filterNodes = <T extends { id: number; mangaId?: number }>(
    nodes: T[],
    variables: Record<string, any> | undefined,
): T[] => {
    const filter = variables?.filter;
    const condition = variables?.condition;
    let result = [...nodes];

    if (condition?.mangaId !== undefined) {
        result = result.filter((node) => node.mangaId === condition.mangaId);
    }

    if (filter?.id?.in) {
        const idSet = new Set<number>(filter.id.in);
        result = result.filter((node) => idSet.has(node.id));
    }

    if (filter?.mangaId?.in) {
        const mangaIdSet = new Set<number>(filter.mangaId.in);
        result = result.filter((node) => node.mangaId !== undefined && mangaIdSet.has(node.mangaId));
    }

    return result;
};

const applyGlobalMetaDeletes = (
    globalMeta: Map<string, string>,
    input: { keys?: string[]; prefixes?: string[] } | undefined,
) => {
    const deleted: Array<{ __typename: 'GlobalMetaType'; key: string; value: string }> = [];
    const keysToDelete = new Set<string>(input?.keys ?? []);
    (input?.prefixes ?? []).forEach((prefix) => {
        globalMeta.forEach((_value, existingKey) => {
            if (existingKey.startsWith(prefix)) {
                keysToDelete.add(existingKey);
            }
        });
    });
    keysToDelete.forEach((key) => {
        if (globalMeta.has(key)) {
            deleted.push({ __typename: 'GlobalMetaType', key, value: globalMeta.get(key) ?? '' });
            globalMeta.delete(key);
        }
    });
    return deleted;
};

const applyGlobalMetaSets = (
    globalMeta: Map<string, string>,
    input: { metas?: Array<{ key: string; value: string }> } | undefined,
) => {
    const updated: Array<{ __typename: 'GlobalMetaType'; key: string; value: string }> = [];
    (input?.metas ?? []).forEach(({ key, value }) => {
        globalMeta.set(key, value);
        updated.push({ __typename: 'GlobalMetaType', key, value });
    });
    return updated;
};

const buildGraphQLResponse = (
    operationName: string | undefined,
    variables: Record<string, any> | undefined,
    globalMeta: Map<string, string>,
    overrides?: {
        mangas?: typeof MOCK_MANGAS;
        chapters?: typeof MOCK_CHAPTERS;
        sources?: Array<{
            __typename: 'SourceType';
            id: string;
            name: string;
            displayName: string;
            iconUrl: string;
            isConfigurable: boolean;
            isNsfw: boolean;
            lang: string;
            supportsLatest: boolean;
        }>;
    },
) => {
    const allMangas = overrides?.mangas ?? MOCK_MANGAS;
    const allChapters = overrides?.chapters ?? MOCK_CHAPTERS;
    const allSources = overrides?.sources ?? [
        {
            __typename: 'SourceType' as const,
            id: '1',
            name: 'Local source',
            displayName: 'Local source',
            iconUrl: '',
            isConfigurable: false,
            isNsfw: false,
            lang: 'en',
            supportsLatest: false,
        },
    ];

    switch (operationName) {
        case 'GET_ABOUT':
            return {
                data: {
                    aboutServer: {
                        __typename: 'AboutServerPayload',
                        buildTime: '0',
                        buildType: 'Stable',
                        discord: '',
                        github: '',
                        name: 'Suwayomi-Server',
                        version: 'v2.0.0',
                        platformInfo: {
                            __typename: 'PlatformInfo',
                            os: { __typename: 'OSInfo', name: 'Linux', build: '', version: '' },
                            arch: 'amd64',
                            headless: true,
                            jvm: { __typename: 'JvmInfo', javaVersion: '21', vmName: '', vmVendor: '', vmVersion: '' },
                        },
                    },
                    aboutWebUI: {
                        __typename: 'AboutWebUI',
                        channel: 'BUNDLED',
                        tag: 'r3518',
                        updateTimestamp: '0',
                    },
                },
            };
        case 'GET_GLOBAL_METADATAS': {
            const nodes = [...globalMeta.entries()].map(([key, value]) => ({
                __typename: 'GlobalMetaType',
                key,
                value,
            }));
            return {
                data: {
                    metas: {
                        __typename: 'GlobalMetaNodeList',
                        nodes,
                        pageInfo: MOCK_PAGE_INFO,
                        totalCount: nodes.length,
                    },
                },
            };
        }
        case 'UPDATE_GLOBAL_METADATA': {
            const preDeleted = variables?.hasPreUpdateDeletions
                ? applyGlobalMetaDeletes(globalMeta, variables?.preUpdateDeleteInput)
                : [];
            const updated = variables?.hasUpdates ? applyGlobalMetaSets(globalMeta, variables?.updateInput) : [];
            const postDeleted = variables?.hasPostUpdateDeletions
                ? applyGlobalMetaDeletes(globalMeta, variables?.postUpdateDeleteInput)
                : [];
            const migrated = variables?.isMigration ? applyGlobalMetaSets(globalMeta, variables?.migrateInput) : [];

            return {
                data: {
                    ...(variables?.hasPreUpdateDeletions
                        ? { preUpdateDeletedMeta: { __typename: 'DeleteGlobalMetasPayload', metas: preDeleted } }
                        : {}),
                    ...(variables?.hasUpdates
                        ? { updatedMeta: { __typename: 'SetGlobalMetasPayload', metas: updated } }
                        : {}),
                    ...(variables?.hasPostUpdateDeletions
                        ? { postUpdateDeletedMeta: { __typename: 'DeleteGlobalMetasPayload', metas: postDeleted } }
                        : {}),
                    ...(variables?.isMigration
                        ? { migrationMeta: { __typename: 'SetGlobalMetasPayload', metas: migrated } }
                        : {}),
                },
            };
        }
        case 'GET_SERVER_SETTINGS':
            return {
                data: {
                    settings: {
                        __typename: 'SettingsType',
                        ip: '127.0.0.1',
                        port: 4567,
                        socksProxyEnabled: false,
                        socksProxyVersion: 5,
                        socksProxyHost: '',
                        socksProxyPort: '',
                        socksProxyUsername: '',
                        socksProxyPassword: '',
                        webUIFlavor: 'CUSTOM',
                        initialOpenInBrowserEnabled: false,
                        webUIInterface: 'BROWSER',
                        electronPath: '',
                        webUIChannel: 'STABLE',
                        webUIUpdateCheckInterval: 0,
                        downloadAsCbz: false,
                        downloadsPath: '',
                        autoDownloadNewChapters: false,
                        excludeEntryWithUnreadChapters: true,
                        autoDownloadNewChaptersLimit: 0,
                        autoDownloadIgnoreReUploads: false,
                        downloadConversions: [],
                        serveConversions: [],
                        maxSourcesInParallel: 6,
                        excludeUnreadChapters: true,
                        excludeNotStarted: true,
                        excludeCompleted: true,
                        globalUpdateInterval: 12,
                        updateMangas: false,
                        authMode: 'NONE',
                        authPassword: '',
                        authUsername: '',
                        jwtAudience: '',
                        jwtTokenExpiry: '5m',
                        jwtRefreshExpiry: '60d',
                        debugLogsEnabled: false,
                        systemTrayEnabled: false,
                        maxLogFileSize: '10mb',
                        maxLogFiles: 5,
                        maxLogFolderSize: '100mb',
                        backupPath: '',
                        backupTime: '00:00',
                        backupInterval: 1,
                        backupTTL: 14,
                        autoBackupIncludeCategories: true,
                        autoBackupIncludeChapters: true,
                        autoBackupIncludeClientData: true,
                        autoBackupIncludeHistory: true,
                        autoBackupIncludeManga: true,
                        autoBackupIncludeServerSettings: true,
                        autoBackupIncludeTracking: true,
                        localSourcePath: '',
                        flareSolverrEnabled: false,
                        flareSolverrUrl: '',
                        flareSolverrTimeout: 60,
                        flareSolverrSessionName: '',
                        flareSolverrSessionTtl: 15,
                        flareSolverrAsResponseFallback: false,
                        opdsUseBinaryFileSizes: false,
                        opdsItemsPerPage: 50,
                        opdsEnablePageReadProgress: true,
                        opdsMarkAsReadOnDownload: false,
                        opdsShowOnlyUnreadChapters: false,
                        opdsShowOnlyDownloadedChapters: false,
                        opdsChapterSortOrder: 'DESC',
                        opdsCbzMimetype: 'LEGACY',
                        opdsSkipChapterMetadataFeed: false,
                        koreaderSyncChecksumMethod: 'BINARY',
                        koreaderSyncStrategyBackward: 'PROMPT',
                        koreaderSyncStrategyForward: 'PROMPT',
                        koreaderSyncPercentageTolerance: 1e-15,
                        databaseType: 'H2',
                        databaseUrl: '',
                        databaseUsername: '',
                        databasePassword: '',
                        useHikariConnectionPool: true,
                        kcefEnabled: false,
                        syncDataCategories: true,
                        syncDataChapters: true,
                        syncDataHistory: true,
                        syncDataManga: true,
                        syncDataTracking: true,
                        syncInterval: 0,
                        syncYomiApiKey: '',
                        syncYomiEnabled: false,
                        syncYomiHost: '',
                    },
                },
            };
        case 'GET_DOWNLOAD_STATUS':
            return {
                data: {
                    downloadStatus: {
                        __typename: 'DownloadStatus',
                        state: 'STOPPED',
                        queue: [],
                    },
                },
            };
        case 'GET_EXTENSIONS_FETCH':
            return {
                data: {
                    fetchExtensions: {
                        __typename: 'FetchExtensionsPayload',
                        extensions: [],
                        extensionStores: [],
                    },
                },
            };
        case 'GET_SOURCES_LIST':
            return {
                data: {
                    sources: {
                        __typename: 'SourceNodeList',
                        nodes: allSources,
                    },
                },
            };
        case 'GET_MANGAS_BASE': {
            const nodes = filterNodes(allMangas, variables);
            return {
                data: {
                    mangas: {
                        __typename: 'MangaNodeList',
                        nodes,
                        pageInfo: MOCK_PAGE_INFO,
                        totalCount: nodes.length,
                    },
                },
            };
        }
        case 'GET_MANGA_READER': {
            const manga = allMangas.find((m) => m.id === Number(variables?.id)) ?? allMangas[0];
            return {
                data: {
                    manga,
                },
            };
        }
        case 'GET_CHAPTERS_MANGA':
        case 'GET_CHAPTERS_READER': {
            const nodes = filterNodes(allChapters, variables);
            return {
                data: {
                    chapters: {
                        __typename: 'ChapterNodeList',
                        nodes,
                        pageInfo: MOCK_PAGE_INFO,
                        totalCount: nodes.length,
                    },
                },
            };
        }
        case 'GET_CHAPTER_PAGES_FETCH': {
            const chapterId = Number(variables?.input?.chapterId);
            const chapter = allChapters.find((c) => c.id === chapterId) ?? allChapters[0];
            const pages = Array.from(
                { length: chapter.pageCount },
                (_, pageIndex) => `/api/v1/manga/${chapter.mangaId}/chapter/${chapter.sourceOrder}/page/${pageIndex}`,
            );
            return {
                data: {
                    fetchChapterPages: {
                        __typename: 'FetchChapterPagesPayload',
                        chapter: {
                            __typename: 'ChapterType',
                            id: chapter.id,
                            pageCount: chapter.pageCount,
                            isDownloaded: false,
                            manga: {
                                __typename: 'MangaType',
                                id: chapter.mangaId,
                                downloadCount: 0,
                            },
                        },
                        pages,
                    },
                },
            };
        }
        case 'UPDATE_CHAPTERS':
            return {
                data: {
                    updateChapters: {
                        __typename: 'UpdateChaptersPayload',
                        chapters: [],
                    },
                },
            };
        case 'CHECK_FOR_SERVER_UPDATES':
            return { data: { checkForServerUpdates: [] } };
        case 'CHECK_FOR_WEBUI_UPDATE':
            return {
                data: {
                    checkForWebUIUpdate: {
                        __typename: 'WebUIUpdateCheck',
                        channel: 'BUNDLED',
                        tag: 'r0',
                        updateAvailable: false,
                    },
                },
            };
        case 'GET_WEBUI_UPDATE_STATUS':
            return {
                data: {
                    getWebUIUpdateStatus: {
                        __typename: 'WebUIUpdateStatus',
                        info: { __typename: 'WebUIUpdateInfo', channel: 'BUNDLED', tag: 'r0' },
                        progress: 0,
                        state: 'IDLE',
                    },
                },
            };
        default:
            return { data: {} };
    }
};

test('reading lists smoke: paste -> server meta persistence -> export -> wipe server meta -> import -> playback & isolated cursor advance', async ({
    page,
}) => {
    const globalMeta = new Map<string, string>();
    await page.route('**/api/graphql', async (route) => {
        const postData = route.request().postDataJSON() as {
            operationName?: string;
            variables?: Record<string, any>;
        };
        const responseBody = buildGraphQLResponse(postData?.operationName, postData?.variables, globalMeta);
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(responseBody),
        });
    });

    await page.route('**/api/v1/manga/**', async (route) => {
        await route.fulfill({
            status: 200,
            contentType: 'image/png',
            body: TINY_PNG_BUFFER,
        });
    });

    // 1. Open Reading Lists index via primary navigation
    await page.goto('/reading-lists');
    await expect(page.getByRole('heading', { name: 'Reading Lists', exact: true })).toBeVisible();
    await expect(page.getByText('No reading lists yet')).toBeVisible();

    // 2. Bulk paste crossover reading order (globally read + cross-series + duplicate + missing)
    await page.getByRole('button', { name: 'Paste reading order' }).first().click();
    await page.getByLabel('Reading list name').fill('Monster Men Crossover');
    await page
        .getByLabel('Reading order lines')
        .fill(
            [
                '1. Batman (2016) #1 - Opening issue',
                '2. Detective Comics (2016) #934',
                '3. Batman (2016) #1 - Flashback re-read',
                '4. Purged Tie-In #7 - Needs relink',
            ].join('\n'),
        );

    await expect(page.getByText('Resolved: 3')).toBeVisible();
    await expect(page.getByText('Missing: 1')).toBeVisible();
    await page.getByRole('button', { name: 'Import 4 entries' }).click();

    // 3. Open the created list and verify all 4 rows, duplicate chip, and missing item relink button
    await page.getByRole('link', { name: /Monster Men Crossover/ }).click();
    await expect(page.getByRole('heading', { name: 'Monster Men Crossover' })).toBeVisible();
    await expect(page.getByText('Resolved: 3')).toBeVisible();
    await expect(page.getByText('Purged Tie-In #7')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Relink', exact: true })).toBeVisible();
    await expect(page.getByText('Duplicate').first()).toBeVisible();

    // 4. Export JSON sidecar (schemaVersion: 1)
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();

    const exportedJsonText = fs.readFileSync(downloadPath!, 'utf8');
    const exportedSidecar = JSON.parse(exportedJsonText);
    expect(exportedSidecar.schemaVersion).toBe(1);
    expect(exportedSidecar.lists).toHaveLength(1);
    expect(exportedSidecar.lists[0].items).toHaveLength(4);
    expect(exportedSidecar.lists[0].items[0].chapterId).toBe(101);
    expect(exportedSidecar.lists[0].items[2].chapterId).toBe(101);

    // 5. Verify persistence survives reload (stored in server GlobalMeta), then clear server meta and restore via JSON import
    await page.goto('/reading-lists');
    await expect(page.getByRole('link', { name: /Monster Men Crossover/ })).toBeVisible();

    [...globalMeta.keys()].forEach((key) => {
        if (key.startsWith('suwayomiOrg_')) {
            globalMeta.delete(key);
        }
    });

    await page.goto('/reading-lists');
    await expect(page.getByText('No reading lists yet')).toBeVisible();

    // 6. Import exported JSON via Import Review Drawer
    await page.getByRole('button', { name: 'Import JSON', exact: true }).click();
    await page.getByLabel('Or paste schemaVersion: 1 JSON sidecar').fill(exportedJsonText);

    await expect(page.getByText('1 reading list ready to import')).toBeVisible();
    await expect(page.getByText('Resolved: 3')).toBeVisible();
    await expect(page.getByText('Missing: 1')).toBeVisible();
    await page.getByLabel('Replace all local lists').check();
    await page.getByRole('button', { name: 'Confirm import' }).click();

    await page.getByRole('link', { name: /Monster Men Crossover/ }).click();
    await expect(page.getByText('0 / 4 items completed')).toBeVisible();

    // 7. Launch playback via Continue reading -> verify overlay + auto-complete + cross-series Next jump
    await page.getByRole('link', { name: 'Continue reading' }).click();
    await expect(page).toHaveURL(/\/manga\/10\/chapter\/1\?readingListId=.*&readingListItemId=/);
    await expect(page.getByText('Monster Men Crossover • #1 / 4')).toBeVisible();
    await expect(page.getByText('Completed in list')).toBeVisible();

    await page.getByRole('button', { name: 'Next in list' }).click();
    await expect(page).toHaveURL(/\/manga\/20\/chapter\/1\?readingListId=.*&readingListItemId=/);

    // Wait for page 1/2 of Detective Comics #934 to render, then toggle overlay via 'm' hotkey
    await expect(page.getByText('1/2')).toBeVisible();
    await page.keyboard.press('m');
    await expect(page.getByText('Monster Men Crossover • #2 / 4')).toBeVisible();

    // 8. Return to list and verify row #1 completed, row #2 is Current cursor, duplicate row #3 still uncompleted
    await page.getByRole('link', { name: 'Return to reading list' }).click();
    await expect(page.getByRole('heading', { name: 'Monster Men Crossover' })).toBeVisible();
    await expect(page.getByText('1 / 4 items completed')).toBeVisible();
    await expect(page.getByText('Current')).toBeVisible();

    const checkboxes = page.getByRole('checkbox', { name: 'Mark completed in reading list' });
    await expect(checkboxes.nth(0)).toBeChecked();
    await expect(checkboxes.nth(1)).not.toBeChecked();
    await expect(checkboxes.nth(2)).not.toBeChecked();
});

test('reading lists index: sort options, direction toggle, persistence across reload, and search', async ({ page }) => {
    const globalMeta = new Map<string, string>();
    await page.route('**/api/graphql', async (route) => {
        const postData = route.request().postDataJSON() as {
            operationName?: string;
            variables?: Record<string, any>;
        };
        const responseBody = buildGraphQLResponse(postData?.operationName, postData?.variables, globalMeta);
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(responseBody),
        });
    });

    const sidecar = {
        schemaVersion: 1,
        exportedAt: 1700005000000,
        lists: [
            {
                id: 'list-zebra',
                name: 'Zebra Crisis',
                description: 'Short completed event',
                cursorItemId: null,
                createdAt: 1700001000000,
                updatedAt: 1700003000000,
                items: [
                    {
                        id: 'z-1',
                        position: 1024,
                        completedInList: true,
                        mangaId: 10,
                        chapterId: 101,
                        sourceOrder: 1,
                        seriesTitle: 'Batman (2016)',
                        issueNumber: '1',
                        chapterName: 'Batman #1',
                        scanlator: 'DC',
                        thumbnailUrl: null,
                        notes: null,
                        addedAt: 1700001000000,
                        updatedAt: 1700003000000,
                    },
                ],
            },
            {
                id: 'list-alpha',
                name: 'Alpha Prelude',
                description: 'Longer unfinished crossover',
                cursorItemId: 'a-1',
                createdAt: 1700002000000,
                updatedAt: 1700001500000,
                items: [
                    {
                        id: 'a-1',
                        position: 1024,
                        completedInList: false,
                        mangaId: 10,
                        chapterId: 101,
                        sourceOrder: 1,
                        seriesTitle: 'Batman (2016)',
                        issueNumber: '1',
                        chapterName: 'Batman #1',
                        scanlator: 'DC',
                        thumbnailUrl: null,
                        notes: null,
                        addedAt: 1700002000000,
                        updatedAt: 1700002000000,
                    },
                    {
                        id: 'a-2',
                        position: 2048,
                        completedInList: false,
                        mangaId: 20,
                        chapterId: 201,
                        sourceOrder: 1,
                        seriesTitle: 'Detective Comics (2016)',
                        issueNumber: '934',
                        chapterName: 'Detective Comics #934',
                        scanlator: 'DC',
                        thumbnailUrl: null,
                        notes: null,
                        addedAt: 1700002000001,
                        updatedAt: 1700002000001,
                    },
                    {
                        id: 'a-3',
                        position: 3072,
                        completedInList: false,
                        mangaId: 20,
                        chapterId: 201,
                        sourceOrder: 1,
                        seriesTitle: 'Detective Comics (2016)',
                        issueNumber: '934',
                        chapterName: 'Detective Comics #934',
                        scanlator: 'DC',
                        thumbnailUrl: null,
                        notes: null,
                        addedAt: 1700002000002,
                        updatedAt: 1700002000002,
                    },
                ],
            },
            {
                id: 'list-mid',
                name: 'Midnight Tie-In',
                description: 'Halfway done',
                cursorItemId: 'm-2',
                createdAt: 1700004000000,
                updatedAt: 1700002500000,
                items: [
                    {
                        id: 'm-1',
                        position: 1024,
                        completedInList: true,
                        mangaId: 10,
                        chapterId: 101,
                        sourceOrder: 1,
                        seriesTitle: 'Batman (2016)',
                        issueNumber: '1',
                        chapterName: 'Batman #1',
                        scanlator: 'DC',
                        thumbnailUrl: null,
                        notes: null,
                        addedAt: 1700004000000,
                        updatedAt: 1700004000000,
                    },
                    {
                        id: 'm-2',
                        position: 2048,
                        completedInList: false,
                        mangaId: 20,
                        chapterId: 201,
                        sourceOrder: 1,
                        seriesTitle: 'Detective Comics (2016)',
                        issueNumber: '934',
                        chapterName: 'Detective Comics #934',
                        scanlator: 'DC',
                        thumbnailUrl: null,
                        notes: null,
                        addedAt: 1700004000001,
                        updatedAt: 1700004000001,
                    },
                ],
            },
        ],
    };

    await page.goto('/reading-lists');
    await page.getByRole('button', { name: 'Import JSON', exact: true }).click();
    await page.getByLabel('Or paste schemaVersion: 1 JSON sidecar').fill(JSON.stringify(sidecar));
    await expect(page.getByText('3 reading lists ready to import')).toBeVisible();
    await page.getByLabel('Replace all local lists').check();
    await page.getByRole('button', { name: 'Confirm import' }).click();

    const listHeadings = page.locator('h2');

    // Default sort: Last updated (newest first) -> Zebra Crisis, Midnight Tie-In, Alpha Prelude
    await expect(listHeadings).toHaveText(['Zebra Crisis', 'Midnight Tie-In', 'Alpha Prelude']);
    await expect(page.getByText('3 lists')).toBeVisible();

    // Switch to Alphabetical (A-Z) -> defaults to ascending
    await page.getByRole('combobox', { name: 'Sort by' }).click();
    await page.getByRole('option', { name: 'Alphabetical (A–Z)' }).click();
    await expect(listHeadings).toHaveText(['Alpha Prelude', 'Midnight Tie-In', 'Zebra Crisis']);

    // Flip direction to descending (Z-A)
    await page.getByRole('button', { name: 'Sort ascending (A–Z)' }).click();
    await expect(listHeadings).toHaveText(['Zebra Crisis', 'Midnight Tie-In', 'Alpha Prelude']);

    // Persist across page reload
    await page.reload();
    await expect(listHeadings).toHaveText(['Zebra Crisis', 'Midnight Tie-In', 'Alpha Prelude']);
    await expect(page.getByRole('button', { name: 'Sort descending (Z–A)' })).toBeVisible();

    // Switch to Total items (largest first) -> Alpha (3), Midnight (2), Zebra (1)
    await page.getByRole('combobox', { name: 'Sort by' }).click();
    await page.getByRole('option', { name: 'Total items' }).click();
    await expect(listHeadings).toHaveText(['Alpha Prelude', 'Midnight Tie-In', 'Zebra Crisis']);

    // Switch to Date created -> newest created first + contextual "Created" date labels
    await page.getByRole('combobox', { name: 'Sort by' }).click();
    await page.getByRole('option', { name: 'Date created' }).click();
    await expect(listHeadings).toHaveText(['Midnight Tie-In', 'Alpha Prelude', 'Zebra Crisis']);
    await expect(page.getByText(/^Created /).first()).toBeVisible();

    // Inline search by description + clear search from empty state
    const searchInput = page.getByPlaceholder('Search reading lists…');
    await searchInput.fill('halfway');
    await expect(listHeadings).toHaveText(['Midnight Tie-In']);
    await expect(page.getByText('1 of 3 lists')).toBeVisible();

    await searchInput.fill('does-not-exist');
    await expect(page.getByText('No reading lists match your search')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).last().click();
    await expect(listHeadings).toHaveText(['Midnight Tie-In', 'Alpha Prelude', 'Zebra Crisis']);
});

test('reading list detail: grouped blocks, split & block move, and one-click bulk relink', async ({ page }) => {
    const globalMeta = new Map<string, string>();
    const wcSource = {
        __typename: 'SourceType' as const,
        id: '100',
        name: 'Weeb Central',
        displayName: 'Weeb Central (EN)',
        iconUrl: '',
        isConfigurable: false,
        isNsfw: false,
        lang: 'en',
        supportsLatest: false,
    };
    const mfSource = {
        __typename: 'SourceType' as const,
        id: '200',
        name: 'MangaFire',
        displayName: 'MangaFire (EN)',
        iconUrl: '',
        isConfigurable: false,
        isNsfw: false,
        lang: 'en',
        supportsLatest: false,
    };

    const customMangas: typeof MOCK_MANGAS = [
        {
            __typename: 'MangaType',
            id: 836,
            title: 'Naruto',
            thumbnailUrl: '/api/v1/manga/836/thumbnail',
            thumbnailUrlLastFetched: '0',
            inLibrary: true,
            initialized: true,
            sourceId: '100',
            genre: ['Action'],
            source: wcSource,
            meta: [],
            chapters: { __typename: 'ChapterNodeList', totalCount: 4 },
            trackRecords: { __typename: 'TrackRecordNodeList', totalCount: 0 },
        },
        {
            __typename: 'MangaType',
            id: 750,
            title: 'Bleach',
            thumbnailUrl: '/api/v1/manga/750/thumbnail',
            thumbnailUrlLastFetched: '0',
            inLibrary: true,
            initialized: true,
            sourceId: '100',
            genre: ['Action'],
            source: wcSource,
            meta: [],
            chapters: { __typename: 'ChapterNodeList', totalCount: 3 },
            trackRecords: { __typename: 'TrackRecordNodeList', totalCount: 0 },
        },
        {
            __typename: 'MangaType',
            id: 1645,
            title: 'Bleach',
            thumbnailUrl: '/api/v1/manga/1645/thumbnail',
            thumbnailUrlLastFetched: '0',
            inLibrary: true, // Both Bleach sources in library -> stays ambiguous until bulk-relinked
            initialized: true,
            sourceId: '200',
            genre: ['Action'],
            source: mfSource,
            meta: [],
            chapters: { __typename: 'ChapterNodeList', totalCount: 3 },
            trackRecords: { __typename: 'TrackRecordNodeList', totalCount: 0 },
        },
    ];

    const makeCh = (id: number, mangaId: number, num: number, sourceOrder: number) => ({
        __typename: 'ChapterType' as const,
        id,
        mangaId,
        name: `Chapter ${num}`,
        chapterNumber: num,
        sourceOrder,
        scanlator: null,
        realUrl: null,
        isRead: false,
        isDownloaded: false,
        isBookmarked: false,
        pageCount: 20,
        lastPageRead: 0,
        uploadDate: '1700000000000',
        fetchedAt: '1700000000',
        lastReadAt: '0',
    });

    const customChapters: typeof MOCK_CHAPTERS = [
        makeCh(8361, 836, 1, 1),
        makeCh(8362, 836, 2, 2),
        makeCh(8363, 836, 3, 3),
        makeCh(8364, 836, 4, 4),
        makeCh(75024, 750, 24, 1),
        makeCh(75025, 750, 25, 2),
        makeCh(75026, 750, 26, 3),
        makeCh(164524, 1645, 24, 1),
        makeCh(164525, 1645, 25, 2),
        makeCh(164526, 1645, 26, 3),
    ];

    await page.route('**/api/graphql', async (route) => {
        const postData = route.request().postDataJSON() as {
            operationName?: string;
            variables?: Record<string, any>;
        };
        const responseBody = buildGraphQLResponse(postData?.operationName, postData?.variables, globalMeta, {
            mangas: customMangas,
            chapters: customChapters,
            sources: [wcSource, mfSource],
        });
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(responseBody),
        });
    });

    await page.route('**/api/v1/manga/**', async (route) => {
        await route.fulfill({
            status: 200,
            contentType: 'image/png',
            body: TINY_PNG_BUFFER,
        });
    });

    await page.goto('/reading-lists');
    await page.getByRole('button', { name: 'Paste reading order' }).first().click();
    await page.getByLabel('Reading list name').fill('Shonen Crossover');
    await page.getByLabel('Reading order lines').fill(['Naruto #1-4', 'Bleach #24-26'].join('\n'));
    await expect(page.getByText('Resolved: 4')).toBeVisible();
    await expect(page.getByText('Ambiguous: 3')).toBeVisible();
    await page.getByRole('button', { name: 'Import 7 entries' }).click();

    await page.getByRole('link', { name: /Shonen Crossover/ }).click();
    await expect(page.getByRole('heading', { name: 'Shonen Crossover' })).toBeVisible();

    // 1. Grouped view collapses Naruto #1–#4 and Bleach #24–#26 into 2 blocks
    await expect(page.getByText('#1 – #4')).toBeVisible();
    await expect(page.getByText('#24 – #26')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bulk relink (3)' })).toBeVisible();

    // 2. One-click Bulk Relink resolves all 3 ambiguous Bleach items to Weeb Central (EN)
    await page.getByRole('button', { name: 'Bulk relink (3)' }).click();
    await expect(page.getByText('Weeb Central (EN) · Matches 3 / 3')).toBeVisible();
    await expect(page.getByText('MangaFire (EN) · Matches 3 / 3')).toBeVisible();
    await page.getByRole('button', { name: 'Relink 3' }).first().click();
    await expect(page.getByText('Resolved: 7')).toBeVisible();
    await expect(page.getByText('Ambiguous: 0')).toBeVisible();

    // 3. Expand Naruto, split before #3, and move Bleach block between Naruto #1-2 and Naruto #3-4
    await page.getByRole('button', { name: 'Expand Naruto' }).click();
    await expect(page.getByText('Naruto #3')).toBeVisible();

    const naruto3Row = page.locator('.MuiCard-root', { hasText: 'Naruto #3' }).last();
    await naruto3Row.getByRole('button', { name: 'Item options' }).click();
    await page.getByRole('menuitem', { name: 'Split block here' }).click();

    await expect(page.getByText('#1 – #2')).toBeVisible();
    await expect(page.getByText('#3 – #4')).toBeVisible();

    // Collapse all so blocks are crisp, then move Bleach block up once (between Naruto #1-2 and Naruto #3-4)
    await page.getByRole('button', { name: 'Collapse all' }).click();
    const bleachBlock = page.locator('.MuiCard-root', { hasText: '#24 – #26' }).first();
    await bleachBlock.getByRole('button', { name: 'Block options' }).click();
    await page.getByRole('menuitem', { name: 'Move block up' }).click();

    // 4. Switch to Flat view and verify interleaved order persists across reload
    await page.getByRole('button', { name: 'Flat list' }).click();
    await page.reload();
    const rowTitles = page.locator('.MuiCard-root h6');
    await expect(rowTitles).toHaveText([
        'Naruto #1',
        'Naruto #2',
        'Bleach #24',
        'Bleach #25',
        'Bleach #26',
        'Naruto #3',
        'Naruto #4',
    ]);
});
