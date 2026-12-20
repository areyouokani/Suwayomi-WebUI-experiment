/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { t } from '@lingui/core/macro';
import { create } from 'zustand';
import type {
    NewReadingListItemInput,
    ReadingListItemRecord,
    ReadingListRecord,
    ReadingListSidecarV1,
    ReadingListSummary,
    ResolvedReadingListItem,
    ResolverChapterNode,
    ResolverMangaNode,
} from '@/features/readingLists/ReadingLists.types.ts';
import { resolveReadingListItems } from '@/features/readingLists/resolver/readingListResolver.ts';
import {
    getReadingListDataSource,
    getReadingListRepository,
    migrateLegacyReadingListsIfNeeded,
    refreshReadingListsFromServer,
} from '@/features/readingLists/services/readingListService.ts';
import type { ReadingListImportMode } from '@/features/readingLists/storage/readingListDb.ts';
import { toUnresolvedPlaceholder } from '@/features/readingLists/utils/readingListFilters.ts';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { buildRelinkItemPatch } from '@/features/readingLists/utils/relinkHelpers.ts';

export type { ReadingListSummary };

interface ReadingListsStoreState {
    lists: ReadingListRecord[];
    listSummaries: Record<string, ReadingListSummary>;
    itemsByListId: Record<string, ReadingListItemRecord[]>;
    resolvedByListId: Record<string, ResolvedReadingListItem[]>;
    isLoadingLists: boolean;
    hasLoadedLists: boolean;
    isLoadingDetail: boolean;
    isResolving: boolean;
    error: string | null;

    loadLists: () => Promise<void>;
    createList: (input: { name: string; description?: string | null }) => Promise<ReadingListRecord>;
    updateList: (
        listId: string,
        patch: Partial<Pick<ReadingListRecord, 'name' | 'description' | 'cursorItemId'>>,
    ) => Promise<ReadingListRecord>;
    deleteList: (listId: string) => Promise<void>;
    loadListDetail: (listId: string) => Promise<void>;
    refreshResolution: (listId: string) => Promise<void>;
    moveItem: (listId: string, itemId: string, targetIndex: number) => Promise<void>;
    addItems: (listId: string, inputs: readonly NewReadingListItemInput[]) => Promise<ReadingListItemRecord[]>;
    toggleItemCompleted: (listId: string, itemId: string, completedInList: boolean) => Promise<void>;
    markItemCompletedAndAdvance: (
        listId: string,
        itemId: string,
    ) => Promise<{ list: ReadingListRecord; item: ReadingListItemRecord; nextItem: ReadingListItemRecord | null }>;
    relinkItem: (
        listId: string,
        itemId: string,
        manga: ResolverMangaNode,
        chapter: ResolverChapterNode,
    ) => Promise<ReadingListItemRecord>;
    setCursor: (listId: string, cursorItemId: string | null) => Promise<void>;
    removeItem: (listId: string, itemId: string) => Promise<void>;
    exportSidecar: (listIds?: readonly string[]) => Promise<ReadingListSidecarV1>;
    importSidecar: (
        sidecar: ReadingListSidecarV1,
        mode: ReadingListImportMode,
    ) => Promise<{ importedListIds: string[]; importedItemCount: number }>;
}

const buildSummary = (items: readonly ReadingListItemRecord[]): ReadingListSummary => ({
    totalCount: items.length,
    completedCount: items.filter((item) => item.completedInList).length,
});

const getErrorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

const mergeItemsWithExistingResolution = (
    items: readonly ReadingListItemRecord[],
    existingResolved: readonly ResolvedReadingListItem[] | undefined,
): ResolvedReadingListItem[] => {
    const existingById = new Map((existingResolved ?? []).map((entry) => [entry.item.id, entry]));

    return items.map((item) => {
        const previous = existingById.get(item.id);
        if (previous) {
            return {
                ...previous,
                item,
            };
        }

        return toUnresolvedPlaceholder(item);
    });
};

export const useReadingListsStore = create<ReadingListsStoreState>((set, get) => ({
    lists: [],
    listSummaries: {},
    itemsByListId: {},
    resolvedByListId: {},
    isLoadingLists: false,
    hasLoadedLists: false,
    isLoadingDetail: false,
    isResolving: false,
    error: null,

    async loadLists() {
        set({ isLoadingLists: true, error: null });
        try {
            const migration = await migrateLegacyReadingListsIfNeeded();
            if (migration.migrated) {
                Notifications.info(t`Migrated local reading lists to Suwayomi server`);
            }
            const repo = getReadingListRepository();
            const lists = await repo.getAllLists();
            const itemPairs = await Promise.all(
                lists.map(async (list) => ({
                    listId: list.id,
                    items: await repo.getItems(list.id),
                })),
            );

            const listSummaries: Record<string, ReadingListSummary> = {};
            itemPairs.forEach(({ listId, items }) => {
                listSummaries[listId] = buildSummary(items);
            });

            set({ lists, listSummaries, isLoadingLists: false, hasLoadedLists: true });
        } catch (err) {
            set({ isLoadingLists: false, error: getErrorText(err) });
            throw err;
        }
    },

    async createList(input) {
        const repo = getReadingListRepository();
        const created = await repo.createList(input);
        set((state) => ({
            lists: [created, ...state.lists],
            listSummaries: {
                ...state.listSummaries,
                [created.id]: { totalCount: 0, completedCount: 0 },
            },
            itemsByListId: {
                ...state.itemsByListId,
                [created.id]: [],
            },
            resolvedByListId: {
                ...state.resolvedByListId,
                [created.id]: [],
            },
        }));
        return created;
    },

    async updateList(listId, patch) {
        const repo = getReadingListRepository();
        const updated = await repo.updateList(listId, patch);
        set((state) => ({
            lists: state.lists.map((list) => (list.id === listId ? updated : list)),
        }));
        return updated;
    },

    async deleteList(listId) {
        const repo = getReadingListRepository();
        await repo.deleteList(listId);
        set((state) => {
            const { [listId]: _removedSummary, ...restSummaries } = state.listSummaries;
            const { [listId]: _removedItems, ...restItems } = state.itemsByListId;
            const { [listId]: _removedResolved, ...restResolved } = state.resolvedByListId;

            return {
                lists: state.lists.filter((list) => list.id !== listId),
                listSummaries: restSummaries,
                itemsByListId: restItems,
                resolvedByListId: restResolved,
            };
        });
    },

    async loadListDetail(listId) {
        set({ isLoadingDetail: true, error: null });
        try {
            const migration = await migrateLegacyReadingListsIfNeeded();
            if (migration.migrated) {
                Notifications.info(t`Migrated local reading lists to Suwayomi server`);
            }
            await refreshReadingListsFromServer();
            const repo = getReadingListRepository();
            const [list, items] = await Promise.all([repo.getList(listId), repo.getItems(listId)]);

            if (!list) {
                set((state) => ({
                    isLoadingDetail: false,
                    lists: state.lists.filter((existing) => existing.id !== listId),
                }));
                return;
            }

            set((state) => {
                const existsInLists = state.lists.some((existing) => existing.id === listId);
                const nextLists = existsInLists
                    ? state.lists.map((existing) => (existing.id === listId ? list : existing))
                    : [list, ...state.lists];

                return {
                    lists: nextLists,
                    listSummaries: {
                        ...state.listSummaries,
                        [listId]: buildSummary(items),
                    },
                    itemsByListId: {
                        ...state.itemsByListId,
                        [listId]: items,
                    },
                    resolvedByListId: {
                        ...state.resolvedByListId,
                        [listId]: mergeItemsWithExistingResolution(items, state.resolvedByListId[listId]),
                    },
                    isLoadingDetail: false,
                };
            });

            await get().refreshResolution(listId);
        } catch (err) {
            set({ isLoadingDetail: false, error: getErrorText(err) });
            throw err;
        }
    },

    async refreshResolution(listId) {
        const items = get().itemsByListId[listId] ?? [];
        if (!items.length) {
            set((state) => ({
                resolvedByListId: {
                    ...state.resolvedByListId,
                    [listId]: [],
                },
                isResolving: false,
            }));
            return;
        }

        set({ isResolving: true });
        try {
            const resolved = await resolveReadingListItems(items, getReadingListDataSource());
            set((state) => ({
                resolvedByListId: {
                    ...state.resolvedByListId,
                    [listId]: resolved,
                },
                isResolving: false,
            }));
        } catch (err) {
            // Keep stored snapshot metadata visible even if server is temporarily unreachable
            set({ isResolving: false, error: getErrorText(err) });
        }
    },

    async moveItem(listId, itemId, targetIndex) {
        const repo = getReadingListRepository();
        const previousItems = get().itemsByListId[listId] ?? [];
        const previousResolved = get().resolvedByListId[listId] ?? [];

        const currentIndex = previousItems.findIndex((item) => item.id === itemId);
        if (currentIndex === -1 || currentIndex === targetIndex) {
            return;
        }

        // Optimistic UI update so drag-and-drop feels instantaneous
        const clampedTarget = Math.max(0, Math.min(targetIndex, previousItems.length - 1));
        const optimisticItems = [...previousItems];
        const [movedItem] = optimisticItems.splice(currentIndex, 1);
        optimisticItems.splice(clampedTarget, 0, movedItem);

        const optimisticResolved = mergeItemsWithExistingResolution(optimisticItems, previousResolved);

        set((state) => ({
            itemsByListId: {
                ...state.itemsByListId,
                [listId]: optimisticItems,
            },
            resolvedByListId: {
                ...state.resolvedByListId,
                [listId]: optimisticResolved,
            },
        }));

        try {
            const persistedItems = await repo.moveItem(listId, itemId, clampedTarget);
            const updatedList = await repo.getList(listId);

            set((state) => ({
                lists: updatedList
                    ? state.lists.map((existing) => (existing.id === listId ? updatedList : existing))
                    : state.lists,
                itemsByListId: {
                    ...state.itemsByListId,
                    [listId]: persistedItems,
                },
                resolvedByListId: {
                    ...state.resolvedByListId,
                    [listId]: mergeItemsWithExistingResolution(persistedItems, state.resolvedByListId[listId]),
                },
            }));
        } catch (err) {
            set((state) => ({
                itemsByListId: {
                    ...state.itemsByListId,
                    [listId]: previousItems,
                },
                resolvedByListId: {
                    ...state.resolvedByListId,
                    [listId]: previousResolved,
                },
            }));
            throw err;
        }
    },

    async addItems(listId, inputs) {
        const repo = getReadingListRepository();
        const created = await repo.addItems(listId, inputs);
        const [updatedList, allItems] = await Promise.all([repo.getList(listId), repo.getItems(listId)]);

        set((state) => ({
            lists: updatedList
                ? state.lists.map((existing) => (existing.id === listId ? updatedList : existing))
                : state.lists,
            listSummaries: {
                ...state.listSummaries,
                [listId]: buildSummary(allItems),
            },
            itemsByListId: {
                ...state.itemsByListId,
                [listId]: allItems,
            },
            resolvedByListId: {
                ...state.resolvedByListId,
                [listId]: mergeItemsWithExistingResolution(allItems, state.resolvedByListId[listId]),
            },
        }));

        return created;
    },

    async toggleItemCompleted(listId, itemId, completedInList) {
        const repo = getReadingListRepository();
        const updatedItem = await repo.updateItem(itemId, { completedInList });

        set((state) => {
            const nextItems = (state.itemsByListId[listId] ?? []).map((item) =>
                item.id === itemId ? updatedItem : item,
            );
            return {
                listSummaries: {
                    ...state.listSummaries,
                    [listId]: buildSummary(nextItems),
                },
                itemsByListId: {
                    ...state.itemsByListId,
                    [listId]: nextItems,
                },
                resolvedByListId: {
                    ...state.resolvedByListId,
                    [listId]: mergeItemsWithExistingResolution(nextItems, state.resolvedByListId[listId]),
                },
            };
        });
    },

    async markItemCompletedAndAdvance(listId, itemId) {
        const repo = getReadingListRepository();
        const result = await repo.markItemCompletedAndAdvance(listId, itemId);

        set((state) => {
            const nextItems = (state.itemsByListId[listId] ?? []).map((item) =>
                item.id === itemId ? result.item : item,
            );

            return {
                lists: state.lists.map((existing) => (existing.id === listId ? result.list : existing)),
                listSummaries: {
                    ...state.listSummaries,
                    [listId]: buildSummary(nextItems),
                },
                itemsByListId: {
                    ...state.itemsByListId,
                    [listId]: nextItems,
                },
                resolvedByListId: {
                    ...state.resolvedByListId,
                    [listId]: mergeItemsWithExistingResolution(nextItems, state.resolvedByListId[listId]),
                },
            };
        });

        return result;
    },

    async relinkItem(listId, itemId, manga, chapter) {
        const repo = getReadingListRepository();
        const updatedItem = await repo.updateItem(itemId, buildRelinkItemPatch(manga, chapter));

        set((state) => {
            const nextItems = (state.itemsByListId[listId] ?? []).map((item) =>
                item.id === itemId ? updatedItem : item,
            );
            const nextResolved = (state.resolvedByListId[listId] ?? []).map((entry) => {
                if (entry.item.id !== itemId) {
                    return entry;
                }

                return {
                    item: updatedItem,
                    status: 'resolved' as const,
                    matchMethod: 'exact_id' as const,
                    manga,
                    chapter,
                    candidates: [{ manga, chapter }],
                };
            });

            return {
                itemsByListId: {
                    ...state.itemsByListId,
                    [listId]: nextItems,
                },
                resolvedByListId: {
                    ...state.resolvedByListId,
                    [listId]: nextResolved,
                },
            };
        });

        return updatedItem;
    },

    async setCursor(listId, cursorItemId) {
        await get().updateList(listId, { cursorItemId });
    },

    async removeItem(listId, itemId) {
        const repo = getReadingListRepository();
        await repo.removeItem(listId, itemId);
        const [updatedList, remainingItems] = await Promise.all([repo.getList(listId), repo.getItems(listId)]);

        set((state) => ({
            lists: updatedList
                ? state.lists.map((existing) => (existing.id === listId ? updatedList : existing))
                : state.lists,
            listSummaries: {
                ...state.listSummaries,
                [listId]: buildSummary(remainingItems),
            },
            itemsByListId: {
                ...state.itemsByListId,
                [listId]: remainingItems,
            },
            resolvedByListId: {
                ...state.resolvedByListId,
                [listId]: mergeItemsWithExistingResolution(remainingItems, state.resolvedByListId[listId]),
            },
        }));
    },

    async exportSidecar(listIds) {
        return getReadingListRepository().exportSidecar(listIds);
    },

    async importSidecar(sidecar, mode) {
        const repo = getReadingListRepository();
        const result = await repo.importSidecar(sidecar, mode ? { mode } : undefined);
        await get().loadLists();
        return result;
    },
}));
