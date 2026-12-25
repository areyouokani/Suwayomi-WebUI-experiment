/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { FolderItemRecord, FolderRecord } from '@/features/folders/Folders.types.ts';
import { computeInsertedPosition, rebalancePositions } from '@/features/folders/utils/folderPositionSpacing.ts';
import { getDescendantFolderIds, sortFoldersByPosition } from '@/features/folders/utils/folderTree.ts';

export interface FolderCategoryTransferInput {
    folderId: string;
    sourceCategoryId: number;
    targetCategoryId: number;
    targetCategoryName: string;
    targetParentId: string | null;
    sourceFolders: readonly FolderRecord[];
    sourceItems: readonly FolderItemRecord[];
    targetFolders: readonly FolderRecord[];
    targetItems: readonly FolderItemRecord[];
    timestamp: number;
}

export interface FolderCategoryTransferPlan {
    nextSourceFolders: FolderRecord[];
    nextSourceItems: FolderItemRecord[];
    nextTargetFolders: FolderRecord[];
    nextTargetItems: FolderItemRecord[];
    /** The moved folder plus all of its descendants. */
    movedFolderIds: string[];
    /** Unique series filed anywhere in the moved subtree. */
    movedMangaIds: number[];
    /** Moved series that are still filed in another source-category folder and therefore stay in the source category. */
    retainedInSourceMangaIds: number[];
    /** Moved series that are no longer filed anywhere in the source category. */
    releasedFromSourceMangaIds: number[];
}

/**
 * Pure planner for moving a folder (with all nested subfolders and filed series) to another category.
 * Folder ids and item ids are preserved so references stay stable; only `categoryId`, `categoryNameSnapshot`
 * and the moved root's `parentId`/`position` change.
 */
export const planFolderCategoryTransfer = (input: FolderCategoryTransferInput): FolderCategoryTransferPlan => {
    const {
        folderId,
        sourceCategoryId,
        targetCategoryId,
        targetCategoryName,
        targetParentId,
        sourceFolders,
        sourceItems,
        targetFolders,
        targetItems,
        timestamp,
    } = input;

    if (sourceCategoryId === targetCategoryId) {
        throw new Error('Source and target category are the same');
    }

    const root = sourceFolders.find((folder) => folder.id === folderId);
    if (!root) {
        throw new Error(`Folder "${folderId}" not found in category ${sourceCategoryId}`);
    }

    if (targetParentId !== null && !targetFolders.some((folder) => folder.id === targetParentId)) {
        throw new Error(`Target parent folder "${targetParentId}" not found in category ${targetCategoryId}`);
    }

    const movedFolderIdSet = new Set<string>([folderId, ...getDescendantFolderIds(sourceFolders, folderId)]);

    const targetFolderIdSet = new Set(targetFolders.map((folder) => folder.id));
    movedFolderIdSet.forEach((id) => {
        if (targetFolderIdSet.has(id)) {
            throw new Error(`Folder "${id}" already exists in category ${targetCategoryId}`);
        }
    });

    const siblings = sortFoldersByPosition(targetFolders.filter((folder) => folder.parentId === targetParentId));
    const lastSibling = siblings.length > 0 ? siblings[siblings.length - 1] : null;
    const appendedPosition = computeInsertedPosition(lastSibling?.position ?? null, null);

    const movedFolders: FolderRecord[] = sourceFolders
        .filter((folder) => movedFolderIdSet.has(folder.id))
        .map((folder) => ({
            ...folder,
            categoryId: targetCategoryId,
            categoryNameSnapshot: targetCategoryName,
            updatedAt: timestamp,
        }));

    let nextTargetFolders: FolderRecord[];
    const movedRootIndex = movedFolders.findIndex((folder) => folder.id === folderId);
    if (appendedPosition !== null) {
        movedFolders[movedRootIndex] = {
            ...movedFolders[movedRootIndex],
            parentId: targetParentId,
            position: appendedPosition,
        };
        nextTargetFolders = [...targetFolders, ...movedFolders];
    } else {
        const movedRoot = { ...movedFolders[movedRootIndex], parentId: targetParentId };
        movedFolders[movedRootIndex] = movedRoot;
        const rebalanced = rebalancePositions([...siblings, movedRoot]);
        const rebalancedById = new Map(rebalanced.map((folder) => [folder.id, folder]));
        nextTargetFolders = [...targetFolders, ...movedFolders].map(
            (folder) => rebalancedById.get(folder.id) ?? folder,
        );
    }

    const movedItems: FolderItemRecord[] = [];
    const remainingSourceItems: FolderItemRecord[] = [];
    sourceItems.forEach((item) => {
        if (movedFolderIdSet.has(item.folderId)) {
            movedItems.push({ ...item, categoryId: targetCategoryId, updatedAt: timestamp });
        } else {
            remainingSourceItems.push(item);
        }
    });

    const movedMangaIds = [...new Set(movedItems.map((item) => item.mangaId))];
    const stillFiledInSource = new Set(remainingSourceItems.map((item) => item.mangaId));

    return {
        nextSourceFolders: sourceFolders.filter((folder) => !movedFolderIdSet.has(folder.id)),
        nextSourceItems: remainingSourceItems,
        nextTargetFolders: sortFoldersByPosition(nextTargetFolders),
        nextTargetItems: [...targetItems, ...movedItems],
        movedFolderIds: [...movedFolderIdSet],
        movedMangaIds,
        retainedInSourceMangaIds: movedMangaIds.filter((mangaId) => stillFiledInSource.has(mangaId)),
        releasedFromSourceMangaIds: movedMangaIds.filter((mangaId) => !stillFiledInSource.has(mangaId)),
    };
};

export interface FolderCategoryMembershipPatch {
    /** Series that must be added to the target category on the server. */
    addToTarget: number[];
    /** Series that must be removed from the source category on the server. */
    removeFromSource: number[];
}

/**
 * Derives the server-side category membership changes for a transfer.
 * - Only series that are live in the source category are touched; dormant folder entries move as metadata only.
 * - The Default category (id 0) has no explicit membership on the server, so it is never added/removed explicitly.
 */
export const computeFolderCategoryMembershipPatch = (
    plan: Pick<FolderCategoryTransferPlan, 'movedMangaIds' | 'releasedFromSourceMangaIds'>,
    sourceCategoryId: number,
    targetCategoryId: number,
    liveSourceMangaIds: ReadonlySet<number>,
): FolderCategoryMembershipPatch => ({
    addToTarget: targetCategoryId === 0 ? [] : plan.movedMangaIds.filter((id) => liveSourceMangaIds.has(id)),
    removeFromSource:
        sourceCategoryId === 0 ? [] : plan.releasedFromSourceMangaIds.filter((id) => liveSourceMangaIds.has(id)),
});
