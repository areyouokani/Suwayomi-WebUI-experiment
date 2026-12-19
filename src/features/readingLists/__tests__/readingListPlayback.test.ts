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
    buildReadingListReaderUrl,
    computeReadingListPlaybackContext,
    parseReadingListReaderParams,
    pickResumeReadingListEntry,
    shouldAutoCompleteReadingListItem,
} from '@/features/readingLists/reader/readingListPlayback.ts';

const makeEntry = (
    id: string,
    status: ResolvedReadingListItem['status'],
    {
        mangaId = 1,
        chapterId = 100,
        sourceOrder = 1,
        completedInList = false,
        globalIsRead = false,
    }: {
        mangaId?: number | null;
        chapterId?: number | null;
        sourceOrder?: number | null;
        completedInList?: boolean;
        globalIsRead?: boolean;
    } = {},
): ResolvedReadingListItem => ({
    item: {
        id,
        listId: 'list-1',
        position: 1024,
        completedInList,
        mangaId,
        chapterId,
        sourceOrder,
        seriesTitle: `Series ${mangaId ?? 'Unknown'}`,
        issueNumber: '1',
        chapterName: 'Issue #1',
        scanlator: null,
        thumbnailUrl: null,
        notes: null,
        addedAt: 1000,
        updatedAt: 1000,
    },
    status,
    matchMethod: status === 'resolved' ? 'exact_id' : 'none',
    manga:
        status === 'resolved' && mangaId !== null
            ? { id: mangaId, title: `Series ${mangaId}`, thumbnailUrl: null, inLibrary: true, sourceId: '1' }
            : null,
    chapter:
        status === 'resolved' && mangaId !== null && chapterId !== null
            ? {
                  id: chapterId,
                  mangaId,
                  name: 'Issue #1',
                  chapterNumber: 1,
                  sourceOrder: sourceOrder ?? 1,
                  scanlator: null,
                  isRead: globalIsRead,
                  isDownloaded: false,
                  isBookmarked: false,
                  pageCount: 20,
                  lastPageRead: 0,
              }
            : null,
    candidates: [],
});

describe('readingListPlayback', () => {
    it('builds and parses reader URLs with reading list query params', () => {
        const url = buildReadingListReaderUrl(42, 7, 'list-abc', 'item-xyz');
        expect(url).toBe('/manga/42/chapter/7?readingListId=list-abc&readingListItemId=item-xyz');

        const search = url.slice(url.indexOf('?'));
        expect(parseReadingListReaderParams(search)).toEqual({
            listId: 'list-abc',
            itemId: 'item-xyz',
        });
        expect(parseReadingListReaderParams('?readingListId=only-list')).toBeNull();
        expect(parseReadingListReaderParams('')).toBeNull();
    });

    it('tracks cross-series and duplicate chapter entries by distinct item.id', () => {
        const entries = [
            makeEntry('row-1', 'resolved', { mangaId: 1, chapterId: 101, sourceOrder: 1 }),
            makeEntry('row-2', 'missing', { mangaId: 2, chapterId: 202, sourceOrder: 2 }),
            makeEntry('row-3', 'resolved', { mangaId: 1, chapterId: 101, sourceOrder: 1 }), // duplicate chapterId
            makeEntry('row-4', 'resolved', { mangaId: 3, chapterId: 303, sourceOrder: 5 }),
        ];

        const ctxFirst = computeReadingListPlaybackContext(entries, 'row-1');
        expect(ctxFirst.activeIndex).toBe(0);
        expect(ctxFirst.nextEntry?.item.id).toBe('row-2');
        expect(ctxFirst.nextResolvedEntry?.item.id).toBe('row-3');

        const ctxDup = computeReadingListPlaybackContext(entries, 'row-3');
        expect(ctxDup.activeIndex).toBe(2);
        expect(ctxDup.previousResolvedEntry?.item.id).toBe('row-1');
        expect(ctxDup.nextEntry?.item.id).toBe('row-4');
        expect(ctxDup.nextResolvedEntry?.manga?.id).toBe(3);
    });

    it('triggers auto-completion strictly on list completion state, isolated from global isRead', () => {
        // Already globally read (isRead: true), NOT yet completedInList -> MUST still auto-complete on last page
        const globallyReadEntry = makeEntry('row-1', 'resolved', {
            chapterId: 101,
            completedInList: false,
            globalIsRead: true,
        });

        expect(
            shouldAutoCompleteReadingListItem({
                activeEntry: globallyReadEntry,
                currentChapterId: 101,
                currentPageIndex: 18,
                totalPages: 20,
                alreadyMarkedItemId: null,
            }),
        ).toBe(false);

        expect(
            shouldAutoCompleteReadingListItem({
                activeEntry: globallyReadEntry,
                currentChapterId: 101,
                currentPageIndex: 19,
                totalPages: 20,
                alreadyMarkedItemId: null,
            }),
        ).toBe(true);

        // Idempotent guard once already marked
        expect(
            shouldAutoCompleteReadingListItem({
                activeEntry: globallyReadEntry,
                currentChapterId: 101,
                currentPageIndex: 19,
                totalPages: 20,
                alreadyMarkedItemId: 'row-1',
            }),
        ).toBe(false);

        // Mismatched chapter or zero pages guard
        expect(
            shouldAutoCompleteReadingListItem({
                activeEntry: globallyReadEntry,
                currentChapterId: 999,
                currentPageIndex: 19,
                totalPages: 20,
                alreadyMarkedItemId: null,
            }),
        ).toBe(false);

        expect(
            shouldAutoCompleteReadingListItem({
                activeEntry: globallyReadEntry,
                currentChapterId: 101,
                currentPageIndex: 0,
                totalPages: 0,
                alreadyMarkedItemId: null,
            }),
        ).toBe(false);

        // Stale totalPages from previous chapter during cross-series transition must NOT trigger completion
        expect(
            shouldAutoCompleteReadingListItem({
                activeEntry: globallyReadEntry,
                currentChapterId: 101,
                currentChapterPageCount: 2,
                isCurrentChapterReady: false,
                currentPageIndex: 0,
                totalPages: 1,
                alreadyMarkedItemId: null,
            }),
        ).toBe(false);

        expect(
            shouldAutoCompleteReadingListItem({
                activeEntry: globallyReadEntry,
                currentChapterId: 101,
                currentChapterPageCount: 2,
                isCurrentChapterReady: true,
                currentPageIndex: 0,
                totalPages: 1,
                alreadyMarkedItemId: null,
            }),
        ).toBe(false);
    });

    it('picks resume target preferring resolved cursorItemId, then first remaining resolved item', () => {
        const entries = [
            makeEntry('row-1', 'resolved', { completedInList: true }),
            makeEntry('row-2', 'missing', { completedInList: false }),
            makeEntry('row-3', 'resolved', { completedInList: false, mangaId: 2, chapterId: 200 }),
        ];

        expect(pickResumeReadingListEntry(entries, 'row-3')?.item.id).toBe('row-3');
        expect(pickResumeReadingListEntry(entries, 'row-2')?.item.id).toBe('row-3');
        expect(pickResumeReadingListEntry(entries, null)?.item.id).toBe('row-3');
    });
});
