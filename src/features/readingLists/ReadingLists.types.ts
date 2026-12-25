/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export const READING_LIST_SIDECAR_SCHEMA_VERSION = 1 as const;

export interface ReadingListRecord {
    id: string;
    name: string;
    description: string | null;
    cursorItemId: string | null;
    createdAt: number;
    updatedAt: number;
}

export interface ReadingListSummary {
    totalCount: number;
    completedCount: number;
}

export interface ReadingListItemRecord {
    id: string;
    listId: string;
    position: number;
    completedInList: boolean;
    mangaId: number | null;
    chapterId: number | null;
    sourceOrder: number | null;
    seriesTitle: string;
    issueNumber: string | null;
    chapterName: string | null;
    scanlator: string | null;
    thumbnailUrl: string | null;
    notes: string | null;
    addedAt: number;
    updatedAt: number;
}

export interface NewReadingListItemInput {
    id?: string;
    mangaId?: number | null;
    chapterId?: number | null;
    sourceOrder?: number | null;
    seriesTitle: string;
    issueNumber?: string | null;
    chapterName?: string | null;
    scanlator?: string | null;
    thumbnailUrl?: string | null;
    notes?: string | null;
    completedInList?: boolean;
}

export interface ReadingListSidecarItemV1 {
    id: string;
    position: number;
    completedInList: boolean;
    mangaId: number | null;
    chapterId: number | null;
    sourceOrder: number | null;
    seriesTitle: string;
    issueNumber: string | null;
    chapterName: string | null;
    scanlator: string | null;
    thumbnailUrl: string | null;
    notes: string | null;
    addedAt: number;
    updatedAt: number;
}

export interface ReadingListSidecarListV1 {
    id: string;
    name: string;
    description: string | null;
    cursorItemId: string | null;
    createdAt: number;
    updatedAt: number;
    items: ReadingListSidecarItemV1[];
}

export type ReadingListImportMode = 'merge' | 'replace';

export interface ReadingListSidecarV1 {
    schemaVersion: typeof READING_LIST_SIDECAR_SCHEMA_VERSION;
    exportedAt: number;
    lists: ReadingListSidecarListV1[];
}

export type ResolutionStatus = 'resolved' | 'missing' | 'ambiguous';

export type ResolutionMatchMethod = 'exact_id' | 'normalized_fallback' | 'none';

export interface ResolverMangaNode {
    id: number;
    title: string;
    thumbnailUrl: string | null;
    inLibrary: boolean;
    sourceId: string;
    sourceName?: string | null;
}

export interface ResolverChapterNode {
    id: number;
    mangaId: number;
    name: string;
    chapterNumber: number;
    sourceOrder: number;
    scanlator: string | null;
    isRead: boolean;
    isDownloaded: boolean;
    isBookmarked: boolean;
    pageCount: number;
    lastPageRead: number;
}

export interface ResolutionCandidate {
    manga: ResolverMangaNode;
    chapter: ResolverChapterNode;
}

export interface ResolvedReadingListItem {
    item: ReadingListItemRecord;
    status: ResolutionStatus;
    matchMethod: ResolutionMatchMethod;
    manga: ResolverMangaNode | null;
    chapter: ResolverChapterNode | null;
    candidates: ResolutionCandidate[];
}
