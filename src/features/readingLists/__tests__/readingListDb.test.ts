/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ReadingListSidecarValidationError } from '@/features/readingLists/sidecar/readingListSidecar.ts';
import { ReadingListRepository, getReadingListDbName } from '@/features/readingLists/storage/readingListDb.ts';

describe('ReadingListRepository (IndexedDB)', () => {
    let repo: ReadingListRepository;
    let tick = 1730000000000;

    beforeEach(() => {
        tick = 1730000000000;
        repo = new ReadingListRepository({
            dbName: `reading_lists_test_${Math.random().toString(36).slice(2)}`,
            indexedDB: new IDBFactory(),
            now: () => {
                tick += 100;
                return tick;
            },
        });
    });

    afterEach(async () => {
        await repo.close();
    });

    it('namespaces database names cleanly for reverse-proxy subpaths', () => {
        expect(getReadingListDbName('')).toBe('suwayomi_reading_lists');
        expect(getReadingListDbName('/suwayomi/')).toBe('suwayomi_reading_lists_suwayomi');
        expect(getReadingListDbName('/apps/suwayomi-web')).toBe('suwayomi_reading_lists_apps_suwayomi-web');
    });

    it('creates lists, preserves duplicate chapter entries as distinct rows, and manages cursor independently', async () => {
        const list = await repo.createList({ name: 'Spider-Verse', description: 'Event order' });

        const added = await repo.addItems(list.id, [
            { mangaId: 1, chapterId: 100, sourceOrder: 1, seriesTitle: 'Amazing Spider-Man', issueNumber: '1' },
            {
                mangaId: 1,
                chapterId: 100,
                sourceOrder: 1,
                seriesTitle: 'Amazing Spider-Man',
                issueNumber: '1',
                notes: 'Re-read',
            },
            { mangaId: 2, chapterId: 200, sourceOrder: 4, seriesTitle: 'Edge of Spider-Verse', issueNumber: '4' },
        ]);

        expect(added).toHaveLength(3);
        expect(added[0].id).not.toBe(added[1].id);
        expect(added[0].chapterId).toBe(100);
        expect(added[1].chapterId).toBe(100);

        const listAfterAdd = await repo.getList(list.id);
        expect(listAfterAdd?.cursorItemId).toBe(added[0].id);

        // Complete first occurrence only — second duplicate occurrence stays uncompleted
        const firstAdvance = await repo.markItemCompletedAndAdvance(list.id, added[0].id);
        expect(firstAdvance.item.completedInList).toBe(true);
        expect(firstAdvance.list.cursorItemId).toBe(added[1].id);
        expect(firstAdvance.nextItem?.id).toBe(added[1].id);

        const storedItems = await repo.getItems(list.id);
        expect(storedItems[0].completedInList).toBe(true);
        expect(storedItems[1].completedInList).toBe(false);
        expect(storedItems[2].completedInList).toBe(false);
    });

    it('reorders items via moveItem and updates cursor if cursor item is removed', async () => {
        const list = await repo.createList({ name: 'X-Men' });
        const [a, b, c] = await repo.addItems(list.id, [
            { seriesTitle: 'Uncanny X-Men', issueNumber: '1' },
            { seriesTitle: 'New Mutants', issueNumber: '1' },
            { seriesTitle: 'X-Factor', issueNumber: '1' },
        ]);

        const reordered = await repo.moveItem(list.id, c.id, 0);
        expect(reordered.map((item) => item.id)).toEqual([c.id, a.id, b.id]);

        await repo.setCursor(list.id, a.id);
        await repo.removeItem(list.id, a.id);

        const updatedList = await repo.getList(list.id);
        expect(updatedList?.cursorItemId).toBe(b.id);
    });

    it('round-trips exportSidecar -> clearAll -> importSidecar(replace) losslessly', async () => {
        const list = await repo.createList({ name: 'Annihilation', description: 'Cosmic saga' });
        const [item1, item2] = await repo.addItems(list.id, [
            { mangaId: 5, chapterId: 50, sourceOrder: 1, seriesTitle: 'Drax the Destroyer', issueNumber: '1' },
            { mangaId: 6, chapterId: 60, sourceOrder: 1, seriesTitle: 'Annihilation: Prologue', issueNumber: '1' },
        ]);
        await repo.markItemCompletedAndAdvance(list.id, item1.id);

        const exported = await repo.exportSidecar();
        expect(exported.schemaVersion).toBe(1);
        expect(exported.lists).toHaveLength(1);
        expect(exported.lists[0].cursorItemId).toBe(item2.id);

        await repo.clearAll();
        expect(await repo.getAllLists()).toHaveLength(0);

        const summary = await repo.importSidecar(exported, { mode: 'replace' });
        expect(summary.importedListIds).toEqual([list.id]);
        expect(summary.importedItemCount).toBe(2);

        const restoredList = await repo.getList(list.id);
        const restoredItems = await repo.getItems(list.id);
        expect(restoredList?.cursorItemId).toBe(item2.id);
        expect(restoredItems.map((i) => ({ id: i.id, completed: i.completedInList }))).toEqual([
            { id: item1.id, completed: true },
            { id: item2.id, completed: false },
        ]);
    });

    it('preserves unrelated lists on importSidecar(merge) and rejects invalid sidecars', async () => {
        const existing = await repo.createList({ name: 'Existing Local List' });
        await repo.addItems(existing.id, [{ seriesTitle: 'Saga', issueNumber: '1' }]);

        await expect(repo.importSidecar({ schemaVersion: 99, exportedAt: 1, lists: [] })).rejects.toBeInstanceOf(
            ReadingListSidecarValidationError,
        );

        const importedSidecar = {
            schemaVersion: 1,
            exportedAt: 1730000001000,
            lists: [
                {
                    id: 'imported-1',
                    name: 'Imported Event',
                    description: null,
                    cursorItemId: 'imp-item-1',
                    createdAt: 1000,
                    updatedAt: 1000,
                    items: [
                        {
                            id: 'imp-item-1',
                            position: 1024,
                            completedInList: false,
                            mangaId: null,
                            chapterId: null,
                            sourceOrder: null,
                            seriesTitle: 'Daredevil',
                            issueNumber: '1',
                            chapterName: null,
                            scanlator: null,
                            thumbnailUrl: null,
                            notes: null,
                            addedAt: 1000,
                            updatedAt: 1000,
                        },
                    ],
                },
            ],
        };

        await repo.importSidecar(importedSidecar, { mode: 'merge' });

        const allLists = await repo.getAllLists();
        expect(allLists.map((l) => l.id).sort()).toEqual([existing.id, 'imported-1'].sort());
    });
});
