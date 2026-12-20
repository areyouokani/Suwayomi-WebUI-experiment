/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it, vi } from 'vitest';
import type { ResolverChapterNode, ResolverMangaNode } from '@/features/readingLists/ReadingLists.types.ts';
import { migrateReadingListsForMangaCore } from '@/features/readingLists/resolver/readingListMigrationCore.ts';
import type { ReadingListGraphQLDataSource } from '@/features/readingLists/resolver/readingListResolver.ts';
import { GlobalMetaReadingListRepository } from '@/features/readingLists/storage/readingListServerMetaRepo.ts';
import type { ServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';
import type { ServerMetaRecord } from '@/features/serverMeta/serverMetaCodec.ts';
import { applyMetaBatchToRecord } from '@/features/serverMeta/serverMetaCodec.ts';

const createMockServerMetaClient = () => {
    let globalMeta: ServerMetaRecord = {};
    const client: ServerMetaClient = {
        async getGlobalMetaMap() {
            return { ...globalMeta };
        },
        async batchUpdateGlobalMeta(operations) {
            globalMeta = applyMetaBatchToRecord(globalMeta, operations);
        },
        async getCategoriesMeta() {
            return [];
        },
        async batchUpdateCategoryMetas() {},
    };
    return client;
};

describe('migrateReadingListsForMangaCore', () => {
    it('relinks matched issues across lists, clears stale IDs on unmatched issues, and preserves list progress', async () => {
        const repo = new GlobalMetaReadingListRepository({
            client: createMockServerMetaClient(),
            now: () => 1700000000000,
        });

        const list = await repo.createList({ name: 'Test' });
        await repo.addItems(list.id, [
            {
                seriesTitle: 'Bleach',
                issueNumber: '24',
                mangaId: 750,
                chapterId: 75024,
                sourceOrder: 24,
                completedInList: true,
                notes: 'Keep me',
            },
            {
                seriesTitle: 'Bleach',
                issueNumber: '25',
                mangaId: 750,
                chapterId: 75025,
                sourceOrder: 25,
            },
            {
                seriesTitle: 'Bleach',
                issueNumber: '999', // does not exist on destination source
                mangaId: 750,
                chapterId: 750999,
                sourceOrder: 999,
            },
            {
                seriesTitle: 'Naruto',
                issueNumber: '1',
                mangaId: 836,
                chapterId: 83601,
                sourceOrder: 1,
            },
        ]);

        const destManga: ResolverMangaNode = {
            id: 1645,
            title: 'Bleach',
            thumbnailUrl: '/api/v1/manga/1645/thumbnail',
            inLibrary: true,
            sourceId: '200',
            sourceName: 'MangaFire (EN)',
        };
        const destChapters: ResolverChapterNode[] = [
            {
                id: 164524,
                mangaId: 1645,
                name: 'Chapter 24',
                chapterNumber: 24,
                sourceOrder: 1,
                scanlator: 'Official',
                isRead: false,
                isDownloaded: false,
                isBookmarked: false,
                pageCount: 20,
                lastPageRead: 0,
            },
            {
                id: 164525,
                mangaId: 1645,
                name: 'Chapter 25',
                chapterNumber: 25,
                sourceOrder: 2,
                scanlator: 'Official',
                isRead: false,
                isDownloaded: false,
                isBookmarked: false,
                pageCount: 20,
                lastPageRead: 0,
            },
        ];

        const dataSource: ReadingListGraphQLDataSource = {
            getChaptersByIds: vi.fn(async () => []),
            getMangasByIds: vi.fn(async () => [destManga]),
            getAllMangas: vi.fn(async () => [destManga]),
            getChaptersByMangaIds: vi.fn(async () => destChapters),
        };

        const result = await migrateReadingListsForMangaCore(750, 1645, repo, dataSource);
        expect(result).toEqual({
            affectedListIds: [list.id],
            relinkedCount: 2,
            unlinkedCount: 1,
        });

        const updatedItems = await repo.getItems(list.id);
        expect(updatedItems[0]).toMatchObject({
            mangaId: 1645,
            chapterId: 164524,
            sourceOrder: 1,
            completedInList: true,
            notes: 'Keep me',
        });
        expect(updatedItems[1]).toMatchObject({
            mangaId: 1645,
            chapterId: 164525,
            sourceOrder: 2,
        });
        // Unmatched issue #999 unlinked so it surfaces as Missing instead of pointing at dead source 750
        expect(updatedItems[2]).toMatchObject({
            seriesTitle: 'Bleach',
            issueNumber: '999',
            mangaId: null,
            chapterId: null,
            sourceOrder: null,
        });
        // Unrelated series untouched
        expect(updatedItems[3]).toMatchObject({
            mangaId: 836,
            chapterId: 83601,
        });
    });

    it('returns immediately without querying destination chapters when no list references the migrated manga', async () => {
        const repo = new GlobalMetaReadingListRepository({
            client: createMockServerMetaClient(),
            now: () => 1700000000000,
        });
        const list = await repo.createList({ name: 'Other' });
        await repo.addItems(list.id, [{ seriesTitle: 'Naruto', issueNumber: '1', mangaId: 836, chapterId: 83601 }]);

        const getMangasByIds = vi.fn(async () => []);
        const getChaptersByMangaIds = vi.fn(async () => []);
        const dataSource: ReadingListGraphQLDataSource = {
            getChaptersByIds: vi.fn(async () => []),
            getMangasByIds,
            getAllMangas: vi.fn(async () => []),
            getChaptersByMangaIds,
        };

        const result = await migrateReadingListsForMangaCore(750, 1645, repo, dataSource);
        expect(result).toEqual({ affectedListIds: [], relinkedCount: 0, unlinkedCount: 0 });
        expect(getMangasByIds).not.toHaveBeenCalled();
        expect(getChaptersByMangaIds).not.toHaveBeenCalled();
    });
});
