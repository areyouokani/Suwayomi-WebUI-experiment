/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { LimitFunction } from 'p-limit';
import pLimit from 'p-limit';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { createJSONStorage, devtools, persist } from 'zustand/middleware';
import uniqBy from 'lodash/fp/uniqBy';
import { plural, t } from '@lingui/core/macro';
import type {
    BulkAddEntry,
    BulkAddMatch,
    BulkAddProgress,
    BulkAddSearchOptions,
    BulkAddState,
} from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntryStatus, BulkAddPhase } from '@/features/bulkAdd/BulkAdd.types.ts';
import {
    BULK_ADD_GROUP_EXPAND_DEFAULT_STATE,
    BULK_ADD_LOCAL_STORAGE_KEY,
    BULK_ADD_MAX_MANGAS_IN_PARALLEL,
    BULK_ADD_MAX_STORED_MATCHES,
    BULK_ADD_UPDATE_CHUNK_SIZE,
    DEFAULT_BULK_ADD_STATE,
} from '@/features/bulkAdd/BulkAdd.constants.ts';
import { parseBulkTitles } from '@/features/bulkAdd/utils/parseBulkTitles.ts';
import type { RawBulkAddCandidate } from '@/features/bulkAdd/utils/bulkAddMatcher.ts';
import { buildAdvancedSearchQueries, evaluateBulkAddCandidates } from '@/features/bulkAdd/utils/bulkAddMatcher.ts';
import { BulkAddEntries } from '@/features/bulkAdd/utils/bulkAddEntries.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { GET_MIGRATION_SOURCE_MANGAS_FETCH } from '@/lib/graphql/source/SourceMutation.ts';
import type {
    GetMigrationSourceMangasFetchMutation,
    GetMigrationSourceMangasFetchMutationVariables,
    MangaMigrationFieldsFragment,
} from '@/lib/graphql/generated/graphql.ts';
import { FetchSourceMangaType } from '@/lib/graphql/generated/graphql-base.types.ts';
import type { MangaIdInfo } from '@/features/manga/Manga.types.ts';
import type { SourceIdInfo } from '@/features/source/Source.types.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import { MANGA_MIGRATION_FIELDS } from '@/lib/graphql/manga/MangaFragments.ts';
import { Sources } from '@/features/source/services/Sources.ts';
import { ZustandUtil } from '@/lib/zustand/ZustandUtil.ts';
import { AppStorage } from '@/lib/storage/AppStorage.ts';
import { ReactRouter } from '@/lib/react-router/ReactRouter.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { BrowseTab } from '@/features/browse/Browse.types.ts';

const safeLocalStorage = createJSONStorage(() => ({
    getItem: (name: string): string | null => {
        try {
            return window.localStorage.getItem(name);
        } catch {
            return null;
        }
    },
    setItem: (name: string, value: string): void => {
        try {
            window.localStorage.setItem(name, value);
        } catch {
            // Ignore QuotaExceededError for very large lists so in-memory session continues cleanly.
        }
    },
    removeItem: (name: string): void => {
        try {
            window.localStorage.removeItem(name);
        } catch {
            // Ignore storage errors
        }
    },
}));

const normalizeRehydratedState = (
    persisted: Partial<BulkAddState> | undefined,
    current: BulkAddState,
): BulkAddState => {
    if (!persisted) {
        return current;
    }

    const entries: Record<string, BulkAddEntry> = {};
    let hadInterruptedSearch = false;

    Object.entries(persisted.entries ?? {}).forEach(([id, entry]) => {
        if (entry.status === BulkAddEntryStatus.SEARCHING || entry.status === BulkAddEntryStatus.SEARCH_PENDING) {
            hadInterruptedSearch = true;
            entries[id] = {
                ...entry,
                status: BulkAddEntryStatus.SEARCH_ABORTED,
            };
        } else if (entry.status === BulkAddEntryStatus.ADDING) {
            entries[id] = {
                ...entry,
                status: BulkAddEntryStatus.MATCHED,
            };
        } else {
            entries[id] = entry;
        }
    });

    return {
        ...current,
        ...persisted,
        searchOptions: {
            ...current.searchOptions,
            ...(persisted.searchOptions ?? {}),
        },
        groupExpandState: {
            ...current.groupExpandState,
            ...(persisted.groupExpandState ?? {}),
        },
        entries,
        isAdding: false,
        isSearchStopped: persisted.isSearchStopped || hadInterruptedSearch,
    };
};

const bulkAddStore = create<BulkAddState>()(
    devtools(
        persist(
            immer(() => ({ ...DEFAULT_BULK_ADD_STATE })),
            {
                name: AppStorage.getKey(BULK_ADD_LOCAL_STORAGE_KEY),
                storage: safeLocalStorage,
                merge: (persistedState, currentState) =>
                    normalizeRehydratedState(persistedState as Partial<BulkAddState> | undefined, currentState),
            },
        ),
    ),
);

const useBulkAddStore = ZustandUtil.createStoreHook(bulkAddStore);

const useBulkAddPhase = (): BulkAddPhase => useBulkAddStore((state) => state.phase);
const useBulkAddRawInput = (): string => useBulkAddStore((state) => state.rawInput);
const useBulkAddSourceIds = (): SourceIdInfo['id'][] => useBulkAddStore((state) => state.sourceIds);
const useBulkAddSearchOptions = (): BulkAddSearchOptions => useBulkAddStore((state) => state.searchOptions);
const useBulkAddSelectedCategoryIds = (): number[] | null => useBulkAddStore((state) => state.selectedCategoryIds);
const useBulkAddEntries = (): Record<string, BulkAddEntry> => useBulkAddStore((state) => state.entries);
const useBulkAddGroupExpandState = (status: BulkAddEntryStatus): boolean =>
    useBulkAddStore((state) => state.groupExpandState[status] ?? false);
const useBulkAddIsAdding = (): boolean => useBulkAddStore((state) => state.isAdding);
const useBulkAddProgress = (): BulkAddProgress =>
    useBulkAddStore((state) => BulkAddEntries.getProgress(Object.values(state.entries)));

const toRawCandidate = (manga: MangaMigrationFieldsFragment, fallbackSourceTitle?: string): RawBulkAddCandidate => ({
    id: manga.id,
    title: manga.title,
    thumbnailUrl: manga.thumbnailUrl,
    thumbnailUrlLastFetched: manga.thumbnailUrlLastFetched,
    sourceId: manga.sourceId,
    sourceTitle: manga.source?.displayName ?? Sources.getFromCache(manga.sourceId)?.displayName ?? fallbackSourceTitle,
    artist: manga.artist,
    author: manga.author,
    latestChapterNumber: manga.highestNumberedChapter?.chapterNumber,
    inLibrary: manga.inLibrary,
});

const refreshMatchFromCache = (match: BulkAddMatch): BulkAddMatch => {
    const cached = Mangas.getFromCache<MangaMigrationFieldsFragment>(
        match.id,
        MANGA_MIGRATION_FIELDS,
        'MANGA_MIGRATION_FIELDS',
    );
    if (!cached) {
        return match;
    }

    return {
        ...match,
        title: cached.title ?? match.title,
        thumbnailUrl: cached.thumbnailUrl ?? match.thumbnailUrl,
        thumbnailUrlLastFetched: cached.thumbnailUrlLastFetched ?? match.thumbnailUrlLastFetched,
        artist: cached.artist ?? match.artist,
        author: cached.author ?? match.author,
        sourceTitle: cached.source?.displayName ?? match.sourceTitle,
        latestChapterNumber: cached.highestNumberedChapter?.chapterNumber ?? match.latestChapterNumber,
        inLibrary: cached.inLibrary ?? match.inLibrary,
    };
};

export class BulkAddManager {
    private static abortController: AbortController | null = null;
    private static entryProcessQueue = pLimit(BULK_ADD_MAX_MANGAS_IN_PARALLEL);
    private static queueBySource = new Map<SourceIdInfo['id'], LimitFunction>();
    private static abortControllerByEntry = new Map<string, AbortController>();

    private static getOrCreateSourceQueue(sourceId: SourceIdInfo['id']): LimitFunction {
        const existing = BulkAddManager.queueBySource.get(sourceId);
        if (existing) {
            return existing;
        }

        const queue = pLimit(1);
        BulkAddManager.queueBySource.set(sourceId, queue);
        return queue;
    }

    private static createAbortController(reason: string): AbortController {
        BulkAddManager.abortController?.abort(reason);
        BulkAddManager.abortController = new AbortController();
        return BulkAddManager.abortController;
    }

    private static getOrCreateAbortController(): AbortController {
        if (!BulkAddManager.abortController || BulkAddManager.abortController.signal.aborted) {
            BulkAddManager.abortController = new AbortController();
        }
        return BulkAddManager.abortController;
    }

    static getState(): BulkAddState {
        return bulkAddStore.getState();
    }

    static isSearchingActively(): boolean {
        const state = BulkAddManager.getState();
        if (state.phase !== BulkAddPhase.SEARCHING) {
            return false;
        }

        return !BulkAddEntries.isSearchComplete(Object.values(state.entries));
    }

    static setRawInput(rawInput: string): void {
        bulkAddStore.setState((draft) => {
            draft.rawInput = rawInput;
        });
    }

    static setSourceIds(sourceIds: SourceIdInfo['id'][]): void {
        bulkAddStore.setState((draft) => {
            draft.sourceIds = sourceIds;
        });
    }

    static setSearchOptions(options: Partial<BulkAddSearchOptions>): void {
        bulkAddStore.setState((draft) => {
            draft.searchOptions = {
                ...draft.searchOptions,
                ...options,
            };
        });
    }

    static setSelectedCategoryIds(categoryIds: number[]): void {
        bulkAddStore.setState((draft) => {
            draft.selectedCategoryIds = categoryIds;
        });
    }

    static async startSearch(
        rawInput: string,
        sourceIds: SourceIdInfo['id'][],
        options: BulkAddSearchOptions,
    ): Promise<void> {
        const parsed = parseBulkTitles(rawInput, { stripIssueNumbers: options.stripIssueNumbers });
        if (!parsed.titles.length || !sourceIds.length) {
            return;
        }

        const runPrefix = `${Date.now().toString(36)}`;
        const entries: Record<string, BulkAddEntry> = {};
        const entryOrder: string[] = [];

        parsed.titles.forEach((item, index) => {
            const id = `${runPrefix}-${index}`;
            entryOrder.push(id);
            entries[id] = {
                id,
                order: index,
                lineNumber: item.lineNumber,
                query: item.title,
                rawLine: item.rawLine,
                status: BulkAddEntryStatus.SEARCH_PENDING,
                searchMatches: [],
                manualMatches: [],
                selectedMatchMangaId: null,
                selectedMatchMangaIds: [],
                selectedMatchSourceId: null,
                ambiguityReason: undefined,
                error: undefined,
                isExcluded: false,
                areMatchesExpanded: false,
                isManualSelection: false,
            };
        });

        bulkAddStore.setState((draft) => {
            draft.phase = BulkAddPhase.SEARCHING;
            draft.rawInput = rawInput;
            draft.sourceIds = [...sourceIds];
            draft.searchOptions = { ...options };
            draft.entries = entries;
            draft.entryOrder = entryOrder;
            draft.startedAt = Date.now();
            draft.isSearchStopped = false;
            draft.isAdding = false;
            draft.groupExpandState = { ...BULK_ADD_GROUP_EXPAND_DEFAULT_STATE };
        });

        ReactRouter.navigate(AppRoutes.bulkAdd.path);

        await BulkAddManager.runSearchForEntries(entryOrder);
    }

    private static async fetchSourceCandidates(
        sourceId: SourceIdInfo['id'],
        query: string,
        options: BulkAddSearchOptions,
        signal: AbortSignal,
    ): Promise<RawBulkAddCandidate[]> {
        signal.throwIfAborted();

        const runQuery = async (searchQuery: string): Promise<MangaMigrationFieldsFragment[]> => {
            signal.throwIfAborted();
            const response = await BulkAddManager.getOrCreateSourceQueue(sourceId)(() =>
                requestManager.graphQLClient.client.mutate<
                    GetMigrationSourceMangasFetchMutation,
                    GetMigrationSourceMangasFetchMutationVariables
                >({
                    mutation: GET_MIGRATION_SOURCE_MANGAS_FETCH,
                    variables: {
                        input: {
                            source: sourceId,
                            query: searchQuery,
                            page: 1,
                            type: FetchSourceMangaType.Search,
                        },
                    },
                    context: { fetchOptions: { signal } },
                }),
            );

            return response.data?.fetchSourceManga?.mangas ?? [];
        };

        const primaryResults = await runQuery(query);
        let combined = primaryResults;

        if (options.performAdvancedSearch && primaryResults.length === 0) {
            const extraQueries = buildAdvancedSearchQueries(query).slice(1);
            for (const extraQuery of extraQueries) {
                signal.throwIfAborted();
                try {
                    // oxlint-disable-next-line no-await-in-loop
                    const extraResults = await runQuery(extraQuery);
                    combined = [...combined, ...extraResults];
                } catch {
                    // Keep going if one keyword sub-query fails
                }
            }
        }

        const uniqueResults = uniqBy('id', combined);
        const fallbackSourceTitle = Sources.getFromCache(sourceId)?.displayName;

        return uniqueResults.map((manga) => toRawCandidate(manga, fallbackSourceTitle));
    }

    private static async enrichCandidatesWithDetails(
        candidates: BulkAddMatch[],
        signal: AbortSignal,
    ): Promise<BulkAddMatch[]> {
        const toRefresh = candidates.slice(0, 5);
        const refreshedMap = new Map<number, BulkAddMatch>();

        for (const candidate of toRefresh) {
            if (signal.aborted) {
                break;
            }
            try {
                // oxlint-disable-next-line no-await-in-loop
                const res = await BulkAddManager.getOrCreateSourceQueue(candidate.sourceId)(
                    () =>
                        requestManager.refreshManga(candidate.id, {
                            awaitRefetchQueries: false,
                            context: { fetchOptions: { signal } },
                        }).response,
                );
                const fetched = res.data?.fetchMangaAndChapters?.manga;
                if (fetched) {
                    refreshedMap.set(candidate.id, {
                        ...candidate,
                        title: fetched.title ?? candidate.title,
                        artist: fetched.artist ?? candidate.artist,
                        author: fetched.author ?? candidate.author,
                        thumbnailUrl: fetched.thumbnailUrl ?? candidate.thumbnailUrl,
                        thumbnailUrlLastFetched: fetched.thumbnailUrlLastFetched ?? candidate.thumbnailUrlLastFetched,
                        latestChapterNumber:
                            fetched.highestNumberedChapter?.chapterNumber ?? candidate.latestChapterNumber,
                        inLibrary: fetched.inLibrary ?? candidate.inLibrary,
                    });
                }
            } catch {
                // Ignore refresh errors and keep search snapshot data
            }
        }

        return candidates.map((candidate) => refreshedMap.get(candidate.id) ?? candidate);
    }

    private static async searchSingleEntry(entryId: string, mainSignal: AbortSignal): Promise<void> {
        const state = BulkAddManager.getState();
        const entry = state.entries[entryId];
        if (!entry || entry.isManualSelection || entry.status === BulkAddEntryStatus.ADDED) {
            return;
        }

        const entryController = new AbortController();
        const signal = AbortSignal.any([mainSignal, entryController.signal]);

        BulkAddManager.abortControllerByEntry.get(entryId)?.abort('restart');
        BulkAddManager.abortControllerByEntry.set(entryId, entryController);

        bulkAddStore.setState((draft) => {
            const draftEntry = draft.entries[entryId];
            if (!draftEntry) {
                return;
            }
            draftEntry.status = BulkAddEntryStatus.SEARCHING;
            draftEntry.error = undefined;
            draftEntry.ambiguityReason = undefined;
            draftEntry.searchMatches = [];
            draftEntry.selectedMatchMangaId = null;
            draftEntry.selectedMatchMangaIds = [];
            draftEntry.selectedMatchSourceId = null;
            draftEntry.areMatchesExpanded = false;
        });

        try {
            const { sourceIds, searchOptions } = BulkAddManager.getState();
            const accumulatedCandidates: RawBulkAddCandidate[] = [];
            let succeededSourceCount = 0;
            let lastError: unknown;

            for (const sourceId of sourceIds) {
                signal.throwIfAborted();

                try {
                    // oxlint-disable-next-line no-await-in-loop
                    const sourceCandidates = await BulkAddManager.fetchSourceCandidates(
                        sourceId,
                        entry.query,
                        searchOptions,
                        signal,
                    );
                    succeededSourceCount += 1;
                    accumulatedCandidates.push(...sourceCandidates);

                    // Short-circuit lower-priority fallback sources if we already have an unambiguous match
                    const interim = evaluateBulkAddCandidates(entry.query, accumulatedCandidates, {
                        autoMatchYearEdition: searchOptions.autoMatchYearEdition,
                        sourcePriorityOrder: sourceIds,
                        maxStoredMatches: BULK_ADD_MAX_STORED_MATCHES,
                    });

                    if (
                        interim.status === BulkAddEntryStatus.MATCHED ||
                        interim.status === BulkAddEntryStatus.ALREADY_IN_LIBRARY
                    ) {
                        break;
                    }
                } catch (err) {
                    if (signal.aborted) {
                        throw err;
                    }
                    lastError = err;
                }
            }

            if (succeededSourceCount === 0 && lastError) {
                throw lastError;
            }

            signal.throwIfAborted();

            const evaluated = evaluateBulkAddCandidates(entry.query, accumulatedCandidates, {
                autoMatchYearEdition: searchOptions.autoMatchYearEdition,
                sourcePriorityOrder: sourceIds,
                maxStoredMatches: BULK_ADD_MAX_STORED_MATCHES,
            });

            let finalMatches = evaluated.matches;
            if (searchOptions.fetchDetails && finalMatches.length > 0) {
                finalMatches = await BulkAddManager.enrichCandidatesWithDetails(finalMatches, signal);
            }

            const finalSelected = evaluated.selectedMatch
                ? (finalMatches.find((m) => m.id === evaluated.selectedMatch?.id) ?? evaluated.selectedMatch)
                : null;

            const finalStatus = (() => {
                if (finalSelected) {
                    return finalSelected.inLibrary ? BulkAddEntryStatus.ALREADY_IN_LIBRARY : BulkAddEntryStatus.MATCHED;
                }
                return evaluated.status;
            })();

            bulkAddStore.setState((draft) => {
                const draftEntry = draft.entries[entryId];
                if (!draftEntry || draftEntry.isManualSelection) {
                    return;
                }

                draftEntry.status = finalStatus;
                draftEntry.searchMatches = finalMatches;
                draftEntry.selectedMatchMangaId = finalSelected?.id ?? null;
                draftEntry.selectedMatchMangaIds = finalSelected ? [finalSelected.id] : [];
                draftEntry.selectedMatchSourceId = finalSelected?.sourceId ?? null;
                draftEntry.ambiguityReason = evaluated.ambiguityReason;
                draftEntry.error = undefined;
            });
        } catch (error) {
            if (signal.aborted) {
                bulkAddStore.setState((draft) => {
                    const draftEntry = draft.entries[entryId];
                    if (draftEntry && BulkAddEntries.isSearching(draftEntry)) {
                        draftEntry.status = BulkAddEntryStatus.SEARCH_ABORTED;
                    }
                });
                return;
            }

            bulkAddStore.setState((draft) => {
                const draftEntry = draft.entries[entryId];
                if (!draftEntry || draftEntry.isManualSelection) {
                    return;
                }
                draftEntry.status = BulkAddEntryStatus.SEARCH_FAILED;
                draftEntry.error = getErrorMessage(error);
            });
        } finally {
            BulkAddManager.abortControllerByEntry.delete(entryId);
        }
    }

    private static async runSearchForEntries(entryIds: string[]): Promise<void> {
        const { signal } = BulkAddManager.createAbortController('new_search');

        bulkAddStore.setState((draft) => {
            draft.isSearchStopped = false;
            entryIds.forEach((id) => {
                const entry = draft.entries[id];
                if (entry) {
                    entry.status = BulkAddEntryStatus.SEARCH_PENDING;
                    entry.error = undefined;
                }
            });
        });

        const promises = entryIds.map((entryId) =>
            BulkAddManager.entryProcessQueue(async () => {
                if (signal.aborted) {
                    bulkAddStore.setState((draft) => {
                        const entry = draft.entries[entryId];
                        if (entry && BulkAddEntries.isSearching(entry)) {
                            entry.status = BulkAddEntryStatus.SEARCH_ABORTED;
                        }
                    });
                    return;
                }

                await BulkAddManager.searchSingleEntry(entryId, signal);
            }),
        );

        try {
            await Promise.allSettled(promises);
        } finally {
            const entries = Object.values(BulkAddManager.getState().entries);
            if (BulkAddEntries.isSearchComplete(entries)) {
                const progress = BulkAddEntries.getProgress(entries);
                const allFailed = progress.failed === progress.total && progress.total > 0;

                bulkAddStore.setState((draft) => {
                    draft.groupExpandState = {
                        ...draft.groupExpandState,
                        [BulkAddEntryStatus.SEARCHING]: false,
                        [BulkAddEntryStatus.AMBIGUOUS]: progress.ambiguous > 0,
                        [BulkAddEntryStatus.MATCHED]: progress.matched > 0,
                        [BulkAddEntryStatus.SEARCH_NO_MATCH]:
                            progress.noMatch > 0 && progress.ambiguous === 0 && progress.matched === 0,
                        [BulkAddEntryStatus.SEARCH_FAILED]:
                            allFailed || (progress.failed > 0 && progress.matched === 0),
                    };
                });
            }
        }
    }

    static stopSearch(): void {
        BulkAddManager.abortController?.abort('user_stopped');
        BulkAddManager.abortControllerByEntry.forEach((controller) => controller.abort('user_stopped'));
        BulkAddManager.abortControllerByEntry.clear();

        bulkAddStore.setState((draft) => {
            draft.isSearchStopped = true;
            Object.keys(draft.entries).forEach((entryId) => {
                if (BulkAddEntries.isSearching(draft.entries[entryId])) {
                    draft.entries[entryId].status = BulkAddEntryStatus.SEARCH_ABORTED;
                }
            });
            const entries = Object.values(draft.entries);
            const progress = BulkAddEntries.getProgress(entries);
            draft.groupExpandState = {
                ...draft.groupExpandState,
                [BulkAddEntryStatus.SEARCHING]: false,
                [BulkAddEntryStatus.AMBIGUOUS]: progress.ambiguous > 0,
                [BulkAddEntryStatus.MATCHED]: progress.matched > 0,
            };
        });
    }

    static abortEntry(entryId: string): void {
        BulkAddManager.abortControllerByEntry.get(entryId)?.abort('user_aborted_entry');
        bulkAddStore.setState((draft) => {
            const entry = draft.entries[entryId];
            if (entry && BulkAddEntries.isSearching(entry)) {
                entry.status = BulkAddEntryStatus.SEARCH_ABORTED;
            }
        });
    }

    static async retryEntry(entryId: string): Promise<void> {
        const entry = BulkAddManager.getState().entries[entryId];
        if (!entry) {
            return;
        }

        if (entry.status === BulkAddEntryStatus.ADD_FAILED) {
            await BulkAddManager.addEntriesToLibrary([entryId]);
            return;
        }

        const { signal } = BulkAddManager.getOrCreateAbortController();
        bulkAddStore.setState((draft) => {
            const draftEntry = draft.entries[entryId];
            if (draftEntry) {
                draftEntry.status = BulkAddEntryStatus.SEARCH_PENDING;
                draftEntry.error = undefined;
                draftEntry.isManualSelection = false;
            }
        });

        await BulkAddManager.entryProcessQueue(() => BulkAddManager.searchSingleEntry(entryId, signal));
    }

    static async retryIncompleteEntries(): Promise<void> {
        const entries = Object.values(BulkAddManager.getState().entries);
        const retryIds = entries
            .filter((entry) =>
                BulkAddEntries.hasStatus(entry, BulkAddEntryStatus.SEARCH_FAILED, BulkAddEntryStatus.SEARCH_ABORTED),
            )
            .map((entry) => entry.id);

        if (!retryIds.length) {
            return;
        }

        await BulkAddManager.runSearchForEntries(retryIds);
    }

    static selectMatch(entryId: string, targetMangaId: MangaIdInfo['id'], targetSourceId: SourceIdInfo['id']): void {
        bulkAddStore.setState((draft) => {
            const entry = draft.entries[entryId];
            if (!entry) {
                return;
            }

            const chosen =
                entry.searchMatches.find((m) => m.id === targetMangaId) ??
                entry.manualMatches.find((m) => m.id === targetMangaId);

            entry.selectedMatchMangaId = targetMangaId;
            entry.selectedMatchMangaIds = [targetMangaId];
            entry.selectedMatchSourceId = targetSourceId;
            entry.isManualSelection = true;
            entry.areMatchesExpanded = false;
            entry.error = undefined;
            entry.ambiguityReason = undefined;
            entry.status = chosen?.inLibrary ? BulkAddEntryStatus.ALREADY_IN_LIBRARY : BulkAddEntryStatus.MATCHED;
        });
    }

    static toggleMatchSelection(entryId: string, targetMangaId: number, targetSourceId: string): void {
        bulkAddStore.setState((draft) => {
            const entry = draft.entries[entryId];
            if (!entry) {
                return;
            }

            const allMatches = BulkAddEntries.getAllMatches(entry);
            const currentIds = BulkAddEntries.getSelectedMatchIds(entry);
            const nextIds = currentIds.includes(targetMangaId)
                ? currentIds.filter((id) => id !== targetMangaId)
                : [...currentIds, targetMangaId];

            const byId = new Map(allMatches.map((m) => [m.id, m]));
            const nextMatches = nextIds.map((id) => byId.get(id)).filter((m): m is BulkAddMatch => !!m);

            entry.selectedMatchMangaIds = nextIds;
            entry.selectedMatchMangaId = nextMatches[0]?.id ?? null;
            entry.selectedMatchSourceId = nextMatches[0]?.sourceId ?? (nextIds.length ? targetSourceId : null);
            entry.isManualSelection = nextIds.length > 0;
            entry.areMatchesExpanded = true;
            entry.error = undefined;
            entry.ambiguityReason = undefined;

            if (nextMatches.length === 0) {
                entry.status =
                    allMatches.length > 0 ? BulkAddEntryStatus.AMBIGUOUS : BulkAddEntryStatus.SEARCH_NO_MATCH;
            } else if (nextMatches.every((m) => m.inLibrary)) {
                entry.status = BulkAddEntryStatus.ALREADY_IN_LIBRARY;
            } else {
                entry.status = BulkAddEntryStatus.MATCHED;
            }
        });
    }

    static setSelectedMatches(entryId: string, mangaIds: number[]): void {
        bulkAddStore.setState((draft) => {
            const entry = draft.entries[entryId];
            if (!entry) {
                return;
            }

            const allMatches = BulkAddEntries.getAllMatches(entry);
            const byId = new Map(allMatches.map((m) => [m.id, m]));
            const uniqueIds = [...new Set(mangaIds)].filter((id) => byId.has(id));
            const nextMatches = uniqueIds.map((id) => byId.get(id)!);

            entry.selectedMatchMangaIds = uniqueIds;
            entry.selectedMatchMangaId = nextMatches[0]?.id ?? null;
            entry.selectedMatchSourceId = nextMatches[0]?.sourceId ?? null;
            entry.isManualSelection = uniqueIds.length > 0;
            entry.areMatchesExpanded = true;
            entry.error = undefined;
            entry.ambiguityReason = undefined;

            if (nextMatches.length === 0) {
                entry.status =
                    allMatches.length > 0 ? BulkAddEntryStatus.AMBIGUOUS : BulkAddEntryStatus.SEARCH_NO_MATCH;
            } else if (nextMatches.every((m) => m.inLibrary)) {
                entry.status = BulkAddEntryStatus.ALREADY_IN_LIBRARY;
            } else {
                entry.status = BulkAddEntryStatus.MATCHED;
            }
        });
    }

    static selectManualMatches(entryId: string, matches: BulkAddMatch[]): void {
        BulkAddManager.abortControllerByEntry.get(entryId)?.abort('manual_match_selected');

        bulkAddStore.setState((draft) => {
            const entry = draft.entries[entryId];
            if (!entry) {
                return;
            }

            const dedupedMatches: BulkAddMatch[] = [];
            const seenIds = new Set<number>();
            matches.forEach((match) => {
                if (!seenIds.has(match.id)) {
                    seenIds.add(match.id);
                    dedupedMatches.push(match);
                }
            });

            dedupedMatches.forEach((match) => {
                const existsInSearch = entry.searchMatches.some((m) => m.id === match.id);
                const existsInManual = entry.manualMatches.some((m) => m.id === match.id);
                if (!existsInSearch && !existsInManual) {
                    entry.manualMatches = [match, ...entry.manualMatches];
                }
            });

            const uniqueIds = dedupedMatches.map((m) => m.id);
            entry.selectedMatchMangaIds = uniqueIds;
            entry.selectedMatchMangaId = dedupedMatches[0]?.id ?? null;
            entry.selectedMatchSourceId = dedupedMatches[0]?.sourceId ?? null;
            entry.isManualSelection = true;
            entry.areMatchesExpanded = false;
            entry.error = undefined;
            entry.ambiguityReason = undefined;

            const allMatches = BulkAddEntries.getAllMatches(entry);
            if (dedupedMatches.length === 0) {
                entry.status =
                    allMatches.length > 0 ? BulkAddEntryStatus.AMBIGUOUS : BulkAddEntryStatus.SEARCH_NO_MATCH;
            } else if (dedupedMatches.every((m) => m.inLibrary)) {
                entry.status = BulkAddEntryStatus.ALREADY_IN_LIBRARY;
            } else {
                entry.status = BulkAddEntryStatus.MATCHED;
            }
        });
    }

    static selectManualMatch(entryId: string, match: BulkAddMatch): void {
        BulkAddManager.selectManualMatches(entryId, [match]);
    }

    static openManualSearch(entryId: string, query: string): void {
        ReactRouter.navigate(AppRoutes.bulkAdd.children.manualSearch.path(entryId, query));
    }

    static excludeEntry(entryId: string): void {
        bulkAddStore.setState((draft) => {
            const entry = draft.entries[entryId];
            if (entry) {
                entry.isExcluded = true;
            }
        });
    }

    static includeEntry(entryId: string): void {
        bulkAddStore.setState((draft) => {
            const entry = draft.entries[entryId];
            if (entry) {
                entry.isExcluded = false;
            }
        });
    }

    static setEntryMatchesExpandState(entryId: string, expanded: boolean): void {
        bulkAddStore.setState((draft) => {
            const entry = draft.entries[entryId];
            if (entry) {
                entry.areMatchesExpanded = expanded;
            }
        });
    }

    static setAllEntriesExpandedForStatus(status: BulkAddEntryStatus, expanded: boolean): void {
        bulkAddStore.setState((draft) => {
            Object.keys(draft.entries).forEach((entryId) => {
                if (draft.entries[entryId].status === status) {
                    draft.entries[entryId].areMatchesExpanded = expanded;
                }
            });
        });
    }

    static setGroupExpandState(status: BulkAddEntryStatus, expanded: boolean): void {
        bulkAddStore.setState((draft) => {
            draft.groupExpandState[status] = expanded;
        });
    }

    static getUpToDateEntry(entry: BulkAddEntry): BulkAddEntry {
        let changed = false;
        const nextSearchMatches = entry.searchMatches.map((m) => {
            const refreshed = refreshMatchFromCache(m);
            if (refreshed !== m && refreshed.inLibrary !== m.inLibrary) {
                changed = true;
            }
            return refreshed;
        });
        const nextManualMatches = entry.manualMatches.map((m) => {
            const refreshed = refreshMatchFromCache(m);
            if (refreshed !== m && refreshed.inLibrary !== m.inLibrary) {
                changed = true;
            }
            return refreshed;
        });

        if (!changed) {
            return entry;
        }

        return {
            ...entry,
            searchMatches: nextSearchMatches,
            manualMatches: nextManualMatches,
        };
    }

    static async addMatchedToLibrary(categoryIds?: number[]): Promise<{ addedCount: number; failedCount: number }> {
        const entries = Object.values(BulkAddManager.getState().entries);
        const addableIds = BulkAddEntries.getAddable(entries).map((entry) => entry.id);
        return BulkAddManager.addEntriesToLibrary(addableIds, categoryIds);
    }

    private static async addEntriesToLibrary(
        entryIds: string[],
        categoryIdsOverride?: number[],
    ): Promise<{ addedCount: number; failedCount: number }> {
        const state = BulkAddManager.getState();
        if (state.isAdding || !entryIds.length) {
            return { addedCount: 0, failedCount: 0 };
        }

        const targetEntries = entryIds
            .map((id) => state.entries[id])
            .filter((entry): entry is BulkAddEntry => !!entry && BulkAddEntries.getAddableMatches(entry).length > 0);

        if (!targetEntries.length) {
            return { addedCount: 0, failedCount: 0 };
        }

        const addableIdsByEntry = new Map<string, number[]>(
            targetEntries.map((entry) => [entry.id, BulkAddEntries.getAddableMatches(entry).map((match) => match.id)]),
        );

        const categoryIds = categoryIdsOverride ?? state.selectedCategoryIds ?? [];
        const uniqueMangaIds = [...new Set([...addableIdsByEntry.values()].flat())];

        bulkAddStore.setState((draft) => {
            draft.isAdding = true;
            targetEntries.forEach((entry) => {
                const draftEntry = draft.entries[entry.id];
                if (draftEntry) {
                    draftEntry.status = BulkAddEntryStatus.ADDING;
                    draftEntry.error = undefined;
                }
            });
        });

        let addedCount = 0;
        let failedCount = 0;
        const succeededIds = new Set<number>();
        const failedErrorsById = new Map<number, string>();

        try {
            for (let i = 0; i < uniqueMangaIds.length; i += BULK_ADD_UPDATE_CHUNK_SIZE) {
                const chunkIds = uniqueMangaIds.slice(i, i + BULK_ADD_UPDATE_CHUNK_SIZE);
                const chunkIdSet = new Set(chunkIds);

                try {
                    // oxlint-disable-next-line no-await-in-loop
                    await requestManager.updateMangas(chunkIds, {
                        updateMangas: { inLibrary: true },
                        updateMangasCategories: categoryIds.length ? { addToCategories: categoryIds } : undefined,
                    }).response;

                    chunkIds.forEach((id) => succeededIds.add(id));
                    addedCount += chunkIds.length;

                    bulkAddStore.setState((draft) => {
                        // Mark inLibrary = true on every stored match referencing these manga IDs
                        Object.keys(draft.entries).forEach((entryId) => {
                            const draftEntry = draft.entries[entryId];
                            draftEntry.searchMatches = draftEntry.searchMatches.map((match) =>
                                chunkIdSet.has(match.id) ? { ...match, inLibrary: true } : match,
                            );
                            draftEntry.manualMatches = draftEntry.manualMatches.map((match) =>
                                chunkIdSet.has(match.id) ? { ...match, inLibrary: true } : match,
                            );
                        });
                    });
                } catch (err) {
                    const errorMessage = getErrorMessage(err);
                    chunkIds.forEach((id) => failedErrorsById.set(id, errorMessage));
                    failedCount += chunkIds.length;
                }
            }

            bulkAddStore.setState((draft) => {
                targetEntries.forEach((entry) => {
                    const draftEntry = draft.entries[entry.id];
                    if (!draftEntry) {
                        return;
                    }
                    const entryAddableIds = addableIdsByEntry.get(entry.id) ?? [];
                    const firstFailedId = entryAddableIds.find((id) => failedErrorsById.has(id));
                    if (firstFailedId !== undefined) {
                        draftEntry.status = BulkAddEntryStatus.ADD_FAILED;
                        draftEntry.error = failedErrorsById.get(firstFailedId);
                    } else if (entryAddableIds.every((id) => succeededIds.has(id))) {
                        draftEntry.status = BulkAddEntryStatus.ADDED;
                        draftEntry.error = undefined;
                    }
                });
            });
        } finally {
            bulkAddStore.setState((draft) => {
                draft.isAdding = false;
                if (addedCount > 0) {
                    draft.groupExpandState[BulkAddEntryStatus.ADDED] = true;
                }
                if (failedCount > 0) {
                    draft.groupExpandState[BulkAddEntryStatus.ADD_FAILED] = true;
                }
            });
        }

        if (addedCount > 0 && failedCount === 0) {
            Notifications.success(
                plural(addedCount, {
                    one: 'Added # series to library',
                    other: 'Added # series to library',
                }),
            );
        } else if (addedCount > 0 && failedCount > 0) {
            Notifications.warn(t`Added ${addedCount} series to library (${failedCount} failed)`);
        } else if (failedCount > 0) {
            Notifications.error(t`Could not add series to library`);
        }

        return { addedCount, failedCount };
    }

    static reset(preserveInput: boolean = false): void {
        BulkAddManager.abortController?.abort('reset');
        BulkAddManager.abortController = null;
        BulkAddManager.abortControllerByEntry.forEach((controller) => controller.abort('reset'));
        BulkAddManager.abortControllerByEntry.clear();

        const current = BulkAddManager.getState();

        bulkAddStore.setState({
            ...DEFAULT_BULK_ADD_STATE,
            rawInput: preserveInput ? current.rawInput : '',
            sourceIds: preserveInput ? current.sourceIds : [],
            searchOptions: preserveInput ? current.searchOptions : { ...DEFAULT_BULK_ADD_STATE.searchOptions },
            selectedCategoryIds: current.selectedCategoryIds,
        });

        ReactRouter.navigate(AppRoutes.browse.path(BrowseTab.BULK_ADD));
    }

    static usePhase = useBulkAddPhase;
    static useRawInput = useBulkAddRawInput;
    static useSourceIds = useBulkAddSourceIds;
    static useSearchOptions = useBulkAddSearchOptions;
    static useSelectedCategoryIds = useBulkAddSelectedCategoryIds;
    static useEntries = useBulkAddEntries;
    static useGroupExpandState = useBulkAddGroupExpandState;
    static useIsAdding = useBulkAddIsAdding;
    static useProgress = useBulkAddProgress;
}
