/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ReadingListItemRecord, ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';

export type ReadingListStatusFilter = 'all' | 'resolved' | 'missing' | 'ambiguous' | 'unresolved';

export type ReadingListCompletionFilter = 'all' | 'remaining' | 'completed';

export interface ReadingListFilterOptions {
    status: ReadingListStatusFilter;
    completion: ReadingListCompletionFilter;
    query: string;
}

export const DEFAULT_READING_LIST_FILTER_OPTIONS: ReadingListFilterOptions = {
    status: 'all',
    completion: 'all',
    query: '',
};

export interface ReadingListStats {
    total: number;
    completed: number;
    remaining: number;
    resolved: number;
    missing: number;
    ambiguous: number;
    duplicateChapterIds: Set<number>;
}

export const isReadingListFilterActive = (options: ReadingListFilterOptions): boolean =>
    options.status !== 'all' || options.completion !== 'all' || options.query.trim().length > 0;

export const toUnresolvedPlaceholder = (item: ReadingListItemRecord): ResolvedReadingListItem => ({
    item,
    status: 'missing',
    matchMethod: 'none',
    manga: null,
    chapter: null,
    candidates: [],
});

const matchesStatusFilter = (entry: ResolvedReadingListItem, filter: ReadingListStatusFilter): boolean => {
    switch (filter) {
        case 'all':
            return true;
        case 'resolved':
            return entry.status === 'resolved';
        case 'missing':
            return entry.status === 'missing';
        case 'ambiguous':
            return entry.status === 'ambiguous';
        case 'unresolved':
            return entry.status === 'missing' || entry.status === 'ambiguous';
        default:
            return true;
    }
};

const matchesCompletionFilter = (entry: ResolvedReadingListItem, filter: ReadingListCompletionFilter): boolean => {
    switch (filter) {
        case 'all':
            return true;
        case 'remaining':
            return !entry.item.completedInList;
        case 'completed':
            return entry.item.completedInList;
        default:
            return true;
    }
};

const matchesQuery = (entry: ResolvedReadingListItem, normalizedQuery: string): boolean => {
    if (!normalizedQuery) {
        return true;
    }

    const haystack = [
        entry.item.seriesTitle,
        entry.item.issueNumber ?? '',
        entry.item.chapterName ?? '',
        entry.item.scanlator ?? '',
        entry.item.notes ?? '',
        entry.manga?.title ?? '',
        entry.chapter?.name ?? '',
    ]
        .join(' ')
        .toLowerCase();

    return haystack.includes(normalizedQuery);
};

export const filterResolvedReadingListItems = (
    items: readonly ResolvedReadingListItem[],
    options: ReadingListFilterOptions,
): ResolvedReadingListItem[] => {
    const normalizedQuery = options.query.trim().toLowerCase();

    return items.filter(
        (entry) =>
            matchesStatusFilter(entry, options.status) &&
            matchesCompletionFilter(entry, options.completion) &&
            matchesQuery(entry, normalizedQuery),
    );
};

export const computeReadingListStats = (items: readonly ResolvedReadingListItem[]): ReadingListStats => {
    let completed = 0;
    let resolved = 0;
    let missing = 0;
    let ambiguous = 0;

    const chapterCounts = new Map<number, number>();

    items.forEach((entry) => {
        if (entry.item.completedInList) {
            completed += 1;
        }

        if (entry.status === 'resolved') {
            resolved += 1;
        } else if (entry.status === 'ambiguous') {
            ambiguous += 1;
        } else {
            missing += 1;
        }

        const effectiveChapterId = entry.chapter?.id ?? entry.item.chapterId;
        if (effectiveChapterId !== null) {
            chapterCounts.set(effectiveChapterId, (chapterCounts.get(effectiveChapterId) ?? 0) + 1);
        }
    });

    const duplicateChapterIds = new Set<number>();
    chapterCounts.forEach((count, chapterId) => {
        if (count > 1) {
            duplicateChapterIds.add(chapterId);
        }
    });

    return {
        total: items.length,
        completed,
        remaining: items.length - completed,
        resolved,
        missing,
        ambiguous,
        duplicateChapterIds,
    };
};
