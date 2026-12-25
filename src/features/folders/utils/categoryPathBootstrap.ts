/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    FolderLiveCategoryInfo,
    FolderLiveMangaInfo,
    FolderSidecarFolderV1,
    FolderSidecarItemV1,
    FolderSidecarV1,
} from '@/features/folders/Folders.types.ts';
import { FOLDER_SIDECAR_SCHEMA_VERSION } from '@/features/folders/Folders.types.ts';
import { createFolderId } from '@/features/folders/utils/folderId.ts';
import { POSITION_STEP } from '@/features/folders/utils/folderPositionSpacing.ts';

export interface CategoryPathBootstrapResult {
    sidecar: FolderSidecarV1;
    matchedCategoryCount: number;
}

const splitCategoryPath = (name: string): string[] =>
    name
        .split('/')
        .map((segment) => segment.trim())
        .filter(Boolean);

/**
 * Non-destructively converts server categories containing "/" path separators
 * (e.g. "Comics / DC / Batman") into a nested schemaVersion: 1 FolderSidecarV1
 * scoped inside the selected target category without mutating any server category.
 */
export const buildFolderSidecarFromCategoryPaths = (
    categories: readonly FolderLiveCategoryInfo[],
    mangasByCategoryId: ReadonlyMap<number, readonly FolderLiveMangaInfo[]>,
    targetCategory: FolderLiveCategoryInfo,
    now: number = Date.now(),
): CategoryPathBootstrapResult => {
    const folders: FolderSidecarFolderV1[] = [];
    const items: FolderSidecarItemV1[] = [];

    const folderIdByPathKey = new Map<string, string>();
    const siblingCountByParentKey = new Map<string, number>();
    const seenFolderMangaPairs = new Set<string>();
    const itemCountByFolderId = new Map<string, number>();

    let matchedCategoryCount = 0;

    categories.forEach((category) => {
        if (!category.name.includes('/')) {
            return;
        }

        const rawSegments = splitCategoryPath(category.name);
        if (rawSegments.length < 2) {
            return;
        }

        // If the first segment matches the target category name (e.g. "Comics / DC / Batman" into "Comics"), drop the redundant root segment
        const segments =
            rawSegments[0].toLowerCase() === targetCategory.name.trim().toLowerCase()
                ? rawSegments.slice(1)
                : rawSegments;

        if (segments.length === 0) {
            return;
        }

        matchedCategoryCount += 1;

        let parentId: string | null = null;
        let pathPrefix = '';

        segments.forEach((segment) => {
            const pathKey = `${pathPrefix}/${segment.toLowerCase()}`;
            let folderId = folderIdByPathKey.get(pathKey);

            if (!folderId) {
                const parentKey = parentId ?? '__root__';
                const nextSiblingIndex = (siblingCountByParentKey.get(parentKey) ?? 0) + 1;
                siblingCountByParentKey.set(parentKey, nextSiblingIndex);

                folderId = createFolderId();
                folderIdByPathKey.set(pathKey, folderId);

                folders.push({
                    id: folderId,
                    categoryId: targetCategory.id,
                    categoryNameSnapshot: targetCategory.name,
                    parentId,
                    name: segment,
                    description: null,
                    position: nextSiblingIndex * POSITION_STEP,
                    coverMangaId: null,
                    color: null,
                    createdAt: now,
                    updatedAt: now,
                });
            }

            parentId = folderId;
            pathPrefix = pathKey;
        });

        if (!parentId) {
            return;
        }

        const leafFolderId = parentId;
        const categoryMangas = mangasByCategoryId.get(category.id) ?? [];

        categoryMangas.forEach((manga) => {
            const pairKey = `${leafFolderId}:${manga.id}`;
            if (seenFolderMangaPairs.has(pairKey)) {
                return;
            }
            seenFolderMangaPairs.add(pairKey);

            const nextItemIndex = (itemCountByFolderId.get(leafFolderId) ?? 0) + 1;
            itemCountByFolderId.set(leafFolderId, nextItemIndex);

            items.push({
                id: createFolderId(),
                categoryId: targetCategory.id,
                folderId: leafFolderId,
                mangaId: manga.id,
                seriesTitle: manga.title,
                sourceId: manga.sourceId ?? null,
                thumbnailUrl: manga.thumbnailUrl ?? null,
                position: nextItemIndex * POSITION_STEP,
                addedAt: now + nextItemIndex,
                updatedAt: now,
            });
        });
    });

    return {
        sidecar: {
            schemaVersion: FOLDER_SIDECAR_SCHEMA_VERSION,
            exportedAt: now,
            folders,
            items,
        },
        matchedCategoryCount,
    };
};
