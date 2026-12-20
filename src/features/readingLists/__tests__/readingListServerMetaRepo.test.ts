/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { ReadingListRepository } from '@/features/readingLists/storage/readingListDb.ts';
import {
    getReadingListItemsMetaKey,
    GlobalMetaReadingListRepository,
    migrateLegacyIndexedDbReadingListsToServer,
    READING_LISTS_INDEX_META_KEY,
} from '@/features/readingLists/storage/readingListServerMetaRepo.ts';
import type { ServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';
import type { ServerMetaRecord } from '@/features/serverMeta/serverMetaCodec.ts';
import { applyMetaBatchToRecord, decodeChunkedMeta, getChunkLengthKey } from '@/features/serverMeta/serverMetaCodec.ts';

const createMockGlobalMetaClient = (initialMeta: ServerMetaRecord = {}) => {
    let globalMeta: ServerMetaRecord = { ...initialMeta };
    const writtenKeyBatches: string[][] = [];

    const client: ServerMetaClient = {
        async getGlobalMetaMap() {
            return { ...globalMeta };
        },
        async batchUpdateGlobalMeta(operations) {
            writtenKeyBatches.push([
                ...(operations.sets ?? []).map((entry) => entry.baseKey),
                ...(operations.deletes ?? []).map((key) => `DELETE:${key}`),
            ]);
            globalMeta = applyMetaBatchToRecord(globalMeta, operations);
        },
        async getCategoriesMeta() {
            return [];
        },
        async batchUpdateCategoryMetas() {},
    };

    return {
        client,
        getMeta: () => ({ ...globalMeta }),
        writtenKeyBatches,
    };
};

describe('GlobalMetaReadingListRepository', () => {
    it('partitions items per reading list in GlobalMeta and syncs across instances', async () => {
        const { client, getMeta, writtenKeyBatches } = createMockGlobalMetaClient();
        const repoA = new GlobalMetaReadingListRepository({ client, now: () => 1700000000000 });

        const listA = await repoA.createList({ name: 'Crisis Event' });
        const listB = await repoA.createList({ name: 'Solo Run' });

        await repoA.addItems(listA.id, [
            { seriesTitle: 'Batman (2016)', issueNumber: '1', mangaId: 10, chapterId: 101 },
            { seriesTitle: 'Detective Comics (2016)', issueNumber: '934', mangaId: 20, chapterId: 201 },
            // Duplicate chapter entry preserved as distinct row
            { seriesTitle: 'Batman (2016)', issueNumber: '1', mangaId: 10, chapterId: 101, notes: 'Re-read' },
        ]);

        const batchBeforeCursor = writtenKeyBatches.length;
        const itemsA = await repoA.getItems(listA.id);
        expect(itemsA).toHaveLength(3);

        // Advancing cursor in List A only touches List A's key + index (never List B)
        const advanced = await repoA.markItemCompletedAndAdvance(listA.id, itemsA[0].id);
        expect(advanced.item.completedInList).toBe(true);
        expect(advanced.nextItem?.id).toBe(itemsA[1].id);
        expect(advanced.list.cursorItemId).toBe(itemsA[1].id);

        const lastWrittenKeys = writtenKeyBatches[batchBeforeCursor];
        expect(lastWrittenKeys).toContain(READING_LISTS_INDEX_META_KEY);
        expect(lastWrittenKeys).toContain(getReadingListItemsMetaKey(listA.id));
        expect(lastWrittenKeys).not.toContain(getReadingListItemsMetaKey(listB.id));

        // Second device reading from server sees full state
        const repoB = new GlobalMetaReadingListRepository({ client, now: () => 1700000002000 });
        const listsB = await repoB.getAllLists();
        expect(listsB).toHaveLength(2);
        const restoredItemsA = await repoB.getItems(listA.id);
        expect(restoredItemsA).toHaveLength(3);
        expect(restoredItemsA[0].completedInList).toBe(true);
        expect(restoredItemsA[2].notes).toBe('Re-read');

        // Deleting List A cleans up List A's meta keys without affecting List B
        await repoB.deleteList(listA.id);
        expect(decodeChunkedMeta(getMeta(), getReadingListItemsMetaKey(listA.id))).toBeNull();
        expect((await repoB.getAllLists()).map((l) => l.id)).toEqual([listB.id]);
    });

    it('chunks large 150-issue crossover reading lists exceeding 4000 chars and cleans up on clearAll', async () => {
        const { client, getMeta } = createMockGlobalMetaClient();
        const repo = new GlobalMetaReadingListRepository({ client, now: () => 1700000000000 });

        const mega = await repo.createList({ name: '150-Issue Event' });
        const entries = Array.from({ length: 150 }, (_, index) => ({
            seriesTitle: `Crossover Tie-In Series ${index + 1}`,
            issueNumber: String(index + 1),
            mangaId: index + 1,
            chapterId: (index + 1) * 10,
            notes: `Tie-in note for issue #${index + 1}`,
        }));
        await repo.addItems(mega.id, entries);

        const itemsKey = getReadingListItemsMetaKey(mega.id);
        expect(Object.hasOwn(getMeta(), getChunkLengthKey(itemsKey))).toBe(true);

        const repoReloaded = new GlobalMetaReadingListRepository({ client, now: () => 1700000001000 });
        const reloadedLists = await repoReloaded.getAllLists();
        expect(reloadedLists).toHaveLength(1);
        const reloadedItems = await repoReloaded.getItems(mega.id);
        expect(reloadedItems).toHaveLength(150);
        expect(reloadedItems[149].issueNumber).toBe('150');

        await repoReloaded.clearAll();
        expect(getMeta()).toEqual({});
    });

    it('supports moveItem, removeItem cursor fallback, and sidecar export/import merge & replace', async () => {
        const { client } = createMockGlobalMetaClient();
        const repo = new GlobalMetaReadingListRepository({ client, now: () => 1700000000000 });

        const list = await repo.createList({ name: 'Order' });
        const added = await repo.addItems(list.id, [
            { seriesTitle: 'Series A', issueNumber: '1' },
            { seriesTitle: 'Series B', issueNumber: '2' },
            { seriesTitle: 'Series C', issueNumber: '3' },
        ]);

        const moved = await repo.moveItem(list.id, added[2].id, 0);
        expect(moved.map((item) => item.seriesTitle)).toEqual(['Series C', 'Series A', 'Series B']);

        const sidecar = await repo.exportSidecar();
        expect(sidecar.lists).toHaveLength(1);
        expect(sidecar.lists[0].items).toHaveLength(3);

        // Removing cursor item shifts cursor to next item
        await repo.setCursor(list.id, added[0].id);
        await repo.removeItem(list.id, added[0].id);
        expect((await repo.getList(list.id))?.cursorItemId).toBe(added[1].id);

        // Replace import restores original 3 items cleanly
        await repo.importSidecar(sidecar, { mode: 'replace' });
        const restored = await repo.getItems(list.id);
        expect(restored.map((item) => item.seriesTitle)).toEqual(['Series C', 'Series A', 'Series B']);
    });

    it('migrates legacy IndexedDB reading lists once without overwriting existing server lists', async () => {
        const legacyRepo = new ReadingListRepository({
            dbName: `legacy_lists_${Math.random().toString(36).slice(2)}`,
            indexedDB: new IDBFactory(),
            now: () => 1700000000000,
        });
        const list = await legacyRepo.createList({ name: 'Legacy Order' });
        await legacyRepo.addItems(list.id, [
            { seriesTitle: 'Batman (2016)', issueNumber: '1', mangaId: 10, chapterId: 101 },
        ]);

        const { client } = createMockGlobalMetaClient();
        const serverRepo = new GlobalMetaReadingListRepository({ client, now: () => 1700000001000 });

        const memoryStorage = new Map<string, string>();
        const storage = {
            getItem: (key: string) => memoryStorage.get(key) ?? null,
            setItem: (key: string, value: string) => {
                memoryStorage.set(key, value);
            },
        };

        const first = await migrateLegacyIndexedDbReadingListsToServer(serverRepo, { legacyRepo, storage });
        expect(first).toEqual({ migrated: true, migratedListCount: 1, migratedItemCount: 1 });

        const serverLists = await serverRepo.getAllLists();
        expect(serverLists.map((entry) => entry.name)).toEqual(['Legacy Order']);
        expect((await serverRepo.getItems(list.id)).map((item) => item.seriesTitle)).toEqual(['Batman (2016)']);

        const second = await migrateLegacyIndexedDbReadingListsToServer(serverRepo, { legacyRepo, storage });
        expect(second).toEqual({ migrated: false, migratedListCount: 0, migratedItemCount: 0 });

        await legacyRepo.close();
    });
});
