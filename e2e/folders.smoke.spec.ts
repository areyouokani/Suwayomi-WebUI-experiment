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

const MOCK_PAGE_INFO = {
    __typename: 'PageInfo',
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
};

const makeMockManga = (id: number, title: string, unreadCount: number, categoryIds: number[]) => ({
    __typename: 'MangaType',
    id,
    title,
    thumbnailUrl: `/api/v1/manga/${id}/thumbnail`,
    thumbnailUrlLastFetched: '0',
    inLibrary: true,
    initialized: true,
    sourceId: '1',
    unreadCount,
    downloadCount: 0,
    bookmarkCount: 0,
    hasDuplicateChapters: false,
    genre: ['Action'],
    lastFetchedAt: '1700000000',
    inLibraryAt: '1700000000',
    status: 'ONGOING',
    artist: 'Artist',
    author: 'Author',
    description: `${title} description`,
    meta: [],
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
    chapters: { __typename: 'ChapterNodeList', totalCount: unreadCount },
    firstUnreadChapter: null,
    lastReadChapter: null,
    latestReadChapter: null,
    latestFetchedChapter: null,
    latestUploadedChapter: null,
    trackRecords: { __typename: 'TrackRecordNodeList', nodes: [], totalCount: 0 },
    categories: {
        __typename: 'CategoryNodeList',
        nodes: categoryIds.map((catId) => ({
            __typename: 'CategoryType',
            id: catId,
            name: catId === 1 ? 'Comics' : 'Manga',
            order: catId,
            default: false,
        })),
    },
    _categoryIds: categoryIds,
});

const buildServerSettings = () => ({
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
});

test('nested folders smoke: create tree -> move & multi-folder -> recursive stats -> server meta persistence & export/wipe/import -> dormant restore & prune', async ({
    page,
}) => {
    let batmanInComics = true;
    const categoryMetaById = new Map<number, Map<string, string>>([
        [0, new Map()],
        [1, new Map()],
        [2, new Map()],
    ]);

    const getCategoryMetaNodes = (categoryId: number) =>
        [...(categoryMetaById.get(categoryId)?.entries() ?? [])].map(([key, value]) => ({
            __typename: 'CategoryMetaType' as const,
            categoryId,
            key,
            value,
        }));

    const applyCategoryMetaDeletes = (
        items: Array<{ categoryIds: number[]; keys?: string[]; prefixes?: string[] }> | undefined,
    ) => {
        const deleted: Array<{ __typename: 'CategoryMetaType'; categoryId: number; key: string; value: string }> = [];
        (items ?? []).forEach((item) => {
            item.categoryIds.forEach((categoryId) => {
                const map = categoryMetaById.get(categoryId);
                if (!map) {
                    return;
                }
                const keysToDelete = new Set<string>(item.keys ?? []);
                (item.prefixes ?? []).forEach((prefix) => {
                    map.forEach((_val, existingKey) => {
                        if (existingKey.startsWith(prefix)) {
                            keysToDelete.add(existingKey);
                        }
                    });
                });
                keysToDelete.forEach((key) => {
                    if (map.has(key)) {
                        deleted.push({
                            __typename: 'CategoryMetaType',
                            categoryId,
                            key,
                            value: map.get(key) ?? '',
                        });
                        map.delete(key);
                    }
                });
            });
        });
        return deleted;
    };

    const applyCategoryMetaSets = (
        items: Array<{ categoryIds: number[]; metas: Array<{ key: string; value: string }> }> | undefined,
    ) => {
        const updated: Array<{ __typename: 'CategoryMetaType'; categoryId: number; key: string; value: string }> = [];
        (items ?? []).forEach((item) => {
            item.categoryIds.forEach((categoryId) => {
                const map = categoryMetaById.get(categoryId) ?? new Map<string, string>();
                categoryMetaById.set(categoryId, map);
                item.metas.forEach(({ key, value }) => {
                    map.set(key, value);
                    updated.push({ __typename: 'CategoryMetaType', categoryId, key, value });
                });
            });
        });
        return updated;
    };

    const getLiveMangas = () => [
        makeMockManga(10, 'Batman (2016)', 5, batmanInComics ? [1] : [2]),
        makeMockManga(20, 'Detective Comics (2016)', 3, [1]),
        makeMockManga(30, 'Batman/Superman', 4, [1]),
        makeMockManga(40, 'One Piece', 2, [2]),
    ];

    const getCategories = () => {
        const live = getLiveMangas();
        return [
            {
                __typename: 'CategoryType',
                id: 0,
                name: 'Default',
                order: 0,
                default: true,
                meta: getCategoryMetaNodes(0),
                mangas: {
                    __typename: 'MangaNodeList',
                    totalCount: 0,
                },
            },
            {
                __typename: 'CategoryType',
                id: 1,
                name: 'Comics',
                order: 1,
                default: false,
                meta: getCategoryMetaNodes(1),
                mangas: {
                    __typename: 'MangaNodeList',
                    totalCount: live.filter((m) => m._categoryIds.includes(1)).length,
                },
            },
            {
                __typename: 'CategoryType',
                id: 2,
                name: 'Manga',
                order: 2,
                default: false,
                meta: getCategoryMetaNodes(2),
                mangas: {
                    __typename: 'MangaNodeList',
                    totalCount: live.filter((m) => m._categoryIds.includes(2)).length,
                },
            },
        ];
    };

    await page.route('**/api/graphql', async (route) => {
        const postData = route.request().postDataJSON() as {
            operationName?: string;
            variables?: Record<string, any>;
        };
        const op = postData?.operationName;
        const vars = postData?.variables;

        let responseBody: Record<string, any> = { data: {} };

        switch (op) {
            case 'GET_ABOUT':
                responseBody = {
                    data: {
                        aboutServer: {
                            __typename: 'AboutServerPayload',
                            buildTime: '0',
                            buildType: 'Stable',
                            discord: '',
                            github: '',
                            name: 'Suwayomi-Server',
                            version: 'v2.4.2373',
                            platformInfo: {
                                __typename: 'PlatformInfo',
                                os: { __typename: 'OSInfo', name: 'Linux', build: '', version: '' },
                                arch: 'amd64',
                                headless: true,
                                jvm: {
                                    __typename: 'JvmInfo',
                                    javaVersion: '21',
                                    vmName: '',
                                    vmVendor: '',
                                    vmVersion: '',
                                },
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
                break;
            case 'GET_GLOBAL_METADATAS':
                responseBody = {
                    data: {
                        metas: {
                            __typename: 'GlobalMetaNodeList',
                            nodes: [
                                {
                                    __typename: 'GlobalMetaType',
                                    key: 'webUI_showUnreadBadge',
                                    value: 'true',
                                },
                            ],
                            pageInfo: MOCK_PAGE_INFO,
                            totalCount: 1,
                        },
                    },
                };
                break;
            case 'GET_SERVER_SETTINGS':
                responseBody = { data: { settings: buildServerSettings() } };
                break;
            case 'GET_DOWNLOAD_STATUS':
                responseBody = {
                    data: { downloadStatus: { __typename: 'DownloadStatus', state: 'STOPPED', queue: [] } },
                };
                break;
            case 'GET_UPDATE_STATUS':
                responseBody = {
                    data: {
                        libraryUpdateStatus: {
                            __typename: 'LibraryUpdateStatus',
                            jobsInfo: {
                                __typename: 'LibraryUpdateStatusJobsInfo',
                                isRunning: false,
                                totalJobs: 0,
                                finishedJobs: 0,
                                skippedCategoriesCount: 0,
                                skippedMangasCount: 0,
                            },
                            categoryUpdates: [],
                            mangaUpdates: [],
                        },
                    },
                };
                break;
            case 'GET_EXTENSIONS_FETCH':
                responseBody = {
                    data: {
                        fetchExtensions: {
                            __typename: 'FetchExtensionsPayload',
                            extensions: [],
                            extensionStores: [],
                        },
                    },
                };
                break;
            case 'GET_LAST_UPDATE_TIMESTAMP':
                responseBody = {
                    data: {
                        lastUpdateTimestamp: {
                            __typename: 'LastUpdateTimestampPayload',
                            timestamp: '0',
                        },
                    },
                };
                break;
            case 'GET_SYNC_STATUS':
                responseBody = {
                    data: {
                        lastSyncStatus: {
                            __typename: 'SyncStatusPayload',
                            state: 'SUCCESS',
                            message: null,
                            timestamp: '0',
                        },
                    },
                };
                break;
            case 'GET_TRACKERS_SETTINGS':
                responseBody = {
                    data: {
                        trackers: {
                            __typename: 'TrackerNodeList',
                            nodes: [],
                        },
                    },
                };
                break;
            case 'GET_MIGRATABLE_SOURCES':
                responseBody = {
                    data: {
                        mangas: {
                            __typename: 'MangaNodeList',
                            nodes: [],
                            pageInfo: MOCK_PAGE_INFO,
                            totalCount: 0,
                        },
                    },
                };
                break;
            case 'GET_SOURCES_LIST':
                responseBody = {
                    data: {
                        sources: {
                            __typename: 'SourceNodeList',
                            nodes: [],
                            pageInfo: MOCK_PAGE_INFO,
                            totalCount: 0,
                        },
                    },
                };
                break;
            case 'GET_CATEGORIES_LIBRARY':
            case 'GET_CATEGORIES_BASE': {
                const categories = getCategories();
                responseBody = {
                    data: {
                        categories: {
                            __typename: 'CategoryNodeList',
                            nodes: categories,
                            pageInfo: MOCK_PAGE_INFO,
                            totalCount: categories.length,
                        },
                    },
                };
                break;
            }
            case 'UPDATE_CATEGORY_METADATA': {
                const preDeleted = vars?.hasPreUpdateDeletions
                    ? applyCategoryMetaDeletes(vars?.preUpdateDeleteInput?.items)
                    : [];
                const updated = vars?.hasUpdates ? applyCategoryMetaSets(vars?.updateInput?.items) : [];
                const postDeleted = vars?.hasPostUpdateDeletions
                    ? applyCategoryMetaDeletes(vars?.postUpdateDeleteInput?.items)
                    : [];
                const migrated = vars?.isMigration ? applyCategoryMetaSets(vars?.migrateInput?.items) : [];

                responseBody = {
                    data: {
                        ...(vars?.hasPreUpdateDeletions
                            ? {
                                  preUpdateDeletedMeta: {
                                      __typename: 'DeleteCategoryMetasPayload',
                                      metas: preDeleted,
                                  },
                              }
                            : {}),
                        ...(vars?.hasUpdates
                            ? {
                                  updatedMeta: {
                                      __typename: 'SetCategoryMetasPayload',
                                      metas: updated,
                                  },
                              }
                            : {}),
                        ...(vars?.hasPostUpdateDeletions
                            ? {
                                  postUpdateDeletedMeta: {
                                      __typename: 'DeleteCategoryMetasPayload',
                                      metas: postDeleted,
                                  },
                              }
                            : {}),
                        ...(vars?.isMigration
                            ? {
                                  migrationMeta: {
                                      __typename: 'SetCategoryMetasPayload',
                                      metas: migrated,
                                  },
                              }
                            : {}),
                    },
                };
                break;
            }
            case 'GET_MANGAS_COUNT': {
                const live = getLiveMangas();
                responseBody = {
                    data: {
                        mangas: {
                            __typename: 'MangaNodeList',
                            totalCount: live.length,
                        },
                    },
                };
                break;
            }
            case 'GET_MANGAS_LIBRARY':
            case 'GET_MANGAS_BASE': {
                const live = getLiveMangas();
                const catIds: number[] | undefined = vars?.condition?.categoryIds;
                const filtered = catIds ? live.filter((m) => catIds.some((id) => m._categoryIds.includes(id))) : live;
                responseBody = {
                    data: {
                        mangas: {
                            __typename: 'MangaNodeList',
                            nodes: filtered,
                            pageInfo: MOCK_PAGE_INFO,
                            totalCount: filtered.length,
                        },
                    },
                };
                break;
            }
            case 'GET_MANGA_CATEGORIES': {
                const live = getLiveMangas();
                const found = live.find((m) => m.id === Number(vars?.id)) ?? live[0];
                responseBody = {
                    data: {
                        manga: {
                            __typename: 'MangaType',
                            id: found.id,
                            categories: found.categories,
                        },
                    },
                };
                break;
            }
            case 'CHECK_FOR_SERVER_UPDATES':
                responseBody = { data: { checkForServerUpdates: [] } };
                break;
            case 'CHECK_FOR_WEBUI_UPDATE':
                responseBody = {
                    data: {
                        checkForWebUIUpdate: {
                            __typename: 'WebUIUpdateCheck',
                            channel: 'BUNDLED',
                            tag: 'r0',
                            updateAvailable: false,
                        },
                    },
                };
                break;
            case 'GET_WEBUI_UPDATE_STATUS':
                responseBody = {
                    data: {
                        getWebUIUpdateStatus: {
                            __typename: 'WebUIUpdateStatus',
                            info: { __typename: 'WebUIUpdateInfo', channel: 'BUNDLED', tag: 'r0' },
                            progress: 0,
                            state: 'IDLE',
                        },
                    },
                };
                break;
            default:
                break;
        }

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

    // 1. Open Library (defaults to Comics tab with 3 series)
    await page.goto('/library');
    await expect(page.getByText('Batman (2016)')).toBeVisible();
    await expect(page.getByText('Batman/Superman')).toBeVisible();
    await expect(page.getByText('Detective Comics (2016)')).toBeVisible();

    // 2. Create nested folders: DC -> Batman -> Rebirth, plus DC -> Superman
    await page.getByRole('button', { name: 'New folder' }).click();
    await expect(page.getByText('Category: Comics')).toBeVisible();
    await page.getByLabel('Folder name').fill('DC');
    await page.getByRole('button', { name: 'Create' }).click();

    const upButton = page.getByRole('button', { name: 'Up one folder' });
    const breadcrumb = page.getByRole('navigation', { name: 'Folder breadcrumb' });
    await expect(upButton).toBeDisabled();
    const rootBreadcrumbBox = await breadcrumb.boundingBox();
    expect(rootBreadcrumbBox).not.toBeNull();

    await page.getByRole('button', { name: /DC/ }).click();
    await expect(page.getByText('This folder is empty')).toBeVisible();
    await expect(upButton).toBeEnabled();
    const nestedBreadcrumbBox = await breadcrumb.boundingBox();
    expect(nestedBreadcrumbBox).not.toBeNull();
    expect(Math.abs(nestedBreadcrumbBox!.x - rootBreadcrumbBox!.x)).toBeLessThanOrEqual(1);

    await page.getByRole('button', { name: 'New folder' }).click();
    await expect(page.getByText('Location: Comics › DC')).toBeVisible();
    await page.getByLabel('Folder name').fill('Batman');
    await page.getByRole('button', { name: 'Create' }).click();

    await page.getByRole('button', { name: 'New folder' }).click();
    await page.getByLabel('Folder name').fill('Superman');
    await page.getByRole('button', { name: 'Create' }).click();

    await page.getByRole('button', { name: /Batman/ }).click();
    await page.getByRole('button', { name: 'New folder' }).click();
    await page.getByLabel('Folder name').fill('Rebirth');
    await page.getByRole('button', { name: 'Create' }).click();

    // Return to Comics root via breadcrumb
    await page.getByRole('navigation', { name: 'Folder breadcrumb' }).getByRole('button', { name: 'Comics' }).click();
    await expect(page.getByText('Batman (2016)')).toBeVisible();

    // 3. Move Batman (2016) into Rebirth (single-folder move) via card context menu
    const batmanCard = page.locator('a', { hasText: 'Batman (2016)' }).first();
    await batmanCard.hover();
    await batmanCard.locator('.manga-option-button').click({ force: true });
    await page.getByRole('menuitem', { name: 'Move to Folder…' }).click();
    await expect(page.getByText('Category: Comics')).toBeVisible();
    await page.getByRole('button', { name: 'Rebirth' }).click();
    await page.getByRole('button', { name: 'Move', exact: true }).click();

    // Batman (2016) is no longer in root unfiled
    await expect(page.getByText('Batman (2016)')).toHaveCount(0);

    // 4. Assign Batman/Superman to BOTH Batman and Superman (multi-folder mode)
    const crossoverCard = page.locator('a', { hasText: 'Batman/Superman' }).first();
    await crossoverCard.hover();
    await crossoverCard.locator('.manga-option-button').click({ force: true });
    await page.getByRole('menuitem', { name: 'Move to Folder…' }).click();
    await page.getByLabel('Place in multiple folders').click();
    await page.getByRole('button', { name: 'Batman' }).click();
    await page.getByRole('button', { name: 'Superman' }).click();
    await page.getByRole('button', { name: 'Save' }).click();

    // 5. Verify DC card shows deduplicated recursive counts (2 series, 2 folders, unread 5 + 4 = 9) and global thumbnail style switcher
    await expect(page.locator('[aria-label="2 series • 2 folders"]')).toBeVisible();
    const dcCard = page.getByRole('button', { name: /DC/ });
    await expect(dcCard.getByText('9', { exact: true })).toBeVisible();
    await expect(dcCard.locator('[data-thumbnail-style="comic_stack"]')).toBeVisible();

    // Switch global Folder cover style -> Card deck -> Cover grid -> verify persistence across reload
    await page.getByRole('button', { name: 'Folder cover style' }).click();
    await page.getByRole('menuitem', { name: 'Card deck' }).click();
    await expect(dcCard.locator('[data-thumbnail-style="deck_stack"]')).toBeVisible();

    await page.getByRole('button', { name: 'Folder cover style' }).click();
    await page.getByRole('menuitem', { name: 'Cover grid' }).click();
    await expect(dcCard.locator('[data-thumbnail-style="grid"]')).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: /DC/ }).locator('[data-thumbnail-style="grid"]')).toBeVisible();

    // Open DC and verify Include subfolders shows both nested series
    await page.getByRole('button', { name: /DC/ }).click();
    await page.getByRole('button', { name: 'Include subfolders' }).click();
    await expect(page.getByText('Batman (2016)')).toBeVisible();
    await expect(page.getByText('Batman/Superman')).toBeVisible();

    // Verify folders follow the active category's Library sort (A-Z desc reverses Batman / Superman)
    const getSubfolderOrder = async () =>
        page.getByRole('heading', { level: 6 }).evaluateAll((els) => els.map((el) => el.textContent?.trim() ?? ''));

    await expect.poll(getSubfolderOrder).toEqual(['Batman', 'Superman']);

    categoryMetaById.get(1)!.set('webUI_sortBy', 'alphabetically');
    categoryMetaById.get(1)!.set('webUI_sortDesc', 'true');
    await page.reload();
    await expect.poll(getSubfolderOrder).toEqual(['Superman', 'Batman']);

    categoryMetaById.get(1)!.delete('webUI_sortBy');
    categoryMetaById.get(1)!.delete('webUI_sortDesc');
    await page.reload();
    await expect.poll(getSubfolderOrder).toEqual(['Batman', 'Superman']);

    // Nest Superman inside Batman via folder options menu ("Move folder…") and verify, then move back to DC
    const supermanOptionBtn = page.getByRole('button', { name: 'Folder options' }).nth(1);
    await supermanOptionBtn.click({ force: true });
    await page.getByRole('menuitem', { name: 'Move folder…' }).click();
    await expect(page.getByText('Move folder "Superman"')).toBeVisible();
    await page.getByRole('button', { name: 'Batman', exact: true }).click();
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await expect.poll(getSubfolderOrder).toEqual(['Batman']);

    await page.getByRole('heading', { level: 6, name: 'Batman' }).click();
    await expect.poll(getSubfolderOrder).toEqual(['Rebirth', 'Superman']);

    await page.getByRole('button', { name: 'Folder options' }).nth(1).click({ force: true });
    await page.getByRole('menuitem', { name: 'Move folder…' }).click();
    await page.getByRole('button', { name: 'DC', exact: true }).click();
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await expect.poll(getSubfolderOrder).toEqual(['Rebirth']);

    await page.getByRole('navigation', { name: 'Folder breadcrumb' }).getByRole('button', { name: 'DC' }).click();
    await expect.poll(getSubfolderOrder).toEqual(['Batman', 'Superman']);

    // Toggle Flat view and verify all 3 comics appear flat
    await page.getByRole('button', { name: 'Flat view' }).click();
    await expect(page.getByText('Detective Comics (2016)')).toBeVisible();
    await page.getByRole('button', { name: 'Flat view' }).click();

    // 6. Verify folders survive page reload (persisted in server CategoryMeta), then wipe server meta & restore via JSON sidecar import
    await page.goto('/library');
    await expect(page.locator('[aria-label="2 series • 2 folders"]')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export folders JSON' }).click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();

    const exportedText = fs.readFileSync(downloadPath!, 'utf8');
    const exportedJson = JSON.parse(exportedText);
    expect(exportedJson.schemaVersion).toBe(1);
    expect(exportedJson.folders).toHaveLength(4);
    expect(exportedJson.items).toHaveLength(3);

    categoryMetaById.forEach((metaMap) => {
        [...metaMap.keys()].forEach((key) => {
            if (key.startsWith('suwayomiOrg_')) {
                metaMap.delete(key);
            }
        });
    });

    await page.goto('/library');
    await expect(page.getByText('Batman (2016)')).toBeVisible();
    await expect(page.locator('[aria-label="2 series • 2 folders"]')).toHaveCount(0);

    await page.getByRole('button', { name: 'Import folders JSON' }).click();
    await page.getByLabel('Or paste schemaVersion: 1 folders JSON sidecar').fill(exportedText);
    await expect(page.getByText('4 folders and 3 series assignments ready to import')).toBeVisible();
    await expect(page.getByText('Series resolved: 3')).toBeVisible();
    await page.getByLabel('Replace all local folders').check();
    await page.getByRole('button', { name: 'Confirm import' }).click();

    await expect(page.locator('[aria-label="2 series • 2 folders"]')).toBeVisible();

    // 7. Dormant preservation & same-category restore + manual prune
    batmanInComics = false;
    await page.reload();
    await expect(page.getByText('1 dormant')).toBeVisible();
    await expect(page.locator('[aria-label="1 series • 2 folders"]')).toBeVisible();

    // Restore Batman (2016) back into Comics -> automatically reappears in Rebirth!
    batmanInComics = true;
    await page.reload();
    await expect(page.getByText('1 dormant')).toHaveCount(0);
    await expect(page.locator('[aria-label="2 series • 2 folders"]')).toBeVisible();

    // Remove again and prune via PruneDormantDialog
    batmanInComics = false;
    await page.reload();
    await page.getByText('1 dormant').click();
    await expect(page.getByText('Dormant folder entries in "Comics"')).toBeVisible();
    await page.getByRole('button', { name: 'Prune 1 entry' }).click();
    await expect(page.getByText('1 dormant')).toHaveCount(0);
});
