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
    FolderDeleteMode,
    FolderItemRecord,
    FolderMangaSnapshotInput,
    FolderRecord,
    FolderSidecarV1,
} from '@/features/folders/Folders.types.ts';
import { getFolderRepository, migrateLegacyFoldersIfNeeded } from '@/features/folders/services/folderService.ts';
import type { FolderImportMode } from '@/features/folders/storage/folderDb.ts';
import { FolderNotifications } from '@/features/folders/utils/folderNotifications.ts';
import { sortFoldersByPosition } from '@/features/folders/utils/folderTree.ts';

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
        patch: Partial<Pick<FolderRecord, 'name' | 'description' | 'coverMangaId' | 'color' | 'categoryNameSnapshot'>>,
    ) => Promise<FolderRecord>;
    moveFolder: (folderId: string, targetParentId: string | null, targetIndex?: number) => Promise<void>;
    deleteFolder: (folderId: string, mode: FolderDeleteMode) => Promise<void>;
    moveMangasToFolder: (
        categoryId: number,
        targetFolderId: string | null,
        mangas: readonly FolderMangaSnapshotInput[],
    ) => Promise<FolderItemRecord[]>;
    setMangasFolders: (
        categoryId: number,
        folderIds: readonly string[],
        mangas: readonly FolderMangaSnapshotInput[],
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
            const migration = await migrateLegacyFoldersIfNeeded();
            if (migration.migrated) {
                FolderNotifications.info(t`Migrated local folders to Suwayomi server`);
            }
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

    async deleteFolder(folderId, mode) {
        const repo = getFolderRepository();
        await repo.deleteFolder(folderId, mode);
        const { folders, items } = await repo.getAllState();
        set({ folders, items });
    },

    async moveMangasToFolder(categoryId, targetFolderId, mangas) {
        const repo = getFolderRepository();
        const result = await repo.moveMangasToFolder(categoryId, targetFolderId, mangas);
        const categoryState = await repo.getCategoryState(categoryId);
        set((state) => ({
            items: [...state.items.filter((item) => item.categoryId !== categoryId), ...categoryState.items],
        }));
        return result;
    },

    async setMangasFolders(categoryId, folderIds, mangas) {
        const repo = getFolderRepository();
        const result = await repo.setMangasFolders(categoryId, folderIds, mangas);
        const categoryState = await repo.getCategoryState(categoryId);
        set((state) => ({
            items: [...state.items.filter((item) => item.categoryId !== categoryId), ...categoryState.items],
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
