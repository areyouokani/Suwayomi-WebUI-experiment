/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it, vi } from 'vitest';
import type {
    ReadingListItemRecord,
    ResolverChapterNode,
    ResolverMangaNode,
} from '@/features/readingLists/ReadingLists.types.ts';
import type { ReadingListGraphQLDataSource } from '@/features/readingLists/resolver/readingListResolver.ts';
import { resolveReadingListItems } from '@/features/readingLists/resolver/readingListResolver.ts';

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

const makeManga = (overrides: Partial<ResolverMangaNode> & { id: number; title: string }): ResolverMangaNode => ({
    thumbnailUrl: `/api/v1/manga/${overrides.id}/thumbnail`,
    inLibrary: true,
    sourceId: '1',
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
    pageCount: 22,
    lastPageRead: 0,
    ...overrides,
});

const createMockDataSource = (mangas: ResolverMangaNode[], chapters: ResolverChapterNode[]) => {
    const getChaptersByIds = vi.fn(async (ids: number[]) => {
        const idSet = new Set(ids);
        return chapters.filter((ch) => idSet.has(ch.id));
    });
    const getMangasByIds = vi.fn(async (ids: number[]) => {
        const idSet = new Set(ids);
        return mangas.filter((m) => idSet.has(m.id));
    });
    const getAllMangas = vi.fn(async () => mangas);
    const getChaptersByMangaIds = vi.fn(async (mangaIds: number[]) => {
        const idSet = new Set(mangaIds);
        return chapters.filter((ch) => idSet.has(ch.mangaId));
    });

    const dataSource: ReadingListGraphQLDataSource = {
        getChaptersByIds,
        getMangasByIds,
        getAllMangas,
        getChaptersByMangaIds,
    };

    return {
        dataSource,
        spies: { getChaptersByIds, getMangasByIds, getAllMangas, getChaptersByMangaIds },
    };
};

describe('resolveReadingListItems', () => {
    it('resolves exact chapterId matches first without triggering fallback catalog queries', async () => {
        const mangas = [makeManga({ id: 10, title: 'Batman (2016)' })];
        const chapters = [makeChapter({ id: 1001, mangaId: 10, chapterNumber: 1, name: 'Batman #1', sourceOrder: 1 })];
        const { dataSource, spies } = createMockDataSource(mangas, chapters);

        const items = [
            makeItem({
                id: 'row-1',
                mangaId: 10,
                chapterId: 1001,
                seriesTitle: 'Old Renamed Title',
                issueNumber: '999',
            }),
        ];

        const [resolved] = await resolveReadingListItems(items, dataSource);

        expect(resolved.status).toBe('resolved');
        expect(resolved.matchMethod).toBe('exact_id');
        expect(resolved.chapter?.id).toBe(1001);
        expect(resolved.manga?.id).toBe(10);
        expect(spies.getChaptersByIds).toHaveBeenCalledTimes(1);
        expect(spies.getAllMangas).not.toHaveBeenCalled();
    });

    it('falls back to normalized seriesTitle + issueNumber when chapterId is absent or stale', async () => {
        const mangas = [
            makeManga({ id: 20, title: 'The Amazing Spider-Man (2018)' }),
            makeManga({ id: 21, title: 'Venom (2018)' }),
        ];
        const chapters = [
            makeChapter({ id: 2001, mangaId: 20, chapterNumber: 1, name: 'Issue #01', sourceOrder: 1 }),
            makeChapter({ id: 2002, mangaId: 20, chapterNumber: 1, name: 'Annual #1', sourceOrder: 2 }),
            makeChapter({ id: 2101, mangaId: 21, chapterNumber: 3.5, name: 'Venom #3.5', sourceOrder: 4 }),
        ];
        const { dataSource } = createMockDataSource(mangas, chapters);

        const items = [
            makeItem({
                id: 'row-stale',
                mangaId: 999,
                chapterId: 99999, // stale ID from another server
                seriesTitle: 'Amazing Spider-Man',
                issueNumber: '#001',
            }),
            makeItem({
                id: 'row-annual',
                seriesTitle: 'The Amazing Spider-Man (2018)',
                issueNumber: 'Annual #1',
            }),
            makeItem({
                id: 'row-decimal',
                seriesTitle: 'Venom',
                issueNumber: '03.50',
            }),
        ];

        const results = await resolveReadingListItems(items, dataSource);

        expect(results[0].status).toBe('resolved');
        expect(results[0].matchMethod).toBe('normalized_fallback');
        expect(results[0].chapter?.id).toBe(2001);

        expect(results[1].status).toBe('resolved');
        expect(results[1].matchMethod).toBe('normalized_fallback');
        expect(results[1].chapter?.id).toBe(2002);

        expect(results[2].status).toBe('resolved');
        expect(results[2].chapter?.id).toBe(2101);
    });

    it('marks multiple scanlators or multiple series runs as ambiguous with all candidates preserved', async () => {
        const mangas = [
            makeManga({ id: 30, title: 'Batman (1940)' }),
            makeManga({ id: 31, title: 'Batman (2016)' }),
            makeManga({ id: 32, title: 'Chainsaw Man' }),
        ];
        const chapters = [
            makeChapter({ id: 3001, mangaId: 30, chapterNumber: 1, name: '#1' }),
            makeChapter({ id: 3101, mangaId: 31, chapterNumber: 1, name: '#1' }),
            makeChapter({ id: 3201, mangaId: 32, chapterNumber: 10, name: 'Ch. 10', scanlator: 'Group A' }),
            makeChapter({ id: 3202, mangaId: 32, chapterNumber: 10, name: 'Ch. 10', scanlator: 'Group B' }),
        ];
        const { dataSource } = createMockDataSource(mangas, chapters);

        const items = [
            // Base title "Batman" matches both Batman (1940) and Batman (2016)
            makeItem({ id: 'ambig-run', seriesTitle: 'Batman', issueNumber: '1' }),
            // Strict title "Batman (2016)" resolves unambiguously
            makeItem({ id: 'strict-run', seriesTitle: 'Batman (2016)', issueNumber: '1' }),
            // Multiple scanlators for same chapter number
            makeItem({ id: 'ambig-scanlator', seriesTitle: 'Chainsaw Man', issueNumber: '10' }),
        ];

        const results = await resolveReadingListItems(items, dataSource);

        expect(results[0].status).toBe('ambiguous');
        expect(results[0].candidates.map((c) => c.chapter.id).sort()).toEqual([3001, 3101]);

        expect(results[1].status).toBe('resolved');
        expect(results[1].chapter?.id).toBe(3101);

        expect(results[2].status).toBe('ambiguous');
        expect(results[2].candidates.map((c) => c.chapter.id).sort()).toEqual([3201, 3202]);
    });

    it('auto-resolves to the sole in-library match when other candidates are non-library browse-cache duplicates', async () => {
        const mangas = [
            makeManga({ id: 172, title: 'Bleach', inLibrary: false, sourceId: 'old', sourceName: null }),
            makeManga({ id: 750, title: 'Bleach', inLibrary: true, sourceId: 'wc', sourceName: 'Weeb Central (EN)' }),
            makeManga({ id: 1645, title: 'Bleach', inLibrary: false, sourceId: 'mf', sourceName: 'MangaFire (EN)' }),
            makeManga({ id: 901, title: 'Gintama', inLibrary: false, sourceId: 'wc', sourceName: 'Weeb Central (EN)' }),
            makeManga({ id: 902, title: 'Gintama', inLibrary: false, sourceId: 'mf', sourceName: 'MangaFire (EN)' }),
        ];
        const chapters = [
            makeChapter({ id: 17201, mangaId: 172, chapterNumber: 25, name: 'Ch. 25' }),
            makeChapter({ id: 75001, mangaId: 750, chapterNumber: 25, name: 'Chapter 25' }),
            makeChapter({ id: 164501, mangaId: 1645, chapterNumber: 25, name: 'Chapter 25' }),
            makeChapter({ id: 90101, mangaId: 901, chapterNumber: 1, name: 'Ch. 1' }),
            makeChapter({ id: 90201, mangaId: 902, chapterNumber: 1, name: 'Ch. 1' }),
        ];
        const { dataSource } = createMockDataSource(mangas, chapters);

        const [bleachResult, gintamaResult] = await resolveReadingListItems(
            [
                makeItem({ id: 'bleach-25', seriesTitle: 'Bleach', issueNumber: '25' }),
                makeItem({ id: 'gintama-1', seriesTitle: 'Gintama', issueNumber: '1' }),
            ],
            dataSource,
        );

        // Sole inLibrary copy auto-resolves while keeping all candidates sorted with inLibrary first
        expect(bleachResult.status).toBe('resolved');
        expect(bleachResult.matchMethod).toBe('normalized_fallback');
        expect(bleachResult.manga?.id).toBe(750);
        expect(bleachResult.chapter?.id).toBe(75001);
        expect(bleachResult.candidates[0].manga.id).toBe(750);

        // Zero inLibrary matches stays ambiguous
        expect(gintamaResult.status).toBe('ambiguous');
        expect(gintamaResult.candidates).toHaveLength(2);
    });

    it('returns missing with stored item metadata intact when series or issue is deleted/purged', async () => {
        const { dataSource } = createMockDataSource([], []);

        const deletedItem = makeItem({
            id: 'deleted-row',
            mangaId: 404,
            chapterId: 4041,
            seriesTitle: 'Purged Series',
            issueNumber: '7',
            chapterName: 'Issue #7',
            notes: 'Keep metadata visible for relink',
        });

        const [result] = await resolveReadingListItems([deletedItem], dataSource);

        expect(result.status).toBe('missing');
        expect(result.matchMethod).toBe('none');
        expect(result.chapter).toBeNull();
        expect(result.manga).toBeNull();
        expect(result.item.seriesTitle).toBe('Purged Series');
        expect(result.item.notes).toBe('Keep metadata visible for relink');
    });

    it('preserves duplicate chapter rows and resolves 160-item crossover lists in batched queries', async () => {
        const mangas = [makeManga({ id: 1, title: 'Event Alpha' }), makeManga({ id: 2, title: 'Event Beta' })];
        const chapters: ResolverChapterNode[] = Array.from({ length: 160 }, (_, idx) =>
            makeChapter({
                id: 5000 + idx,
                mangaId: idx % 2 === 0 ? 1 : 2,
                chapterNumber: idx + 1,
                name: `Issue #${idx + 1}`,
                sourceOrder: idx + 1,
            }),
        );
        const { dataSource, spies } = createMockDataSource(mangas, chapters);

        const items: ReadingListItemRecord[] = [
            ...chapters.map((ch, idx) =>
                makeItem({
                    id: `row-${idx}`,
                    position: (idx + 1) * 1024,
                    mangaId: ch.mangaId,
                    chapterId: ch.id,
                    seriesTitle: ch.mangaId === 1 ? 'Event Alpha' : 'Event Beta',
                    issueNumber: String(ch.chapterNumber),
                }),
            ),
            // Duplicate of first chapter with distinct item.id
            makeItem({
                id: 'row-duplicate',
                position: 200000,
                mangaId: 1,
                chapterId: 5000,
                seriesTitle: 'Event Alpha',
                issueNumber: '1',
            }),
        ];

        const results = await resolveReadingListItems(items, dataSource);

        expect(results).toHaveLength(161);
        expect(results.every((r) => r.status === 'resolved')).toBe(true);
        expect(results[0].item.id).toBe('row-0');
        expect(results[160].item.id).toBe('row-duplicate');
        expect(results[0].chapter?.id).toBe(5000);
        expect(results[160].chapter?.id).toBe(5000);
        // Single batched call (not 161 N+1 calls)
        expect(spies.getChaptersByIds).toHaveBeenCalledTimes(1);
        expect(spies.getMangasByIds).toHaveBeenCalledTimes(1);
    });
});
