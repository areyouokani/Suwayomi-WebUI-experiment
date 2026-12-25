/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export const FOLDER_SIDECAR_SCHEMA_VERSION = 1 as const;

export type FolderThumbnailStyle = 'comic_stack' | 'deck_stack' | 'grid';

export interface FolderRecord {
    id: string;
    categoryId: number;
    categoryNameSnapshot: string;
    parentId: string | null;
    name: string;
    description: string | null;
    position: number;
    coverMangaId: number | null;
    color: string | null;
    /** Pinned to the top of the move-folder pickers. Omitted/undefined means not pinned. */
    pinned?: boolean;
    /** When true, direct series in this folder are sorted by FolderItemRecord.position instead of the category sort. */
    manualSort?: boolean;
    createdAt: number;
    updatedAt: number;
}

export interface FolderItemRecord {
    id: string;
    categoryId: number;
    folderId: string;
    mangaId: number;
    seriesTitle: string;
    sourceId: string | null;
    thumbnailUrl: string | null;
    position: number;
    addedAt: number;
    updatedAt: number;
}

export interface FolderMangaSnapshotInput {
    mangaId: number;
    seriesTitle: string;
    sourceId?: string | null;
    thumbnailUrl?: string | null;
}

export interface FolderLiveMangaInfo {
    id: number;
    title: string;
    thumbnailUrl?: string | null;
    unreadCount?: number | null;
    totalChapters?: number | null;
    inLibraryAt?: number | null;
    lastReadAt?: number | null;
    latestFetchedAt?: number | null;
    latestUploadedAt?: number | null;
    sourceId?: string | null;
}

export interface FolderLiveCategoryInfo {
    id: number;
    name: string;
}

export interface FolderStats {
    directSeriesCount: number;
    recursiveSeriesCount: number;
    directSubfolderCount: number;
    recursiveUnreadCount: number;
    recursiveTotalChapters: number;
    latestDateAddedAt: number;
    latestLastReadAt: number;
    latestFetchedChapterAt: number;
    latestUploadedChapterAt: number;
    mosaicThumbnails: string[];
    dormantDirectCount: number;
    dormantRecursiveCount: number;
}

export interface FolderTreeNode {
    folder: FolderRecord;
    depth: number;
    children: FolderTreeNode[];
}

export type FolderDeleteMode = 'reparent' | 'unfile';

export type FolderImportMode = 'merge' | 'replace';

export interface FolderSidecarFolderV1 {
    id: string;
    categoryId: number;
    categoryNameSnapshot: string;
    parentId: string | null;
    name: string;
    description: string | null;
    position: number;
    coverMangaId: number | null;
    color: string | null;
    /** Pinned to the top of the move-folder pickers. Omitted/undefined means not pinned. */
    pinned?: boolean;
    /** When true, direct series in this folder are sorted by FolderItemRecord.position instead of the category sort. */
    manualSort?: boolean;
    createdAt: number;
    updatedAt: number;
}

export interface FolderSidecarItemV1 {
    id: string;
    categoryId: number;
    folderId: string;
    mangaId: number;
    seriesTitle: string;
    sourceId: string | null;
    thumbnailUrl: string | null;
    position: number;
    addedAt: number;
    updatedAt: number;
}

export interface FolderSidecarV1 {
    schemaVersion: typeof FOLDER_SIDECAR_SCHEMA_VERSION;
    exportedAt: number;
    folders: FolderSidecarFolderV1[];
    items: FolderSidecarItemV1[];
}

export type FolderCategoryResolutionStatus = 'resolved' | 'missing' | 'ambiguous';
export type FolderCategoryMatchMethod = 'exact_id' | 'normalized_name' | 'none';

export interface ResolvedFolderCategoryEntry {
    sourceCategoryId: number;
    categoryNameSnapshot: string;
    status: FolderCategoryResolutionStatus;
    matchMethod: FolderCategoryMatchMethod;
    category: FolderLiveCategoryInfo | null;
    candidates: FolderLiveCategoryInfo[];
    folderCount: number;
    itemCount: number;
}

export type FolderItemResolutionStatus = 'resolved' | 'missing' | 'ambiguous';
export type FolderItemMatchMethod = 'exact_id' | 'normalized_title' | 'none';

export interface ResolvedFolderItemEntry {
    item: FolderSidecarItemV1;
    status: FolderItemResolutionStatus;
    matchMethod: FolderItemMatchMethod;
    resolvedCategoryId: number;
    manga: FolderLiveMangaInfo | null;
    candidates: FolderLiveMangaInfo[];
    isInResolvedCategory: boolean;
}

export interface FolderImportResolutionPreview {
    categories: ResolvedFolderCategoryEntry[];
    items: ResolvedFolderItemEntry[];
    resolvedSidecar: FolderSidecarV1;
    stats: {
        totalFolders: number;
        totalItems: number;
        resolvedCategories: number;
        missingCategories: number;
        ambiguousCategories: number;
        resolvedItems: number;
        dormantItems: number;
        missingItems: number;
        ambiguousItems: number;
    };
}
