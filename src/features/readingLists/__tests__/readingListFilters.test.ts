/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import type { ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';
import {
    DEFAULT_READING_LIST_FILTER_OPTIONS,
    computeReadingListStats,
    filterResolvedReadingListItems,
    isReadingListFilterActive,
} from '@/features/readingLists/utils/readingListFilters.ts';

const makeEntry = (
    id: string,
    status: ResolvedReadingListItem['status'],
    overrides: Partial<ResolvedReadingListItem['item']> = {},
    chapterOverrides: Partial<NonNullable<ResolvedReadingListItem['chapter']>> = {},
): ResolvedReadingListItem => {
    const item: ResolvedReadingListItem['item'] = {
        id,
        listId: 'list-1',
        position: 1024,
        completedInList: false,
        mangaId: 10,
        chapterId: 100,
        sourceOrder: 1,
        seriesTitle: 'Batman (2016)',
        issueNumber: '1',
        chapterName: 'Issue #1',
        scanlator: 'DC',
        thumbnailUrl: null,
        notes: null,
        addedAt: 1000,
        updatedAt: 1000,
        ...overrides,
    };

    const manga =
        status === 'resolved'
            ? {
                  id: item.mangaId ?? 10,
                  title: item.seriesTitle,
                  thumbnailUrl: null,
                  inLibrary: true,
                  sourceId: '1',
              }
            : null;

    const chapter =
        status === 'resolved'
            ? {
                  id: item.chapterId ?? 100,
                  mangaId: item.mangaId ?? 10,
                  name: item.chapterName ?? 'Issue #1',
                  chapterNumber: 1,
                  sourceOrder: 1,
                  scanlator: item.scanlator,
                  isRead: false,
                  isDownloaded: false,
                  isBookmarked: false,
                  pageCount: 20,
                  lastPageRead: 0,
                  ...chapterOverrides,
              }
            : null;

    return {
        item,
        status,
        matchMethod: status === 'resolved' ? 'exact_id' : 'none',
        manga,
        chapter,
        candidates: manga && chapter ? [{ manga, chapter }] : [],
    };
};

describe('readingListFilters', () => {
    const sampleEntries: ResolvedReadingListItem[] = [
        makeEntry('row-1', 'resolved', {
            chapterId: 101,
            completedInList: true,
            seriesTitle: 'Batman (2016)',
            issueNumber: '1',
        }),
        makeEntry(
            'row-2',
            'resolved',
            {
                chapterId: 101,
                completedInList: false,
                seriesTitle: 'Batman (2016)',
                issueNumber: '1',
                notes: 'Flashback re-read',
            },
            { isRead: true },
        ),
        makeEntry('row-3', 'ambiguous', { chapterId: null, seriesTitle: 'Spider-Man', issueNumber: '5' }),
        makeEntry('row-4', 'missing', {
            chapterId: 999,
            seriesTitle: 'Purged Series',
            issueNumber: '12',
            notes: 'Need relink',
        }),
    ];

    it('detects active filters correctly', () => {
        expect(isReadingListFilterActive(DEFAULT_READING_LIST_FILTER_OPTIONS)).toBe(false);
        expect(isReadingListFilterActive({ ...DEFAULT_READING_LIST_FILTER_OPTIONS, status: 'missing' })).toBe(true);
        expect(isReadingListFilterActive({ ...DEFAULT_READING_LIST_FILTER_OPTIONS, completion: 'remaining' })).toBe(
            true,
        );
        expect(isReadingListFilterActive({ ...DEFAULT_READING_LIST_FILTER_OPTIONS, query: 'batman' })).toBe(true);
    });

    it('computes summary stats, duplicate chapter IDs, and keeps completedInList separate from global isRead', () => {
        const stats = computeReadingListStats(sampleEntries);

        expect(stats.total).toBe(4);
        expect(stats.completed).toBe(1);
        expect(stats.remaining).toBe(3);
        expect(stats.resolved).toBe(2);
        expect(stats.ambiguous).toBe(1);
        expect(stats.missing).toBe(1);
        expect([...stats.duplicateChapterIds]).toEqual([101]);
    });

    it('filters by status, completion, and search query across stored metadata and notes', () => {
        expect(
            filterResolvedReadingListItems(sampleEntries, {
                ...DEFAULT_READING_LIST_FILTER_OPTIONS,
                status: 'unresolved',
            }).map((e) => e.item.id),
        ).toEqual(['row-3', 'row-4']);

        expect(
            filterResolvedReadingListItems(sampleEntries, {
                ...DEFAULT_READING_LIST_FILTER_OPTIONS,
                completion: 'completed',
            }).map((e) => e.item.id),
        ).toEqual(['row-1']);

        expect(
            filterResolvedReadingListItems(sampleEntries, {
                ...DEFAULT_READING_LIST_FILTER_OPTIONS,
                query: 'flashback',
            }).map((e) => e.item.id),
        ).toEqual(['row-2']);

        expect(
            filterResolvedReadingListItems(sampleEntries, {
                ...DEFAULT_READING_LIST_FILTER_OPTIONS,
                query: 'purged',
            }).map((e) => e.item.id),
        ).toEqual(['row-4']);
    });
});
