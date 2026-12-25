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
import type { CategoryIdInfo } from '@/features/category/Category.types.ts';
import { useGetCategoryMetadata } from '@/features/category/services/CategoryMetadata.ts';
import type { FolderLiveMangaInfo, FolderRecord, FolderStats } from '@/features/folders/Folders.types.ts';
import { useFoldersStore } from '@/features/folders/stores/useFoldersStore.ts';
import {
    computeCategoryFolderStats,
    findDormantFolderItems,
    getFolderAncestors,
    partitionCategoryMangasForFolder,
    sortFolderMangasByItemPosition,
    sortFoldersForLibrary,
} from '@/features/folders/utils/folderTree.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import type { MangaThumbnailInfo } from '@/features/manga/Manga.types.ts';
import type { GqlMetaHolder } from '@/features/metadata/Metadata.types.ts';

interface LibraryFolderCategoryInput extends CategoryIdInfo, GqlMetaHolder {
    name: string;
}

interface LibraryFolderMangaInput extends Partial<MangaThumbnailInfo> {
    id: number;
    title: string;
    unreadCount?: number | null;
    sourceId?: string;
    inLibraryAt?: string | number | null;
    chapters?: { totalCount?: number | null } | null;
    lastReadChapter?: { lastReadAt?: string | number | null } | null;
    latestFetchedChapter?: { fetchedAt?: string | number | null } | null;
    latestUploadedChapter?: { uploadDate?: string | number | null } | null;
}

const DEFAULT_CATEGORY: CategoryIdInfo = { id: -1 };

const toNumericTimestamp = (value: string | number | null | undefined): number => {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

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
    const setActiveLibraryCategoryId = useFoldersStore((state) => state.setActiveLibraryCategoryId);

    const { sortBy, sortDesc } = useGetCategoryMetadata(activeCategory ?? DEFAULT_CATEGORY);

    const [folderQueryParam, setFolderQueryParam] = useQueryParam(SearchParam.FOLDER, StringParam);
    const [includeSubfolders, setIncludeSubfolders] = useLocalStorage<boolean>('folders-include-subfolders', false);
    const [flatView, setFlatView] = useLocalStorage<boolean>('folders-flat-view', false);

    useEffect(() => {
        if (!hasLoaded) {
            loadAll().catch(defaultPromiseErrorHandler('useLibraryFolderView::loadAll'));
        }
    }, [hasLoaded, loadAll]);

    const categoryId = activeCategory?.id;

    useEffect(() => {
        setActiveLibraryCategoryId(categoryId ?? null);
        return () => {
            setActiveLibraryCategoryId(null);
        };
    }, [categoryId, setActiveLibraryCategoryId]);

    const liveCategoryMangas: FolderLiveMangaInfo[] = useMemo(
        () =>
            allCategoryMangas.map((manga) => ({
                id: manga.id,
                title: manga.title,
                thumbnailUrl: Mangas.getThumbnailUrl(manga),
                unreadCount: manga.unreadCount ?? 0,
                totalChapters: manga.chapters?.totalCount ?? 0,
                inLibraryAt: toNumericTimestamp(manga.inLibraryAt),
                lastReadAt: toNumericTimestamp(manga.lastReadChapter?.lastReadAt),
                latestFetchedAt: toNumericTimestamp(manga.latestFetchedChapter?.fetchedAt),
                latestUploadedAt: toNumericTimestamp(manga.latestUploadedChapter?.uploadDate),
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

    const visibleSubfolderIdsKey = useMemo(
        () =>
            partitioned.visibleSubfolders
                .map((folder) => folder.id)
                .sort()
                .join(','),
        [partitioned.visibleSubfolders],
    );

    const randomSubfolderOrder = useMemo(() => {
        if (sortBy !== 'random' || !visibleSubfolderIdsKey) {
            return null;
        }
        const ids = visibleSubfolderIdsKey.split(',');
        for (let i = ids.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            const temp = ids[i];
            ids[i] = ids[j];
            ids[j] = temp;
        }
        return new Map(ids.map((id, index) => [id, index]));
    }, [categoryId, sortBy, sortDesc, visibleSubfolderIdsKey]);

    const visibleSubfolders = useMemo(() => {
        if (sortBy === 'random' && randomSubfolderOrder) {
            return [...partitioned.visibleSubfolders].sort(
                (a, b) => (randomSubfolderOrder.get(a.id) ?? 0) - (randomSubfolderOrder.get(b.id) ?? 0),
            );
        }

        return sortFoldersForLibrary(partitioned.visibleSubfolders, statsByFolderId, sortBy, sortDesc);
    }, [partitioned.visibleSubfolders, statsByFolderId, sortBy, sortDesc, randomSubfolderOrder]);

    const activeFolder = useMemo(
        () =>
            partitioned.effectiveFolderId
                ? (categoryFolders.find((folder) => folder.id === partitioned.effectiveFolderId) ?? null)
                : null,
        [categoryFolders, partitioned.effectiveFolderId],
    );

    const directActiveFolderItems = useMemo(
        () =>
            activeFolder && categoryId !== undefined
                ? items.filter((item) => item.categoryId === categoryId && item.folderId === activeFolder.id)
                : [],
        [activeFolder, categoryId, items],
    );

    const isManualSeriesSortActive =
        activeFolder?.manualSort === true && !flatView && !includeSubfolders && !(query ?? '').trim();

    const visibleMangas = useMemo(
        () =>
            isManualSeriesSortActive
                ? sortFolderMangasByItemPosition(partitioned.visibleMangas, directActiveFolderItems)
                : partitioned.visibleMangas,
        [isManualSeriesSortActive, partitioned.visibleMangas, directActiveFolderItems],
    );

    const manualSortKey = isManualSeriesSortActive
        ? directActiveFolderItems
              .map((item) => `${item.mangaId}:${item.position}`)
              .sort()
              .join(',')
        : 'auto';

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

    const folderFilterKey = `${activeFolder?.id ?? 'root'}-${includeSubfolders}-${flatView}-${manualSortKey}`;

    return {
        activeFolder,
        ancestors,
        visibleSubfolders,
        visibleMangas,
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
