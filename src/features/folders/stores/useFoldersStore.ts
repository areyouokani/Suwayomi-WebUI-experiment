/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { create } from 'zustand';
import type {
    FolderDeleteMode,
    FolderImportMode,
    FolderItemRecord,
    FolderMangaSnapshotInput,
    FolderRecord,
    FolderSidecarV1,
} from '@/features/folders/Folders.types.ts';
import {
    addMangasToCategory,
    getFolderRepository,
    removeMangasFromCategory,
} from '@/features/folders/services/folderService.ts';
import {
    computeFolderCategoryMembershipPatch,
    planFolderCategoryTransfer,
} from '@/features/folders/utils/folderCategoryTransfer.ts';
import { planSeriesCategoryMembershipSync } from '@/features/folders/utils/folderCategoryContext.ts';
import { sortFoldersByPosition } from '@/features/folders/utils/folderTree.ts';

export interface FolderAssignmentCategorySync {
    sourceCategoryId: number | null;
    singleMangaCategoryIds: readonly number[] | null;
}

interface FoldersStoreState {
    folders: FolderRecord[];
    items: FolderItemRecord[];
    activeLibraryCategoryId: number | null;
    isLoading: boolean;
    hasLoaded: boolean;
    error: string | null;

    setActiveLibraryCategoryId: (categoryId: number | null) => void;
    loadAll: () => Promise<void>;
    createFolder: (input: {
        categoryId: number;
        categoryNameSnapshot: string;
        parentId?: string | null;
        name: string;
        description?: string | null;
        coverMangaId?: number | null;
        color?: string | null;
    }) => Promise<FolderRecord>;
    updateFolder: (
        folderId: string,
        patch: Partial<
            Pick<
                FolderRecord,
                'name' | 'description' | 'coverMangaId' | 'color' | 'pinned' | 'manualSort' | 'categoryNameSnapshot'
            >
        >,
    ) => Promise<FolderRecord>;
    reorderFolderItems: (folderId: string, orderedMangaIds: readonly number[]) => Promise<void>;
    moveFolder: (folderId: string, targetParentId: string | null, targetIndex?: number) => Promise<void>;
    /**
     * Moves a folder with all subfolders and filed series into another category, also moving the series'
     * server-side category membership. `liveSourceMangaIds` are the series currently in the source category.
     */
    moveFolderToCategory: (
        folderId: string,
        targetCategoryId: number,
        targetParentId: string | null,
        liveSourceMangaIds: ReadonlySet<number>,
    ) => Promise<void>;
    deleteFolder: (folderId: string, mode: FolderDeleteMode) => Promise<void>;
    moveMangasToFolder: (
        categoryId: number,
        targetFolderId: string | null,
        mangas: readonly FolderMangaSnapshotInput[],
        categorySync?: FolderAssignmentCategorySync,
    ) => Promise<FolderItemRecord[]>;
    setMangasFolders: (
        categoryId: number,
        folderIds: readonly string[],
        mangas: readonly FolderMangaSnapshotInput[],
        categorySync?: FolderAssignmentCategorySync,
    ) => Promise<FolderItemRecord[]>;
    pruneDormantItems: (itemIds: readonly string[]) => Promise<number>;
    exportSidecar: (options?: {
        categoryIds?: readonly number[];
        folderIds?: readonly string[];
    }) => Promise<FolderSidecarV1>;
    importSidecar: (
        sidecar: FolderSidecarV1,
        mode: FolderImportMode,
    ) => Promise<{ importedFolderCount: number; importedItemCount: number }>;
}

const getErrorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export const useFoldersStore = create<FoldersStoreState>((set, get) => ({
    folders: [],
    items: [],
    activeLibraryCategoryId: null,
    isLoading: false,
    hasLoaded: false,
    error: null,

    setActiveLibraryCategoryId(categoryId) {
        if (get().activeLibraryCategoryId !== categoryId) {
            set({ activeLibraryCategoryId: categoryId });
        }
    },

    async loadAll() {
        set({ isLoading: true, error: null });
        try {
            const repo = getFolderRepository();
            const { folders, items } = await repo.getAllState();
            set({ folders, items, isLoading: false, hasLoaded: true });
        } catch (err) {
            set({ isLoading: false, error: getErrorText(err) });
            throw err;
        }
    },

    async createFolder(input) {
        const repo = getFolderRepository();
        const created = await repo.createFolder(input);
        set((state) => ({
            folders: sortFoldersByPosition([...state.folders, created]),
        }));
        return created;
    },

    async updateFolder(folderId, patch) {
        const repo = getFolderRepository();
        const updated = await repo.updateFolder(folderId, patch);
        set((state) => ({
            folders: sortFoldersByPosition(state.folders.map((folder) => (folder.id === folderId ? updated : folder))),
        }));
        return updated;
    },

    async reorderFolderItems(folderId, orderedMangaIds) {
        const repo = getFolderRepository();
        const { folder: updatedFolder, items: reorderedItems } = await repo.reorderFolderItems(
            folderId,
            orderedMangaIds,
        );
        set((state) => ({
            folders: sortFoldersByPosition(
                state.folders.map((folder) => (folder.id === folderId ? updatedFolder : folder)),
            ),
            items: [...state.items.filter((item) => item.folderId !== folderId), ...reorderedItems],
        }));
    },

    async moveFolder(folderId, targetParentId, targetIndex) {
        const repo = getFolderRepository();
        const previousFolders = get().folders;
        const target = previousFolders.find((folder) => folder.id === folderId);
        if (!target) {
            return;
        }

        try {
            const updatedCategoryFolders = await repo.moveFolder(folderId, targetParentId, targetIndex);
            set((state) => ({
                folders: sortFoldersByPosition([
                    ...state.folders.filter((folder) => folder.categoryId !== target.categoryId),
                    ...updatedCategoryFolders,
                ]),
            }));
        } catch (err) {
            set({ folders: previousFolders });
            throw err;
        }
    },

    async moveFolderToCategory(folderId, targetCategoryId, targetParentId, liveSourceMangaIds) {
        const repo = getFolderRepository();
        const { folders, items } = get();
        const folder = folders.find((candidate) => candidate.id === folderId);
        if (!folder) {
            throw new Error(`Folder "${folderId}" not found`);
        }

        const sourceCategoryId = folder.categoryId;
        const preview = planFolderCategoryTransfer({
            folderId,
            sourceCategoryId,
            targetCategoryId,
            targetCategoryName: '',
            targetParentId,
            sourceFolders: folders.filter((candidate) => candidate.categoryId === sourceCategoryId),
            sourceItems: items.filter((item) => item.categoryId === sourceCategoryId),
            targetFolders: folders.filter((candidate) => candidate.categoryId === targetCategoryId),
            targetItems: items.filter((item) => item.categoryId === targetCategoryId),
            timestamp: 0,
        });
        const previewPatch = computeFolderCategoryMembershipPatch(
            preview,
            sourceCategoryId,
            targetCategoryId,
            liveSourceMangaIds,
        );

        try {
            // Add to the target category first so a failure never leaves series without a category.
            await addMangasToCategory(previewPatch.addToTarget, targetCategoryId);

            const plan = await repo.moveFolderToCategory(folderId, targetCategoryId, targetParentId);
            const patch = computeFolderCategoryMembershipPatch(
                plan,
                sourceCategoryId,
                targetCategoryId,
                liveSourceMangaIds,
            );
            await removeMangasFromCategory(patch.removeFromSource, sourceCategoryId);
        } finally {
            const state = await repo.getAllState();
            set({ folders: state.folders, items: state.items });
        }
    },

    async deleteFolder(folderId, mode) {
        const repo = getFolderRepository();
        await repo.deleteFolder(folderId, mode);
        const { folders, items } = await repo.getAllState();
        set({ folders, items });
    },

    async moveMangasToFolder(categoryId, targetFolderId, mangas, categorySync) {
        const repo = getFolderRepository();
        const mangaIds = mangas.map((m) => m.mangaId);
        const mangaIdSet = new Set(mangaIds);
        const syncPlan = categorySync
            ? planSeriesCategoryMembershipSync({
                  mangaIds,
                  targetCategoryId: categoryId,
                  sourceCategoryId: categorySync.sourceCategoryId,
                  singleMangaCategoryIds: categorySync.singleMangaCategoryIds,
              })
            : null;

        if (syncPlan && syncPlan.addToTarget.length > 0) {
            await addMangasToCategory(syncPlan.addToTarget, categoryId);
        }

        const result = await repo.moveMangasToFolder(categoryId, targetFolderId, mangas);

        const clearCatId = syncPlan?.clearFolderItemsInCategoryId ?? null;
        const hasSourceFolderItems =
            clearCatId !== null &&
            get().items.some((item) => item.categoryId === clearCatId && mangaIdSet.has(item.mangaId));
        if (clearCatId !== null && hasSourceFolderItems) {
            await repo.moveMangasToFolder(clearCatId, null, mangas);
        }

        if (syncPlan && syncPlan.removeFromCategoryIds.length > 0) {
            for (const removeCatId of syncPlan.removeFromCategoryIds) {
                // oxlint-disable-next-line no-await-in-loop
                await removeMangasFromCategory(mangaIds, removeCatId);
            }
        }

        const categoryState = await repo.getCategoryState(categoryId);
        const clearedState =
            clearCatId !== null && hasSourceFolderItems ? await repo.getCategoryState(clearCatId) : null;
        set((state) => ({
            items: [
                ...state.items.filter(
                    (item) => item.categoryId !== categoryId && (!clearedState || item.categoryId !== clearCatId),
                ),
                ...categoryState.items,
                ...(clearedState ? clearedState.items : []),
            ],
        }));
        return result;
    },

    async setMangasFolders(categoryId, folderIds, mangas, categorySync) {
        const repo = getFolderRepository();
        const mangaIds = mangas.map((m) => m.mangaId);
        const mangaIdSet = new Set(mangaIds);
        const syncPlan = categorySync
            ? planSeriesCategoryMembershipSync({
                  mangaIds,
                  targetCategoryId: categoryId,
                  sourceCategoryId: categorySync.sourceCategoryId,
                  singleMangaCategoryIds: categorySync.singleMangaCategoryIds,
              })
            : null;

        if (syncPlan && syncPlan.addToTarget.length > 0) {
            await addMangasToCategory(syncPlan.addToTarget, categoryId);
        }

        const result = await repo.setMangasFolders(categoryId, folderIds, mangas);

        const clearCatId = syncPlan?.clearFolderItemsInCategoryId ?? null;
        const hasSourceFolderItems =
            clearCatId !== null &&
            get().items.some((item) => item.categoryId === clearCatId && mangaIdSet.has(item.mangaId));
        if (clearCatId !== null && hasSourceFolderItems) {
            await repo.moveMangasToFolder(clearCatId, null, mangas);
        }

        if (syncPlan && syncPlan.removeFromCategoryIds.length > 0) {
            for (const removeCatId of syncPlan.removeFromCategoryIds) {
                // oxlint-disable-next-line no-await-in-loop
                await removeMangasFromCategory(mangaIds, removeCatId);
            }
        }

        const categoryState = await repo.getCategoryState(categoryId);
        const clearedState =
            clearCatId !== null && hasSourceFolderItems ? await repo.getCategoryState(clearCatId) : null;
        set((state) => ({
            items: [
                ...state.items.filter(
                    (item) => item.categoryId !== categoryId && (!clearedState || item.categoryId !== clearCatId),
                ),
                ...categoryState.items,
                ...(clearedState ? clearedState.items : []),
            ],
        }));
        return result;
    },

    async pruneDormantItems(itemIds) {
        const repo = getFolderRepository();
        const removed = await repo.pruneDormantItems(itemIds);
        if (removed > 0) {
            const removedSet = new Set(itemIds);
            set((state) => ({
                items: state.items.filter((item) => !removedSet.has(item.id)),
            }));
        }
        return removed;
    },

    async exportSidecar(options) {
        return getFolderRepository().exportSidecar(options);
    },

    async importSidecar(sidecar, mode) {
        const repo = getFolderRepository();
        const result = await repo.importSidecar(sidecar, { mode });
        await get().loadAll();
        return result;
    },
}));
