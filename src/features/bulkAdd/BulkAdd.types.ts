/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    MangaArtistInfo,
    MangaAuthorInfo,
    MangaIdInfo,
    MangaInLibraryInfo,
    MangaSourceIdInfo,
    MangaThumbnailInfo,
    MangaTitleInfo,
} from '@/features/manga/Manga.types.ts';
import type { ChapterNumberInfo } from '@/features/chapter/Chapter.types.ts';
import type { SourceDisplayNameInfo, SourceIdInfo } from '@/features/source/Source.types.ts';

export enum BulkAddPhase {
    IDLE = 'idle',
    SEARCHING = 'searching',
}

export enum BulkAddEntryStatus {
    SEARCH_PENDING = 'search_pending',
    SEARCHING = 'searching',
    MATCHED = 'matched',
    AMBIGUOUS = 'ambiguous',
    ALREADY_IN_LIBRARY = 'already_in_library',
    SEARCH_NO_MATCH = 'search_no_match',
    SEARCH_FAILED = 'search_failed',
    SEARCH_ABORTED = 'search_aborted',
    ADDING = 'adding',
    ADDED = 'added',
    ADD_FAILED = 'add_failed',
}

export type BulkAddMatchReason = 'exact' | 'base_title' | 'similar' | 'manual';

export interface BulkAddMatch
    extends
        MangaIdInfo,
        MangaTitleInfo,
        MangaThumbnailInfo,
        MangaSourceIdInfo,
        MangaArtistInfo,
        MangaAuthorInfo,
        Pick<MangaInLibraryInfo, 'inLibrary'> {
    sourceTitle: SourceDisplayNameInfo['displayName'] | undefined;
    latestChapterNumber: ChapterNumberInfo['chapterNumber'] | undefined;
    matchReason: BulkAddMatchReason;
}

export interface BulkAddSearchOptions {
    autoMatchYearEdition: boolean;
    fetchDetails: boolean;
    performAdvancedSearch: boolean;
    stripIssueNumbers: boolean;
}

export interface BulkAddEntry {
    id: string;
    order: number;
    lineNumber: number;
    query: string;
    rawLine: string;
    status: BulkAddEntryStatus;
    searchMatches: BulkAddMatch[];
    manualMatches: BulkAddMatch[];
    selectedMatchMangaId: MangaIdInfo['id'] | null;
    selectedMatchMangaIds?: MangaIdInfo['id'][];
    selectedMatchSourceId: SourceIdInfo['id'] | null;
    ambiguityReason: string | undefined;
    error: string | undefined;
    isExcluded: boolean;
    areMatchesExpanded: boolean;
    isManualSelection: boolean;
}

export type AddableBulkAddEntry = BulkAddEntry & {
    selectedMatchMangaId: MangaIdInfo['id'];
    selectedMatchSourceId: SourceIdInfo['id'];
};

export interface BulkAddProgress {
    total: number;
    completed: number;
    matched: number;
    ambiguous: number;
    alreadyInLibrary: number;
    noMatch: number;
    failed: number;
    added: number;
}

export interface BulkAddState {
    phase: BulkAddPhase;
    rawInput: string;
    sourceIds: SourceIdInfo['id'][];
    selectedCategoryIds: number[] | null;
    searchOptions: BulkAddSearchOptions;
    entries: Record<string, BulkAddEntry>;
    entryOrder: string[];
    groupExpandState: Partial<Record<BulkAddEntryStatus, boolean>>;
    startedAt: number | null;
    isSearchStopped: boolean;
    isAdding: boolean;
}
