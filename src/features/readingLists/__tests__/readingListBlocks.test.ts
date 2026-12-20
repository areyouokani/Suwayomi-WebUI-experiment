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
    buildReadingListBlocks,
    computeBlockMoveTargetIndex,
    entriesBelongToSameSeries,
} from '@/features/readingLists/utils/readingListBlocks.ts';

const makeEntry = (overrides: {
    id: string;
    seriesTitle: string;
    issueNumber?: string | null;
    mangaId?: number | null;
    status?: ResolvedReadingListItem['status'];
    completedInList?: boolean;
    sourceName?: string | null;
}): ResolvedReadingListItem => {
    const mangaId = overrides.mangaId ?? null;
    const status = overrides.status ?? (mangaId !== null ? 'resolved' : 'ambiguous');
    return {
        item: {
            id: overrides.id,
            listId: 'list-1',
            position: 1024,
            completedInList: overrides.completedInList ?? false,
            mangaId,
            chapterId: mangaId !== null ? mangaId * 100 : null,
            sourceOrder: 1,
            seriesTitle: overrides.seriesTitle,
            issueNumber: overrides.issueNumber ?? null,
            chapterName: null,
            scanlator: null,
            thumbnailUrl: null,
            notes: null,
            addedAt: 1000,
            updatedAt: 1000,
        },
        status,
        matchMethod: status === 'resolved' ? 'exact_id' : 'none',
        manga:
            mangaId !== null
                ? {
                      id: mangaId,
                      title: overrides.seriesTitle,
                      thumbnailUrl: `/api/v1/manga/${mangaId}/thumbnail`,
                      inLibrary: true,
                      sourceId: '1',
                      sourceName: overrides.sourceName ?? 'Weeb Central (EN)',
                  }
                : null,
        chapter:
            mangaId !== null
                ? {
                      id: mangaId * 100,
                      mangaId,
                      name: `Ch. ${overrides.issueNumber ?? '1'}`,
                      chapterNumber: Number(overrides.issueNumber ?? 1),
                      sourceOrder: 1,
                      scanlator: null,
                      isRead: false,
                      isDownloaded: false,
                      isBookmarked: false,
                      pageCount: 20,
                      lastPageRead: 0,
                  }
                : null,
        candidates: [],
    };
};

describe('readingListBlocks', () => {
    it('groups consecutive runs by series and keeps linked + unlinked same-title items in one block', () => {
        const entries = [
            makeEntry({ id: 'n1', seriesTitle: 'Naruto', issueNumber: '1', mangaId: 836, completedInList: true }),
            makeEntry({ id: 'n2', seriesTitle: 'Naruto', issueNumber: '2', mangaId: 836 }),
            makeEntry({ id: 'b1', seriesTitle: 'Boruto', issueNumber: '3', mangaId: 5757 }),
            makeEntry({ id: 'bl1', seriesTitle: 'Bleach', issueNumber: '24', mangaId: 750 }),
            makeEntry({ id: 'bl2', seriesTitle: 'Bleach', issueNumber: '25', mangaId: null, status: 'ambiguous' }),
            makeEntry({ id: 'bl3', seriesTitle: 'Bleach', issueNumber: '26', mangaId: null, status: 'missing' }),
        ];

        const orderMap = new Map(entries.map((entry, idx) => [entry.item.id, idx + 1]));
        const blocks = buildReadingListBlocks(entries, {
            orderIndexByItemId: orderMap,
            cursorItemId: 'n2',
        });

        expect(blocks).toHaveLength(3);
        expect(blocks[0]).toMatchObject({
            id: 'n1',
            seriesTitle: 'Naruto',
            issueRangeLabel: '#1 – #2',
            startOrderNumber: 1,
            endOrderNumber: 2,
            completedCount: 1,
            containsCursor: true,
            canMergeWithPrevious: false,
        });
        expect(blocks[1]).toMatchObject({
            id: 'b1',
            seriesTitle: 'Boruto',
            issueRangeLabel: '#3',
            startOrderNumber: 3,
            endOrderNumber: 3,
        });
        expect(blocks[2]).toMatchObject({
            id: 'bl1',
            seriesTitle: 'Bleach',
            issueRangeLabel: '#24 – #26',
            resolvedCount: 1,
            ambiguousCount: 1,
            missingCount: 1,
        });
    });

    it('separates adjacent runs explicitly linked to different manga IDs', () => {
        const wc = makeEntry({ id: 'a', seriesTitle: 'Bleach', issueNumber: '1', mangaId: 750 });
        const mf = makeEntry({ id: 'b', seriesTitle: 'Bleach', issueNumber: '2', mangaId: 1645 });
        expect(entriesBelongToSameSeries(wc, mf)).toBe(false);
    });

    it('supports explicit split boundaries with canMergeWithPrevious and exact block move indices', () => {
        const entries = [
            makeEntry({ id: 'n1', seriesTitle: 'Naruto', issueNumber: '1', mangaId: 836 }),
            makeEntry({ id: 'n2', seriesTitle: 'Naruto', issueNumber: '2', mangaId: 836 }),
            makeEntry({ id: 'n3', seriesTitle: 'Naruto', issueNumber: '3', mangaId: 836 }),
            makeEntry({ id: 'n4', seriesTitle: 'Naruto', issueNumber: '4', mangaId: 836 }),
            makeEntry({ id: 'bl1', seriesTitle: 'Bleach', issueNumber: '24', mangaId: 750 }),
            makeEntry({ id: 'bl2', seriesTitle: 'Bleach', issueNumber: '25', mangaId: 750 }),
        ];

        const blocks = buildReadingListBlocks(entries, {
            splitBeforeItemIds: new Set(['n3']),
        });

        expect(blocks).toHaveLength(3);
        expect(blocks[0].itemIds).toEqual(['n1', 'n2']);
        expect(blocks[1].itemIds).toEqual(['n3', 'n4']);
        expect(blocks[1].canMergeWithPrevious).toBe(true);
        expect(blocks[2].itemIds).toEqual(['bl1', 'bl2']);

        // Moving Bleach (index 2) to index 1 (between Naruto #1-2 and Naruto #3-4) -> insert at flat index 2
        expect(computeBlockMoveTargetIndex(blocks, 2, 1)).toBe(2);
        // Moving Naruto #1-2 (index 0) to bottom (index 2) -> insert after remaining 4 items -> flat index 4
        expect(computeBlockMoveTargetIndex(blocks, 0, 2)).toBe(4);
    });
});
