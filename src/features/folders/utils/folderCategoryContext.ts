/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { FolderItemRecord, FolderLiveCategoryInfo } from '@/features/folders/Folders.types.ts';

export interface ResolveCategoryContextInput<TCategory extends FolderLiveCategoryInfo> {
    allCategories: readonly TCategory[];
    isSingleManga: boolean;
    /**
     * `null` while GET_MANGA_CATEGORIES is still loading (or not applicable for bulk mode).
     * Empty array `[]` means the manga has no explicit server categories and lives in Default (id 0).
     */
    singleMangaCategoryIds: readonly number[] | null;
    explicitDefaultCategoryId?: number;
    activeLibraryCategoryId?: number | null;
    urlTabCategoryId?: number;
}

export interface ResolveCategoryContextResult<TCategory extends FolderLiveCategoryInfo> {
    isReady: boolean;
    selectableCategories: TCategory[];
    defaultCategoryId: number | null;
}

const pickFirstValidCategoryId = <TCategory extends FolderLiveCategoryInfo>(
    candidates: readonly (number | null | undefined)[],
    selectableCategories: readonly TCategory[],
): number | null => {
    const validIds = new Set(selectableCategories.map((cat) => cat.id));

    for (const candidate of candidates) {
        if (candidate !== null && candidate !== undefined && validIds.has(candidate)) {
            return candidate;
        }
    }

    return null;
};

export const resolveSelectableCategoriesAndDefault = <TCategory extends FolderLiveCategoryInfo>({
    allCategories,
    isSingleManga,
    singleMangaCategoryIds,
    explicitDefaultCategoryId,
    activeLibraryCategoryId,
    urlTabCategoryId,
}: ResolveCategoryContextInput<TCategory>): ResolveCategoryContextResult<TCategory> => {
    if (allCategories.length === 0) {
        return {
            isReady: false,
            selectableCategories: [],
            defaultCategoryId: null,
        };
    }

    if (isSingleManga) {
        if (singleMangaCategoryIds === null) {
            return {
                isReady: false,
                selectableCategories: [],
                defaultCategoryId: null,
            };
        }

        let selectableCategories: TCategory[] = [];
        if (singleMangaCategoryIds.length > 0) {
            const idSet = new Set(singleMangaCategoryIds);
            selectableCategories = allCategories.filter((cat) => idSet.has(cat.id));
        }

        if (selectableCategories.length === 0) {
            const defaultCategory = allCategories.find((cat) => cat.id === 0);
            selectableCategories = defaultCategory ? [defaultCategory] : [...allCategories];
        }

        const preferred = pickFirstValidCategoryId(
            [explicitDefaultCategoryId, activeLibraryCategoryId, urlTabCategoryId],
            selectableCategories,
        );

        return {
            isReady: true,
            selectableCategories,
            defaultCategoryId: preferred ?? selectableCategories[0]?.id ?? null,
        };
    }

    // Bulk multi-select mode: prefer explicit/active Library tab/URL tab; otherwise first non-Default category
    const selectableCategories = [...allCategories];
    const preferred = pickFirstValidCategoryId(
        [explicitDefaultCategoryId, activeLibraryCategoryId, urlTabCategoryId],
        selectableCategories,
    );
    const firstNonDefault = selectableCategories.find((cat) => cat.id !== 0);

    return {
        isReady: true,
        selectableCategories,
        defaultCategoryId: preferred ?? firstNonDefault?.id ?? selectableCategories[0]?.id ?? null,
    };
};

/**
 * If every selected manga is currently assigned to the exact same single folder in `categoryId`,
 * returns that folderId so bulk "Move to Folder" pre-selects their shared current location.
 */
export const resolveSharedSingleFolderId = (
    items: readonly FolderItemRecord[],
    categoryId: number,
    mangaIds: readonly number[],
): string | null => {
    if (mangaIds.length === 0) {
        return null;
    }

    let sharedFolderId: string | null | undefined;

    for (const mangaId of mangaIds) {
        const assignedFolderIds = [
            ...new Set(
                items
                    .filter((item) => item.categoryId === categoryId && item.mangaId === mangaId)
                    .map((item) => item.folderId),
            ),
        ];

        if (assignedFolderIds.length !== 1) {
            return null;
        }

        const [currentFolderId] = assignedFolderIds;
        if (sharedFolderId === undefined) {
            sharedFolderId = currentFolderId;
        } else if (sharedFolderId !== currentFolderId) {
            return null;
        }
    }

    return sharedFolderId ?? null;
};
