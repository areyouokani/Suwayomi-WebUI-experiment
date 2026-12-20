/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { expect, test } from '@playwright/test';

const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const TINY_PNG_BUFFER = Buffer.from(TINY_PNG_BASE64, 'base64');

const NOW_SEC = Math.floor(Date.now() / 1000);
const YESTERDAY_SEC = NOW_SEC - 86_400;

const makeHistoryChapter = (
    id: number,
    mangaId: number,
    mangaTitle: string,
    chapterNumber: number,
    sourceOrder: number,
    lastReadAt: number,
) => ({
    __typename: 'ChapterType',
    id,
    mangaId,
    name: `Chapter ${chapterNumber}`,
    chapterNumber,
    sourceOrder,
    scanlator: 'Official',
    realUrl: null,
    isRead: true,
    isDownloaded: false,
    isBookmarked: false,
    fetchedAt: String(lastReadAt - 3600),
    uploadDate: String((lastReadAt - 7200) * 1000),
    lastReadAt: String(lastReadAt),
    manga: {
        __typename: 'MangaType',
        id: mangaId,
        title: mangaTitle,
        thumbnailUrl: `/api/v1/manga/${mangaId}/thumbnail`,
        thumbnailUrlLastFetched: '0',
        inLibrary: true,
        initialized: true,
        sourceId: '1',
        unreadCount: 0,
        downloadCount: 0,
        bookmarkCount: 0,
        hasDuplicateChapters: false,
        chapters: {
            __typename: 'ChapterNodeList',
            totalCount: 50,
        },
    },
});

const MOCK_HISTORY_CHAPTERS = [
    makeHistoryChapter(102, 10, 'Naruto', 2, 2, NOW_SEC - 60),
    makeHistoryChapter(101, 10, 'Naruto', 1, 1, NOW_SEC - 120),
    makeHistoryChapter(201, 20, 'Bleach', 24, 24, NOW_SEC - 300),
    makeHistoryChapter(301, 30, 'One Piece', 10, 10, YESTERDAY_SEC),
    makeHistoryChapter(202, 20, 'Bleach', 23, 23, YESTERDAY_SEC - 120),
];

const MOCK_PAGE_INFO = {
    __typename: 'PageInfo',
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
};

test('history smoke: delete single/grouped entry -> remove all for series -> clear entire history persists across reload', async ({
    page,
}) => {
    const globalMeta = new Map<string, string>();

    await page.route('**/api/graphql', async (route) => {
        const postData = route.request().postDataJSON() as {
            operationName?: string;
            variables?: Record<string, any>;
        };
        const { operationName, variables } = postData ?? {};

        let body: unknown = { data: {} };

        switch (operationName) {
            case 'GET_ABOUT':
                body = {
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
            case 'GET_GLOBAL_METADATAS': {
                const nodes = [...globalMeta.entries()].map(([key, value]) => ({
                    __typename: 'GlobalMetaType',
                    key,
                    value,
                }));
                body = {
                    data: {
                        metas: {
                            __typename: 'GlobalMetaNodeList',
                            nodes,
                            pageInfo: MOCK_PAGE_INFO,
                            totalCount: nodes.length,
                        },
                    },
                };
                break;
            }
            case 'UPDATE_GLOBAL_METADATA': {
                const keysToDelete = new Set<string>(variables?.postUpdateDeleteInput?.keys ?? []);
                keysToDelete.forEach((key) => globalMeta.delete(key));
                const metas: Array<{ key: string; value: string }> = variables?.updateInput?.metas ?? [];
                metas.forEach(({ key, value }) => globalMeta.set(key, value));
                body = {
                    data: {
                        ...(variables?.hasUpdates
                            ? {
                                  updatedMeta: {
                                      __typename: 'SetGlobalMetasPayload',
                                      metas: metas.map(({ key, value }) => ({
                                          __typename: 'GlobalMetaType',
                                          key,
                                          value,
                                      })),
                                  },
                              }
                            : {}),
                        ...(variables?.hasPostUpdateDeletions
                            ? {
                                  postUpdateDeletedMeta: {
                                      __typename: 'DeleteGlobalMetasPayload',
                                      metas: [],
                                  },
                              }
                            : {}),
                    },
                };
                break;
            }
            case 'GET_SERVER_SETTINGS':
                body = {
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
                break;
            case 'GET_DOWNLOAD_STATUS':
                body = {
                    data: {
                        downloadStatus: {
                            __typename: 'DownloadStatus',
                            state: 'STOPPED',
                            queue: [],
                        },
                    },
                };
                break;
            case 'GET_EXTENSIONS_FETCH':
                body = {
                    data: {
                        fetchExtensions: {
                            __typename: 'FetchExtensionsPayload',
                            extensions: [],
                            extensionStores: [],
                        },
                    },
                };
                break;
            case 'GET_CHAPTERS_HISTORY':
                body = {
                    data: {
                        chapters: {
                            __typename: 'ChapterNodeList',
                            nodes: MOCK_HISTORY_CHAPTERS,
                            pageInfo: MOCK_PAGE_INFO,
                            totalCount: MOCK_HISTORY_CHAPTERS.length,
                        },
                    },
                };
                break;
            case 'CHECK_FOR_SERVER_UPDATES':
                body = { data: { checkForServerUpdates: [] } };
                break;
            case 'CHECK_FOR_WEBUI_UPDATE':
                body = {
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
                body = {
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
                body = { data: {} };
        }

        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(body),
        });
    });

    await page.route('**/api/v1/manga/**', async (route) => {
        await route.fulfill({
            status: 200,
            contentType: 'image/png',
            body: TINY_PNG_BUFFER,
        });
    });

    await page.goto('/history');
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
    await expect(page.getByText('Naruto').first()).toBeVisible();
    await expect(page.getByText('Bleach').first()).toBeVisible();
    await expect(page.getByText('One Piece')).toBeVisible();

    // 1. Delete grouped Naruto card (2 chapters today) in 1 click
    const narutoCard = page.locator('.MuiCard-root', { hasText: 'Naruto' }).first();
    await narutoCard.getByRole('button', { name: 'Remove from history' }).click();
    await expect(page.getByText('Naruto')).toHaveCount(0);

    // 2. Remove all history for Bleach (both Today & Yesterday entries) via card overflow menu
    const bleachCard = page.locator('.MuiCard-root', { hasText: 'Bleach' }).first();
    await bleachCard.getByRole('button', { name: 'History entry options' }).click();
    await page.getByRole('menuitem', { name: 'Remove all history for this series' }).click();
    await expect(page.getByText('Bleach')).toHaveCount(0);
    await expect(page.getByText('One Piece')).toBeVisible();

    // Verify deletions persist across reload
    await page.reload();
    await expect(page.getByText('Naruto')).toHaveCount(0);
    await expect(page.getByText('Bleach')).toHaveCount(0);
    await expect(page.getByText('One Piece')).toBeVisible();

    // 3. Clear entire history from AppBar with confirmation dialog
    await page.getByRole('button', { name: 'Clear history' }).click();
    await expect(page.getByText('Clear reading history?')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Clear history' }).click();

    await expect(page.getByText('You have not read any series yet.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Clear history' })).toBeDisabled();

    // Verify cleared state persists across reload
    await page.reload();
    await expect(page.getByText('You have not read any series yet.')).toBeVisible();
});
