/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { create } from 'zustand';
import { GlobalMetaHistorySuppressionRepository } from '@/features/history/storage/historySuppressionRepo.ts';
import type { HistoryEntryTimestampRef, HistorySuppressionState } from '@/features/history/utils/historySuppression.ts';
import {
    EMPTY_HISTORY_SUPPRESSION_STATE,
    clearAllHistoryInState,
    hideHistoryChaptersInState,
    hideHistoryMangaInState,
} from '@/features/history/utils/historySuppression.ts';
import { createSuwayomiServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';

let repoSingleton: GlobalMetaHistorySuppressionRepository | null = null;

const getHistorySuppressionRepo = (): GlobalMetaHistorySuppressionRepository => {
    if (!repoSingleton) {
        repoSingleton = new GlobalMetaHistorySuppressionRepository({
            client: createSuwayomiServerMetaClient(),
        });
    }
    return repoSingleton;
};

interface HistorySuppressionStoreState {
    suppression: HistorySuppressionState;
    hasLoaded: boolean;
    isLoading: boolean;

    load: (forceRefresh?: boolean) => Promise<void>;
    hideChapters: (entries: readonly Pick<HistoryEntryTimestampRef, 'id' | 'lastReadAt'>[]) => Promise<void>;
    hideManga: (
        mangaId: number,
        maxLastReadAt: string | number,
        chapterIdsToPrune?: readonly number[],
    ) => Promise<void>;
    clearAll: (loadedEntries?: readonly Pick<HistoryEntryTimestampRef, 'lastReadAt'>[]) => Promise<void>;
}

export const useHistorySuppressionStore = create<HistorySuppressionStoreState>((set, get) => ({
    suppression: EMPTY_HISTORY_SUPPRESSION_STATE,
    hasLoaded: false,
    isLoading: false,

    async load(forceRefresh = true) {
        set({ isLoading: true });
        try {
            const suppression = await getHistorySuppressionRepo().getState({ forceRefresh });
            set({ suppression, hasLoaded: true, isLoading: false });
        } catch {
            set({ hasLoaded: true, isLoading: false });
        }
    },

    async hideChapters(entries) {
        const previous = get().suppression;
        const optimistic = hideHistoryChaptersInState(previous, entries);
        set({ suppression: optimistic });

        try {
            const persisted = await getHistorySuppressionRepo().hideChapters(entries);
            set({ suppression: persisted });
        } catch (err) {
            set({ suppression: previous });
            throw err;
        }
    },

    async hideManga(mangaId, maxLastReadAt, chapterIdsToPrune = []) {
        const previous = get().suppression;
        const optimistic = hideHistoryMangaInState(previous, mangaId, maxLastReadAt, chapterIdsToPrune);
        set({ suppression: optimistic });

        try {
            const persisted = await getHistorySuppressionRepo().hideManga(mangaId, maxLastReadAt, chapterIdsToPrune);
            set({ suppression: persisted });
        } catch (err) {
            set({ suppression: previous });
            throw err;
        }
    },

    async clearAll(loadedEntries = []) {
        const previous = get().suppression;
        const optimistic = clearAllHistoryInState(Math.floor(Date.now() / 1000), loadedEntries);
        set({ suppression: optimistic });

        try {
            const persisted = await getHistorySuppressionRepo().clearAll(loadedEntries);
            set({ suppression: persisted });
        } catch (err) {
            set({ suppression: previous });
            throw err;
        }
    },
}));
