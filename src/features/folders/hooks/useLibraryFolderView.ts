/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useCallback, useEffect, useMemo } from 'react';
import { StringParam, useQueryParam } from 'use-query-params';
import { SearchParam } from '@/base/Base.types.ts';
import { useLocalStorage } from '@/base/hooks/useStorage.tsx';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import type { FolderLiveMangaInfo, FolderRecord, FolderStats } from '@/features/folders/Folders.types.ts';
import { useFoldersStore } from '@/features/folders/stores/useFoldersStore.ts';
import {
    computeCategoryFolderStats,
    findDormantFolderItems,
    getFolderAncestors,
    partitionCategoryMangasForFolder,
} from '@/features/folders/utils/folderTree.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import type { MangaThumbnailInfo } from '@/features/manga/Manga.types.ts';

interface LibraryFolderCategoryInput {
    id: number;
    name: string;
}

interface LibraryFolderMangaInput extends Partial<MangaThumbnailInfo> {
    id: number;
    title: string;
    unreadCount?: number | null;
    sourceId?: string;
}

export interface LibraryFolderViewResult<TManga extends LibraryFolderMangaInput> {
    activeFolder: FolderRecord | null;
    ancestors: FolderRecord[];
    visibleSubfolders: FolderRecord[];
    visibleMangas: TManga[];
    statsByFolderId: Record<string, FolderStats>;
    liveCategoryMangas: FolderLiveMangaInfo[];
    categoryHasFolders: boolean;
    hasAnyFolders: boolean;
    includeSubfolders: boolean;
    flatView: boolean;
    dormantCount: number;
    folderFilterKey: string;
    navigateFolder: (folderId: string | null) => void;
    toggleIncludeSubfolders: () => void;
    toggleFlatView: () => void;
}

export const useLibraryFolderView = <TManga extends LibraryFolderMangaInput>(
    activeCategory: LibraryFolderCategoryInput | undefined,
    allCategoryMangas: readonly TManga[],
    filteredCategoryMangas: readonly TManga[],
    query?: string | null,
): LibraryFolderViewResult<TManga> => {
    const folders = useFoldersStore((state) => state.folders);
    const items = useFoldersStore((state) => state.items);
    const hasLoaded = useFoldersStore((state) => state.hasLoaded);
    const loadAll = useFoldersStore((state) => state.loadAll);

    const [folderQueryParam, setFolderQueryParam] = useQueryParam(SearchParam.FOLDER, StringParam);
    const [includeSubfolders, setIncludeSubfolders] = useLocalStorage<boolean>('folders-include-subfolders', false);
    const [flatView, setFlatView] = useLocalStorage<boolean>('folders-flat-view', false);

    useEffect(() => {
        if (!hasLoaded) {
            loadAll().catch(defaultPromiseErrorHandler('useLibraryFolderView::loadAll'));
        }
    }, [hasLoaded, loadAll]);

    const categoryId = activeCategory?.id;

    const liveCategoryMangas: FolderLiveMangaInfo[] = useMemo(
        () =>
            allCategoryMangas.map((manga) => ({
                id: manga.id,
                title: manga.title,
                thumbnailUrl: Mangas.getThumbnailUrl(manga),
                unreadCount: manga.unreadCount ?? 0,
                sourceId: manga.sourceId ?? null,
            })),
        [allCategoryMangas],
    );

    const categoryFolders = useMemo(
        () => (categoryId === undefined ? [] : folders.filter((folder) => folder.categoryId === categoryId)),
        [folders, categoryId],
    );

    const categoryHasFolders = categoryFolders.length > 0;
    const hasAnyFolders = folders.length > 0;

    const statsByFolderId = useMemo(
        () =>
            categoryId === undefined ? {} : computeCategoryFolderStats(folders, items, categoryId, liveCategoryMangas),
        [folders, items, categoryId, liveCategoryMangas],
    );

    const partitioned = useMemo(() => {
        if (categoryId === undefined) {
            return {
                visibleSubfolders: [] as FolderRecord[],
                visibleMangas: [...filteredCategoryMangas],
                effectiveFolderId: null,
            };
        }

        return partitionCategoryMangasForFolder(
            folders,
            items,
            categoryId,
            filteredCategoryMangas,
            folderQueryParam ?? null,
            {
                includeSubfolders,
                flatView,
                query,
            },
        );
    }, [categoryId, folders, items, filteredCategoryMangas, folderQueryParam, includeSubfolders, flatView, query]);

    const activeFolder = useMemo(
        () =>
            partitioned.effectiveFolderId
                ? (categoryFolders.find((folder) => folder.id === partitioned.effectiveFolderId) ?? null)
                : null,
        [categoryFolders, partitioned.effectiveFolderId],
    );

    const ancestors = useMemo(
        () => getFolderAncestors(categoryFolders, activeFolder?.id ?? null),
        [categoryFolders, activeFolder?.id],
    );

    const dormantCount = useMemo(() => {
        if (categoryId === undefined) {
            return 0;
        }
        const liveMap = new Map<number, ReadonlySet<number>>([
            [categoryId, new Set(allCategoryMangas.map((manga) => manga.id))],
        ]);
        return findDormantFolderItems(items, liveMap).length;
    }, [categoryId, allCategoryMangas, items]);

    const navigateFolder = useCallback(
        (folderId: string | null) => {
            setFolderQueryParam(folderId ?? undefined);
        },
        [setFolderQueryParam],
    );

    const toggleIncludeSubfolders = useCallback(() => {
        setIncludeSubfolders((prev) => !prev);
    }, [setIncludeSubfolders]);

    const toggleFlatView = useCallback(() => {
        setFlatView((prev) => !prev);
    }, [setFlatView]);

    const folderFilterKey = `${activeFolder?.id ?? 'root'}-${includeSubfolders}-${flatView}`;

    return {
        activeFolder,
        ancestors,
        visibleSubfolders: partitioned.visibleSubfolders,
        visibleMangas: partitioned.visibleMangas,
        statsByFolderId,
        liveCategoryMangas,
        categoryHasFolders,
        hasAnyFolders,
        includeSubfolders,
        flatView,
        dormantCount,
        folderFilterKey,
        navigateFolder,
        toggleIncludeSubfolders,
        toggleFlatView,
    };
};
