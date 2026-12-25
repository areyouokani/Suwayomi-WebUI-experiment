/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

export const TINY_PNG_BUFFER = Buffer.from(TINY_PNG_BASE64, 'base64');

export const MOCK_PAGE_INFO = {
    __typename: 'PageInfo',
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
};

export const DEFAULT_MOCK_SERVER_SETTINGS = {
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
    downloadConversions: [],
    maxSourcesInParallel: 6,
    globalUpdateInterval: 12,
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
    autoBackupIncludeUserSettings: true,
    localSourcePath: '',
    flareSolverrEnabled: false,
    flareSolverrUrl: '',
    flareSolverrTimeout: 60,
    flareSolverrSessionName: '',
    flareSolverrSessionTtl: 15,
    flareSolverrAsResponseFallback: false,
    databaseType: 'H2',
    databaseUrl: '',
    databaseUsername: '',
    databasePassword: '',
    databaseSchema: '',
    useHikariConnectionPool: true,
    hikariMaxPoolSize: 10,
    kcefEnabled: false,
};

export const DEFAULT_MOCK_USER_SETTINGS = {
    __typename: 'UserSettingsType',
    autoDownloadNewChapters: false,
    excludeEntryWithUnreadChapters: true,
    autoDownloadNewChaptersLimit: 0,
    autoDownloadIgnoreReUploads: false,
    serveConversions: [],
    excludeUnreadChapters: true,
    excludeNotStarted: true,
    excludeCompleted: true,
    updateMangas: false,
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
    syncDataCategories: true,
    syncDataChapters: true,
    syncDataHistory: true,
    syncDataManga: true,
    syncDataTracking: true,
    syncInterval: 0,
    syncYomiApiKey: '',
    syncYomiEnabled: false,
    syncYomiHost: '',
};

export const applyGlobalMetaDeletes = (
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

export const applyGlobalMetaSets = (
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

export const handleCommonSuwayomiGraphQL = (
    operationName: string | undefined,
    variables: Record<string, any> | undefined,
    globalMeta: Map<string, string>,
): Record<string, any> | null => {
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
                    settings: { ...DEFAULT_MOCK_SERVER_SETTINGS },
                },
            };
        case 'GET_USER_SETTINGS':
            return {
                data: {
                    userSettings: { ...DEFAULT_MOCK_USER_SETTINGS },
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
            return null;
    }
};
