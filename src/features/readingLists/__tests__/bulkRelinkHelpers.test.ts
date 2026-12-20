/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import type {
    ReadingListItemRecord,
    ResolvedReadingListItem,
    ResolverChapterNode,
    ResolverMangaNode,
} from '@/features/readingLists/ReadingLists.types.ts';
import {
    buildBulkRelinkPatches,
    findSiblingUnresolvedItems,
    groupUnresolvedBySeries,
    matchItemsToTargetManga,
} from '@/features/readingLists/utils/bulkRelinkHelpers.ts';

const makeManga = (overrides: Partial<ResolverMangaNode> & { id: number; title: string }): ResolverMangaNode => ({
    thumbnailUrl: `/api/v1/manga/${overrides.id}/thumbnail`,
    inLibrary: false,
    sourceId: '1',
    sourceName: 'Source A',
    ...overrides,
});

const makeChapter = (
    overrides: Partial<ResolverChapterNode> & { id: number; mangaId: number; chapterNumber: number; name: string },
): ResolverChapterNode => ({
    sourceOrder: 1,
    scanlator: null,
    isRead: false,
    isDownloaded: false,
    isBookmarked: false,
    pageCount: 20,
    lastPageRead: 0,
    ...overrides,
});

const makeItem = (
    overrides: Partial<ReadingListItemRecord> & { id: string; seriesTitle: string },
): ReadingListItemRecord => ({
    listId: 'list-1',
    position: 1024,
    completedInList: false,
    mangaId: null,
    chapterId: null,
    sourceOrder: null,
    issueNumber: null,
    chapterName: null,
    scanlator: null,
    thumbnailUrl: null,
    notes: null,
    addedAt: 1000,
    updatedAt: 1000,
    ...overrides,
});

describe('bulkRelinkHelpers', () => {
    it('groups unresolved items by series and ranks suggested candidate mangas by library status and coverage', () => {
        const wc = makeManga({ id: 750, title: 'Bleach', inLibrary: true, sourceName: 'Weeb Central (EN)' });
        const mf = makeManga({ id: 1645, title: 'Bleach', inLibrary: false, sourceName: 'MangaFire (EN)' });

        const entries: ResolvedReadingListItem[] = [
            {
                item: makeItem({ id: 'bl-25', seriesTitle: 'Bleach', issueNumber: '25' }),
                status: 'ambiguous',
                matchMethod: 'none',
                manga: null,
                chapter: null,
                candidates: [
                    { manga: mf, chapter: makeChapter({ id: 1, mangaId: 1645, chapterNumber: 25, name: 'Ch 25' }) },
                    { manga: wc, chapter: makeChapter({ id: 2, mangaId: 750, chapterNumber: 25, name: 'Ch 25' }) },
                ],
            },
            {
                item: makeItem({ id: 'bl-26', seriesTitle: 'Bleach', issueNumber: '26' }),
                status: 'ambiguous',
                matchMethod: 'none',
                manga: null,
                chapter: null,
                candidates: [
                    { manga: wc, chapter: makeChapter({ id: 3, mangaId: 750, chapterNumber: 26, name: 'Ch 26' }) },
                ],
            },
            {
                item: makeItem({ id: 'op-1', seriesTitle: 'One Piece', issueNumber: '1' }),
                status: 'missing',
                matchMethod: 'none',
                manga: null,
                chapter: null,
                candidates: [],
            },
        ];

        const groups = groupUnresolvedBySeries(entries);
        expect(groups).toHaveLength(2);
        expect(groups[0].seriesTitle).toBe('Bleach');
        expect(groups[0].ambiguousCount).toBe(2);
        expect(groups[0].suggestedMangas.map((s) => ({ id: s.manga.id, matched: s.matchedCount }))).toEqual([
            { id: 750, matched: 2 },
            { id: 1645, matched: 1 },
        ]);

        const siblings = findSiblingUnresolvedItems(entries, entries[0]);
        expect(siblings.map((e) => e.item.id)).toEqual(['bl-26']);
    });

    it('matches items to a target manga chapters and preserves unmatched items cleanly', () => {
        const targetManga = makeManga({ id: 751, title: 'Bleach (Color)', inLibrary: true });
        const targetChapters = [
            makeChapter({ id: 101, mangaId: 751, chapterNumber: 24, name: 'Chapter 24', sourceOrder: 24 }),
            makeChapter({
                id: 102,
                mangaId: 751,
                chapterNumber: 25,
                name: 'Chapter 25',
                sourceOrder: 25,
                scanlator: 'Official',
            }),
            makeChapter({
                id: 103,
                mangaId: 751,
                chapterNumber: 25,
                name: 'Chapter 25',
                sourceOrder: 26,
                scanlator: 'Fansub',
            }),
        ];

        const items = [
            makeItem({ id: 'i1', seriesTitle: 'Bleach', issueNumber: '24' }),
            makeItem({ id: 'i2', seriesTitle: 'Bleach', issueNumber: '25', scanlator: 'Fansub' }),
            makeItem({ id: 'i3', seriesTitle: 'Bleach', issueNumber: '999' }),
        ];

        const result = matchItemsToTargetManga(items, targetChapters);
        expect(result.matched.map((m) => ({ itemId: m.item.id, chapterId: m.chapter.id }))).toEqual([
            { itemId: 'i1', chapterId: 101 },
            { itemId: 'i2', chapterId: 103 },
        ]);
        expect(result.unmatched.map((u) => u.id)).toEqual(['i3']);

        const patches = buildBulkRelinkPatches(result.matched, targetManga);
        expect(patches).toHaveLength(2);
        expect(patches[0].patch.mangaId).toBe(751);
        expect(patches[0].patch.chapterId).toBe(101);
    });
});
