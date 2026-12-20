/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { HistoryEntryTimestampRef, HistorySuppressionState } from '@/features/history/utils/historySuppression.ts';
import {
    EMPTY_HISTORY_SUPPRESSION_STATE,
    clearAllHistoryInState,
    hideHistoryChaptersInState,
    hideHistoryMangaInState,
    parseHistorySuppressionState,
    serializeHistorySuppressionState,
} from '@/features/history/utils/historySuppression.ts';
import type { ServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';
import type { ServerMetaRecord } from '@/features/serverMeta/serverMetaCodec.ts';
import {
    applyMetaBatchToRecord,
    buildServerMetaKey,
    decodeChunkedMeta,
} from '@/features/serverMeta/serverMetaCodec.ts';

export const HISTORY_SUPPRESSION_META_KEY = buildServerMetaKey('history_hidden_v1');

export interface GlobalMetaHistorySuppressionRepositoryOptions {
    client: ServerMetaClient;
    nowSeconds?: () => number;
}

export class GlobalMetaHistorySuppressionRepository {
    private readonly client: ServerMetaClient;

    private readonly nowSeconds: () => number;

    private rawGlobalMeta: ServerMetaRecord = {};

    private cachedState: HistorySuppressionState = EMPTY_HISTORY_SUPPRESSION_STATE;

    private loaded = false;

    private loadPromise: Promise<void> | null = null;

    private mutationQueue: Promise<unknown> = Promise.resolve();

    constructor(options: GlobalMetaHistorySuppressionRepositoryOptions) {
        this.client = options.client;
        this.nowSeconds = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));
    }

    private enqueueMutation<T>(operation: () => Promise<T>): Promise<T> {
        const next = this.mutationQueue.then(operation, operation);
        this.mutationQueue = next.then(
            () => undefined,
            () => undefined,
        );
        return next;
    }

    private hydrateFromRawMeta(meta: ServerMetaRecord): void {
        this.rawGlobalMeta = { ...meta };
        const rawValue = decodeChunkedMeta(this.rawGlobalMeta, HISTORY_SUPPRESSION_META_KEY);
        this.cachedState = parseHistorySuppressionState(rawValue);
        this.loaded = true;
    }

    public async refreshFromServer(networkOnly: boolean = true): Promise<HistorySuppressionState> {
        const meta = await this.client.getGlobalMetaMap({ networkOnly });
        this.hydrateFromRawMeta(meta);
        return this.cachedState;
    }

    private async ensureLoaded(): Promise<void> {
        if (this.loaded) {
            return;
        }
        if (!this.loadPromise) {
            this.loadPromise = this.refreshFromServer(true)
                .then(() => undefined)
                .finally(() => {
                    this.loadPromise = null;
                });
        }
        await this.loadPromise;
    }

    private async persistState(nextState: HistorySuppressionState): Promise<HistorySuppressionState> {
        const serialized = serializeHistorySuppressionState(nextState);
        const operations = {
            sets: [{ baseKey: HISTORY_SUPPRESSION_META_KEY, value: serialized }],
        };
        await this.client.batchUpdateGlobalMeta(operations, this.rawGlobalMeta);
        this.rawGlobalMeta = applyMetaBatchToRecord(this.rawGlobalMeta, operations);
        this.cachedState = nextState;
        return this.cachedState;
    }

    public async getState(options: { forceRefresh?: boolean } = {}): Promise<HistorySuppressionState> {
        if (options.forceRefresh) {
            return this.refreshFromServer(true);
        }
        await this.ensureLoaded();
        return this.cachedState;
    }

    public async hideChapters(
        entries: readonly Pick<HistoryEntryTimestampRef, 'id' | 'lastReadAt'>[],
    ): Promise<HistorySuppressionState> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const nextState = hideHistoryChaptersInState(this.cachedState, entries);
            if (nextState === this.cachedState) {
                return this.cachedState;
            }
            return this.persistState(nextState);
        });
    }

    public async hideManga(
        mangaId: number,
        maxLastReadAt: string | number,
        chapterIdsToPrune: readonly number[] = [],
    ): Promise<HistorySuppressionState> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const nextState = hideHistoryMangaInState(this.cachedState, mangaId, maxLastReadAt, chapterIdsToPrune);
            return this.persistState(nextState);
        });
    }

    public async clearAll(
        loadedEntries: readonly Pick<HistoryEntryTimestampRef, 'lastReadAt'>[] = [],
    ): Promise<HistorySuppressionState> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const nextState = clearAllHistoryInState(this.nowSeconds(), loadedEntries);
            return this.persistState(nextState);
        });
    }
}
