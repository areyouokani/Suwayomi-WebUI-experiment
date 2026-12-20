/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import {
    GlobalMetaHistorySuppressionRepository,
    HISTORY_SUPPRESSION_META_KEY,
} from '@/features/history/storage/historySuppressionRepo.ts';
import {
    EMPTY_HISTORY_SUPPRESSION_STATE,
    clearAllHistoryInState,
    filterVisibleHistoryEntries,
    hasReachedClearedHistoryCutoff,
    hideHistoryChaptersInState,
    hideHistoryMangaInState,
    parseHistorySuppressionState,
    serializeHistorySuppressionState,
} from '@/features/history/utils/historySuppression.ts';
import type { ServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';
import type { ServerMetaRecord } from '@/features/serverMeta/serverMetaCodec.ts';
import { applyMetaBatchToRecord, decodeChunkedMeta } from '@/features/serverMeta/serverMetaCodec.ts';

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
    return { client, getMeta: () => ({ ...globalMeta }) };
};

describe('historySuppression pure helpers', () => {
    it('hides deleted chapters and automatically restores them when re-read later', () => {
        const entries = [
            { id: 101, mangaId: 10, lastReadAt: '1700001000' },
            { id: 102, mangaId: 10, lastReadAt: '1700000900' },
            { id: 201, mangaId: 20, lastReadAt: '1700000800' },
        ];

        const afterDelete = hideHistoryChaptersInState(EMPTY_HISTORY_SUPPRESSION_STATE, [entries[0]]);
        expect(filterVisibleHistoryEntries(entries, afterDelete).map((e) => e.id)).toEqual([102, 201]);

        // Re-reading chapter 101 at a newer timestamp makes it visible again
        const rereadEntries = [{ id: 101, mangaId: 10, lastReadAt: '1700005000' }, ...entries.slice(1)];
        expect(filterVisibleHistoryEntries(rereadEntries, afterDelete).map((e) => e.id)).toEqual([101, 102, 201]);
    });

    it('hides all chapters of a series across days via hideHistoryMangaInState and reappears on newer reads', () => {
        const entries = [
            { id: 101, mangaId: 10, lastReadAt: '1700002000' },
            { id: 102, mangaId: 10, lastReadAt: '1699900000' },
            { id: 201, mangaId: 20, lastReadAt: '1700001500' },
        ];

        const withSingle = hideHistoryChaptersInState(EMPTY_HISTORY_SUPPRESSION_STATE, [entries[1]]);
        const afterHideManga = hideHistoryMangaInState(withSingle, 10, 1700002000, [101, 102]);
        expect(afterHideManga.hiddenChapters).toEqual({});
        expect(filterVisibleHistoryEntries(entries, afterHideManga).map((e) => e.id)).toEqual([201]);

        // Reading a new chapter of manga 10 later appears again
        const nextEntries = [{ id: 103, mangaId: 10, lastReadAt: '1700009000' }, ...entries];
        expect(filterVisibleHistoryEntries(nextEntries, afterHideManga).map((e) => e.id)).toEqual([103, 201]);
    });

    it('clears all history with a clearedBefore watermark and detects pagination cutoff', () => {
        const entries = [
            { id: 101, mangaId: 10, lastReadAt: '1700002000' },
            { id: 201, mangaId: 20, lastReadAt: '1700001000' },
        ];

        const cleared = clearAllHistoryInState(1700002500, entries);
        expect(cleared.clearedBefore).toBe(1700002500);
        expect(cleared.hiddenChapters).toEqual({});
        expect(cleared.hiddenMangas).toEqual({});
        expect(filterVisibleHistoryEntries(entries, cleared)).toEqual([]);
        expect(hasReachedClearedHistoryCutoff(entries, cleared.clearedBefore)).toBe(true);

        // Fresh read after clear appears cleanly
        const withFresh = [{ id: 301, mangaId: 30, lastReadAt: '1700003000' }, ...entries];
        expect(filterVisibleHistoryEntries(withFresh, cleared).map((e) => e.id)).toEqual([301]);
        expect(hasReachedClearedHistoryCutoff([withFresh[0]], cleared.clearedBefore)).toBe(false);

        // Serialization round-trip
        const roundTripped = parseHistorySuppressionState(serializeHistorySuppressionState(cleared));
        expect(roundTripped).toEqual(cleared);
    });
});

describe('GlobalMetaHistorySuppressionRepository', () => {
    it('persists single deletes, series deletes, and clearAll in GlobalMeta across instances', async () => {
        const { client, getMeta } = createMockServerMetaClient();
        const repoA = new GlobalMetaHistorySuppressionRepository({
            client,
            nowSeconds: () => 1700005000,
        });

        await repoA.hideChapters([{ id: 101, lastReadAt: '1700001000' }]);
        expect(decodeChunkedMeta(getMeta(), HISTORY_SUPPRESSION_META_KEY)).not.toBeNull();

        const repoB = new GlobalMetaHistorySuppressionRepository({
            client,
            nowSeconds: () => 1700005000,
        });
        const stateB = await repoB.getState();
        expect(stateB.hiddenChapters).toEqual({ '101': 1700001000 });

        await repoB.hideManga(10, 1700002000, [101]);
        expect((await repoA.getState({ forceRefresh: true })).hiddenMangas).toEqual({ '10': 1700002000 });

        await repoA.clearAll([{ lastReadAt: '1700004000' }]);
        const clearedState = await repoB.getState({ forceRefresh: true });
        expect(clearedState).toEqual({
            v: 1,
            clearedBefore: 1700005000,
            hiddenChapters: {},
            hiddenMangas: {},
        });
    });
});
