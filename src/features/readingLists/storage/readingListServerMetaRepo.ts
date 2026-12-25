/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    NewReadingListItemInput,
    ReadingListImportMode,
    ReadingListItemRecord,
    ReadingListRecord,
    ReadingListSidecarV1,
} from '@/features/readingLists/ReadingLists.types.ts';
import {
    ReadingListSidecarValidationError,
    serializeReadingListSidecar,
    validateReadingListSidecar,
} from '@/features/readingLists/sidecar/readingListSidecar.ts';
import { createReadingListId } from '@/features/readingLists/utils/id.ts';
import {
    computeInsertedPositionsBatch,
    computeMovePosition,
    rebalancePositions,
    sortByPosition,
} from '@/features/readingLists/utils/positionSpacing.ts';
import { createMutationQueue } from '@/features/serverMeta/mutationQueue.ts';
import type { ServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';
import type { ServerMetaRecord } from '@/features/serverMeta/serverMetaCodec.ts';
import {
    applyMetaBatchToRecord,
    buildServerMetaKey,
    decodeChunkedMeta,
} from '@/features/serverMeta/serverMetaCodec.ts';

export const READING_LISTS_INDEX_META_KEY = buildServerMetaKey('readingLists_index_v1');

export const getReadingListItemsMetaKey = (listId: string): string => buildServerMetaKey(`readingList_${listId}_v1`);

export type ReadingListItemPatch = Partial<
    Pick<
        ReadingListItemRecord,
        | 'completedInList'
        | 'mangaId'
        | 'chapterId'
        | 'sourceOrder'
        | 'seriesTitle'
        | 'issueNumber'
        | 'chapterName'
        | 'scanlator'
        | 'thumbnailUrl'
        | 'notes'
    >
>;

export interface IReadingListRepository {
    getAllLists: () => Promise<ReadingListRecord[]>;
    getList: (listId: string) => Promise<ReadingListRecord | null>;
    createList: (input: { id?: string; name: string; description?: string | null }) => Promise<ReadingListRecord>;
    updateList: (
        listId: string,
        patch: Partial<Pick<ReadingListRecord, 'name' | 'description' | 'cursorItemId'>>,
    ) => Promise<ReadingListRecord>;
    deleteList: (listId: string) => Promise<void>;
    getItems: (listId: string) => Promise<ReadingListItemRecord[]>;
    getItem: (itemId: string) => Promise<ReadingListItemRecord | null>;
    addItems: (
        listId: string,
        inputs: readonly NewReadingListItemInput[],
        options?: { insertAfterItemId?: string | null },
    ) => Promise<ReadingListItemRecord[]>;
    moveItem: (listId: string, itemId: string, targetIndex: number) => Promise<ReadingListItemRecord[]>;
    moveItemsBlock: (
        listId: string,
        itemIds: readonly string[],
        targetIndexInRemaining: number,
    ) => Promise<ReadingListItemRecord[]>;
    updateItem: (itemId: string, patch: ReadingListItemPatch) => Promise<ReadingListItemRecord>;
    updateItems: (
        listId: string,
        updates: readonly { itemId: string; patch: ReadingListItemPatch }[],
    ) => Promise<ReadingListItemRecord[]>;
    removeItem: (listId: string, itemId: string) => Promise<void>;
    removeItems: (listId: string, itemIds: readonly string[]) => Promise<void>;
    setCursor: (listId: string, cursorItemId: string | null) => Promise<ReadingListRecord>;
    markItemCompletedAndAdvance: (
        listId: string,
        itemId: string,
    ) => Promise<{
        list: ReadingListRecord;
        item: ReadingListItemRecord;
        nextItem: ReadingListItemRecord | null;
    }>;
    exportSidecar: (listIds?: readonly string[]) => Promise<ReadingListSidecarV1>;
    importSidecar: (
        rawSidecar: unknown,
        options?: { mode?: ReadingListImportMode },
    ) => Promise<{ importedListIds: string[]; importedItemCount: number }>;
    clearAll: () => Promise<void>;
}

interface CompactReadingListItemV1 {
    id: string;
    p: number;
    c?: true;
    m?: number;
    ch?: number;
    so?: number;
    st: string;
    in?: string;
    cn?: string;
    sc?: string;
    th?: string;
    n?: string;
    a: number;
    u: number;
}

interface ReadingListsIndexPayloadV1 {
    v: 1;
    lists: ReadingListRecord[];
}

interface ReadingListItemsPayloadV1 {
    v: 1;
    items: CompactReadingListItemV1[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const compactItem = (item: ReadingListItemRecord): CompactReadingListItemV1 => {
    const out: CompactReadingListItemV1 = {
        id: item.id,
        p: item.position,
        st: item.seriesTitle,
        a: item.addedAt,
        u: item.updatedAt,
    };
    if (item.completedInList) {
        out.c = true;
    }
    if (item.mangaId !== null) {
        out.m = item.mangaId;
    }
    if (item.chapterId !== null) {
        out.ch = item.chapterId;
    }
    if (item.sourceOrder !== null) {
        out.so = item.sourceOrder;
    }
    if (item.issueNumber !== null) {
        out.in = item.issueNumber;
    }
    if (item.chapterName !== null) {
        out.cn = item.chapterName;
    }
    if (item.scanlator !== null) {
        out.sc = item.scanlator;
    }
    if (item.thumbnailUrl !== null) {
        out.th = item.thumbnailUrl;
    }
    if (item.notes !== null) {
        out.n = item.notes;
    }
    return out;
};

const hydrateItem = (listId: string, raw: unknown): ReadingListItemRecord | null => {
    if (!isRecord(raw)) {
        return null;
    }
    if (
        typeof raw.id !== 'string' ||
        !raw.id.trim() ||
        typeof raw.p !== 'number' ||
        !Number.isFinite(raw.p) ||
        typeof raw.st !== 'string' ||
        !raw.st.trim()
    ) {
        return null;
    }

    const addedAt = typeof raw.a === 'number' && Number.isFinite(raw.a) ? raw.a : 0;
    const updatedAt = typeof raw.u === 'number' && Number.isFinite(raw.u) ? raw.u : addedAt;

    return {
        id: raw.id,
        listId,
        position: raw.p,
        completedInList: raw.c === true,
        mangaId: typeof raw.m === 'number' && Number.isSafeInteger(raw.m) ? raw.m : null,
        chapterId: typeof raw.ch === 'number' && Number.isSafeInteger(raw.ch) ? raw.ch : null,
        sourceOrder: typeof raw.so === 'number' && Number.isSafeInteger(raw.so) ? raw.so : null,
        seriesTitle: raw.st,
        issueNumber: typeof raw.in === 'string' ? raw.in : null,
        chapterName: typeof raw.cn === 'string' ? raw.cn : null,
        scanlator: typeof raw.sc === 'string' ? raw.sc : null,
        thumbnailUrl: typeof raw.th === 'string' ? raw.th : null,
        notes: typeof raw.n === 'string' ? raw.n : null,
        addedAt,
        updatedAt,
    };
};

const parseListsIndex = (raw: string | null): ReadingListRecord[] => {
    if (!raw) {
        return [];
    }

    try {
        const parsed: unknown = JSON.parse(raw);
        if (!isRecord(parsed) || parsed.v !== 1 || !Array.isArray(parsed.lists)) {
            return [];
        }

        const lists: ReadingListRecord[] = [];
        parsed.lists.forEach((entry) => {
            if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id.trim()) {
                return;
            }
            if (typeof entry.name !== 'string' || !entry.name.trim()) {
                return;
            }
            const createdAt =
                typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt) ? entry.createdAt : 0;
            const updatedAt =
                typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt) ? entry.updatedAt : createdAt;

            lists.push({
                id: entry.id,
                name: entry.name,
                description: typeof entry.description === 'string' ? entry.description : null,
                cursorItemId: typeof entry.cursorItemId === 'string' ? entry.cursorItemId : null,
                createdAt,
                updatedAt,
            });
        });

        return lists;
    } catch {
        return [];
    }
};

const parseListItems = (listId: string, raw: string | null): ReadingListItemRecord[] => {
    if (!raw) {
        return [];
    }

    try {
        const parsed: unknown = JSON.parse(raw);
        if (!isRecord(parsed) || parsed.v !== 1 || !Array.isArray(parsed.items)) {
            return [];
        }

        const items: ReadingListItemRecord[] = [];
        parsed.items.forEach((entry) => {
            const hydrated = hydrateItem(listId, entry);
            if (hydrated) {
                items.push(hydrated);
            }
        });

        return sortByPosition(items);
    } catch {
        return [];
    }
};

const serializeListsIndex = (lists: readonly ReadingListRecord[]): string | null => {
    if (!lists.length) {
        return null;
    }

    const payload: ReadingListsIndexPayloadV1 = {
        v: 1,
        lists: [...lists],
    };

    return JSON.stringify(payload);
};

const serializeListItems = (items: readonly ReadingListItemRecord[]): string | null => {
    if (!items.length) {
        return null;
    }

    const payload: ReadingListItemsPayloadV1 = {
        v: 1,
        items: sortByPosition(items).map(compactItem),
    };

    return JSON.stringify(payload);
};

export interface GlobalMetaReadingListRepositoryOptions {
    client: ServerMetaClient;
    now?: () => number;
}

export class GlobalMetaReadingListRepository implements IReadingListRepository {
    private readonly client: ServerMetaClient;

    private readonly now: () => number;

    private rawGlobalMeta: ServerMetaRecord = {};

    private listsById = new Map<string, ReadingListRecord>();

    private itemsByListId = new Map<string, ReadingListItemRecord[]>();

    private hasLoadedFromServer = false;

    private loadPromise: Promise<void> | null = null;

    private readonly enqueueMutation = createMutationQueue();

    constructor(options: GlobalMetaReadingListRepositoryOptions) {
        this.client = options.client;
        this.now = options.now ?? (() => Date.now());
    }

    public async refreshFromServer(networkOnly: boolean = true): Promise<void> {
        const globalMeta = await this.client.getGlobalMetaMap({ networkOnly });
        const rawIndex = decodeChunkedMeta(globalMeta, READING_LISTS_INDEX_META_KEY);
        const lists = parseListsIndex(rawIndex);

        const nextListsById = new Map<string, ReadingListRecord>();
        const nextItemsByListId = new Map<string, ReadingListItemRecord[]>();

        lists.forEach((list) => {
            nextListsById.set(list.id, list);
            const rawItems = decodeChunkedMeta(globalMeta, getReadingListItemsMetaKey(list.id));
            nextItemsByListId.set(list.id, parseListItems(list.id, rawItems));
        });

        this.rawGlobalMeta = { ...globalMeta };
        this.listsById = nextListsById;
        this.itemsByListId = nextItemsByListId;
        this.hasLoadedFromServer = true;
    }

    private async ensureLoaded(): Promise<void> {
        if (this.hasLoadedFromServer) {
            return;
        }
        if (!this.loadPromise) {
            this.loadPromise = this.refreshFromServer(true).finally(() => {
                this.loadPromise = null;
            });
        }
        await this.loadPromise;
    }

    private async commitGlobalMetaChanges(options: {
        nextLists?: readonly ReadingListRecord[];
        updatedListItems?: readonly { listId: string; items: readonly ReadingListItemRecord[] }[];
        deletedListIds?: readonly string[];
    }): Promise<void> {
        const sets: { baseKey: string; value: string }[] = [];
        const deletes: string[] = [];

        if (options.nextLists !== undefined) {
            const serializedIndex = serializeListsIndex(options.nextLists);
            if (serializedIndex === null) {
                deletes.push(READING_LISTS_INDEX_META_KEY);
            } else {
                sets.push({ baseKey: READING_LISTS_INDEX_META_KEY, value: serializedIndex });
            }
        }

        (options.updatedListItems ?? []).forEach(({ listId, items }) => {
            const key = getReadingListItemsMetaKey(listId);
            const serializedItems = serializeListItems(items);
            if (serializedItems === null) {
                deletes.push(key);
            } else {
                sets.push({ baseKey: key, value: serializedItems });
            }
        });

        (options.deletedListIds ?? []).forEach((listId) => {
            deletes.push(getReadingListItemsMetaKey(listId));
        });

        await this.client.batchUpdateGlobalMeta({ sets, deletes }, this.rawGlobalMeta);

        this.rawGlobalMeta = applyMetaBatchToRecord(this.rawGlobalMeta, { sets, deletes });

        if (options.nextLists !== undefined) {
            this.listsById = new Map(options.nextLists.map((list) => [list.id, list]));
        }

        (options.updatedListItems ?? []).forEach(({ listId, items }) => {
            this.itemsByListId.set(listId, sortByPosition(items));
        });

        (options.deletedListIds ?? []).forEach((listId) => {
            this.itemsByListId.delete(listId);
        });
    }

    public async getAllLists(): Promise<ReadingListRecord[]> {
        await this.refreshFromServer(true);
        return [...this.listsById.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
    }

    public async getList(listId: string): Promise<ReadingListRecord | null> {
        await this.ensureLoaded();
        return this.listsById.get(listId) ?? null;
    }

    public async createList(input: {
        id?: string;
        name: string;
        description?: string | null;
    }): Promise<ReadingListRecord> {
        return this.enqueueMutation(async () => {
            const trimmedName = input.name.trim();
            if (!trimmedName) {
                throw new Error('Reading list name cannot be empty');
            }

            await this.ensureLoaded();

            const timestamp = this.now();
            const record: ReadingListRecord = {
                id: input.id ?? createReadingListId(),
                name: trimmedName,
                description: input.description ?? null,
                cursorItemId: null,
                createdAt: timestamp,
                updatedAt: timestamp,
            };

            const nextLists = [...this.listsById.values()].filter((list) => list.id !== record.id);
            nextLists.push(record);

            await this.commitGlobalMetaChanges({
                nextLists,
                updatedListItems: [{ listId: record.id, items: this.itemsByListId.get(record.id) ?? [] }],
            });

            return record;
        });
    }

    public async updateList(
        listId: string,
        patch: Partial<Pick<ReadingListRecord, 'name' | 'description' | 'cursorItemId'>>,
    ): Promise<ReadingListRecord> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();

            const existing = this.listsById.get(listId);
            if (!existing) {
                throw new Error(`Reading list "${listId}" not found`);
            }

            let nextName = existing.name;
            if (patch.name !== undefined) {
                const trimmed = patch.name.trim();
                if (!trimmed) {
                    throw new Error('Reading list name cannot be empty');
                }
                nextName = trimmed;
            }

            let nextCursorItemId = existing.cursorItemId;
            if (patch.cursorItemId !== undefined) {
                if (patch.cursorItemId !== null) {
                    const listItems = this.itemsByListId.get(listId) ?? [];
                    const cursorItem = listItems.find((item) => item.id === patch.cursorItemId);
                    if (!cursorItem) {
                        throw new Error(`Cursor item "${patch.cursorItemId}" does not belong to list "${listId}"`);
                    }
                }
                nextCursorItemId = patch.cursorItemId;
            }

            const updated: ReadingListRecord = {
                ...existing,
                name: nextName,
                description: patch.description !== undefined ? patch.description : existing.description,
                cursorItemId: nextCursorItemId,
                updatedAt: this.now(),
            };

            const nextLists = [...this.listsById.values()].map((list) => (list.id === listId ? updated : list));
            await this.commitGlobalMetaChanges({ nextLists });

            return updated;
        });
    }

    public async deleteList(listId: string): Promise<void> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            if (!this.listsById.has(listId)) {
                return;
            }

            const nextLists = [...this.listsById.values()].filter((list) => list.id !== listId);
            await this.commitGlobalMetaChanges({
                nextLists,
                deletedListIds: [listId],
            });
        });
    }

    public async getItems(listId: string): Promise<ReadingListItemRecord[]> {
        await this.ensureLoaded();
        return [...(this.itemsByListId.get(listId) ?? [])];
    }

    public async getItem(itemId: string): Promise<ReadingListItemRecord | null> {
        await this.ensureLoaded();
        for (const items of this.itemsByListId.values()) {
            const match = items.find((item) => item.id === itemId);
            if (match) {
                return match;
            }
        }
        return null;
    }

    public async addItems(
        listId: string,
        inputs: readonly NewReadingListItemInput[],
        options: { insertAfterItemId?: string | null } = {},
    ): Promise<ReadingListItemRecord[]> {
        return this.enqueueMutation(async () => {
            if (!inputs.length) {
                return [];
            }

            await this.ensureLoaded();
            const list = this.listsById.get(listId);
            if (!list) {
                throw new Error(`Reading list "${listId}" not found`);
            }

            const existingItems = sortByPosition(this.itemsByListId.get(listId) ?? []);

            let insertionIndex = existingItems.length;
            if (options.insertAfterItemId !== undefined) {
                if (options.insertAfterItemId === null) {
                    insertionIndex = 0;
                } else {
                    const afterIndex = existingItems.findIndex((item) => item.id === options.insertAfterItemId);
                    if (afterIndex === -1) {
                        throw new Error(`Anchor item "${options.insertAfterItemId}" not found in list "${listId}"`);
                    }
                    insertionIndex = afterIndex + 1;
                }
            }

            const prevItem = insertionIndex > 0 ? existingItems[insertionIndex - 1] : null;
            const nextItem = insertionIndex < existingItems.length ? existingItems[insertionIndex] : null;
            const batchPositions = computeInsertedPositionsBatch(
                prevItem?.position ?? null,
                nextItem?.position ?? null,
                inputs.length,
            );

            const timestamp = this.now();
            const createdDrafts: ReadingListItemRecord[] = inputs.map((input, index) => {
                const trimmedTitle = input.seriesTitle.trim();
                if (!trimmedTitle) {
                    throw new Error('Reading list item seriesTitle cannot be empty');
                }

                return {
                    id: input.id ?? createReadingListId(),
                    listId,
                    position: batchPositions ? batchPositions[index] : 0,
                    completedInList: input.completedInList ?? false,
                    mangaId: input.mangaId ?? null,
                    chapterId: input.chapterId ?? null,
                    sourceOrder: input.sourceOrder ?? null,
                    seriesTitle: trimmedTitle,
                    issueNumber: input.issueNumber ?? null,
                    chapterName: input.chapterName ?? null,
                    scanlator: input.scanlator ?? null,
                    thumbnailUrl: input.thumbnailUrl ?? null,
                    notes: input.notes ?? null,
                    addedAt: timestamp + index,
                    updatedAt: timestamp,
                };
            });

            let createdItems: ReadingListItemRecord[];
            let nextAllItems: ReadingListItemRecord[];

            if (batchPositions !== null) {
                createdItems = createdDrafts;
                nextAllItems = sortByPosition([...existingItems, ...createdDrafts]);
            } else {
                const combined = [
                    ...existingItems.slice(0, insertionIndex),
                    ...createdDrafts,
                    ...existingItems.slice(insertionIndex),
                ];
                const rebalanced = rebalancePositions(combined);
                const createdIds = new Set(createdDrafts.map((item) => item.id));
                createdItems = rebalanced.filter((item) => createdIds.has(item.id));
                nextAllItems = rebalanced;
            }

            const updatedList: ReadingListRecord = {
                ...list,
                cursorItemId: list.cursorItemId ?? createdItems[0]?.id ?? null,
                updatedAt: timestamp,
            };
            const nextLists = [...this.listsById.values()].map((entry) => (entry.id === listId ? updatedList : entry));

            await this.commitGlobalMetaChanges({
                nextLists,
                updatedListItems: [{ listId, items: nextAllItems }],
            });

            return createdItems;
        });
    }

    public async moveItem(listId: string, itemId: string, targetIndex: number): Promise<ReadingListItemRecord[]> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const list = this.listsById.get(listId);
            if (!list) {
                throw new Error(`Reading list "${listId}" not found`);
            }

            const sortedItems = sortByPosition(this.itemsByListId.get(listId) ?? []);
            const { position, rebalanced } = computeMovePosition(sortedItems, itemId, targetIndex);
            const timestamp = this.now();

            let nextItems: ReadingListItemRecord[];
            if (rebalanced !== null) {
                nextItems = rebalanced.map((item) => ({
                    ...item,
                    updatedAt: item.id === itemId ? timestamp : item.updatedAt,
                }));
            } else {
                const targetItem = sortedItems.find((item) => item.id === itemId)!;
                const updatedTarget: ReadingListItemRecord = {
                    ...targetItem,
                    position,
                    updatedAt: timestamp,
                };
                nextItems = sortByPosition(sortedItems.map((item) => (item.id === itemId ? updatedTarget : item)));
            }

            const nextLists = [...this.listsById.values()].map((entry) =>
                entry.id === listId ? { ...entry, updatedAt: timestamp } : entry,
            );

            await this.commitGlobalMetaChanges({
                nextLists,
                updatedListItems: [{ listId, items: nextItems }],
            });

            return nextItems;
        });
    }

    public async moveItemsBlock(
        listId: string,
        itemIds: readonly string[],
        targetIndexInRemaining: number,
    ): Promise<ReadingListItemRecord[]> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const list = this.listsById.get(listId);
            if (!list) {
                throw new Error(`Reading list "${listId}" not found`);
            }

            const sortedItems = sortByPosition(this.itemsByListId.get(listId) ?? []);
            const movingIdSet = new Set(itemIds);
            const movingItems = sortedItems.filter((item) => movingIdSet.has(item.id));
            if (!movingItems.length) {
                return sortedItems;
            }

            const remainingItems = sortedItems.filter((item) => !movingIdSet.has(item.id));
            const clampedTarget = Math.max(0, Math.min(targetIndexInRemaining, remainingItems.length));
            const combined = [
                ...remainingItems.slice(0, clampedTarget),
                ...movingItems,
                ...remainingItems.slice(clampedTarget),
            ];

            const timestamp = this.now();
            const nextItems = rebalancePositions(combined).map((item) =>
                movingIdSet.has(item.id) ? { ...item, updatedAt: timestamp } : item,
            );

            const nextLists = [...this.listsById.values()].map((entry) =>
                entry.id === listId ? { ...entry, updatedAt: timestamp } : entry,
            );

            await this.commitGlobalMetaChanges({
                nextLists,
                updatedListItems: [{ listId, items: nextItems }],
            });

            return nextItems;
        });
    }

    public async updateItem(itemId: string, patch: ReadingListItemPatch): Promise<ReadingListItemRecord> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();

            let existing: ReadingListItemRecord | undefined;
            for (const items of this.itemsByListId.values()) {
                const found = items.find((item) => item.id === itemId);
                if (found) {
                    existing = found;
                    break;
                }
            }

            if (!existing) {
                throw new Error(`Reading list item "${itemId}" not found`);
            }

            let nextSeriesTitle = existing.seriesTitle;
            if (patch.seriesTitle !== undefined) {
                const trimmed = patch.seriesTitle.trim();
                if (!trimmed) {
                    throw new Error('Reading list item seriesTitle cannot be empty');
                }
                nextSeriesTitle = trimmed;
            }

            const timestamp = this.now();
            const updated: ReadingListItemRecord = {
                ...existing,
                completedInList: patch.completedInList !== undefined ? patch.completedInList : existing.completedInList,
                mangaId: patch.mangaId !== undefined ? patch.mangaId : existing.mangaId,
                chapterId: patch.chapterId !== undefined ? patch.chapterId : existing.chapterId,
                sourceOrder: patch.sourceOrder !== undefined ? patch.sourceOrder : existing.sourceOrder,
                seriesTitle: nextSeriesTitle,
                issueNumber: patch.issueNumber !== undefined ? patch.issueNumber : existing.issueNumber,
                chapterName: patch.chapterName !== undefined ? patch.chapterName : existing.chapterName,
                scanlator: patch.scanlator !== undefined ? patch.scanlator : existing.scanlator,
                thumbnailUrl: patch.thumbnailUrl !== undefined ? patch.thumbnailUrl : existing.thumbnailUrl,
                notes: patch.notes !== undefined ? patch.notes : existing.notes,
                updatedAt: timestamp,
            };

            const listItems = this.itemsByListId.get(existing.listId) ?? [];
            const nextItems = listItems.map((item) => (item.id === itemId ? updated : item));
            const nextLists = [...this.listsById.values()].map((list) =>
                list.id === existing.listId ? { ...list, updatedAt: timestamp } : list,
            );

            await this.commitGlobalMetaChanges({
                nextLists,
                updatedListItems: [{ listId: existing.listId, items: nextItems }],
            });

            return updated;
        });
    }

    public async updateItems(
        listId: string,
        updates: readonly { itemId: string; patch: ReadingListItemPatch }[],
    ): Promise<ReadingListItemRecord[]> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const list = this.listsById.get(listId);
            if (!list) {
                throw new Error(`Reading list "${listId}" not found`);
            }

            if (!updates.length) {
                return [...(this.itemsByListId.get(listId) ?? [])];
            }

            const patchById = new Map<string, ReadingListItemPatch>();
            updates.forEach(({ itemId, patch }) => {
                patchById.set(itemId, patch);
            });

            const timestamp = this.now();
            const existingItems = this.itemsByListId.get(listId) ?? [];
            let changed = false;

            const nextItems = existingItems.map((existing) => {
                const patch = patchById.get(existing.id);
                if (!patch) {
                    return existing;
                }

                let nextSeriesTitle = existing.seriesTitle;
                if (patch.seriesTitle !== undefined) {
                    const trimmed = patch.seriesTitle.trim();
                    if (!trimmed) {
                        throw new Error('Reading list item seriesTitle cannot be empty');
                    }
                    nextSeriesTitle = trimmed;
                }

                changed = true;
                return {
                    ...existing,
                    completedInList:
                        patch.completedInList !== undefined ? patch.completedInList : existing.completedInList,
                    mangaId: patch.mangaId !== undefined ? patch.mangaId : existing.mangaId,
                    chapterId: patch.chapterId !== undefined ? patch.chapterId : existing.chapterId,
                    sourceOrder: patch.sourceOrder !== undefined ? patch.sourceOrder : existing.sourceOrder,
                    seriesTitle: nextSeriesTitle,
                    issueNumber: patch.issueNumber !== undefined ? patch.issueNumber : existing.issueNumber,
                    chapterName: patch.chapterName !== undefined ? patch.chapterName : existing.chapterName,
                    scanlator: patch.scanlator !== undefined ? patch.scanlator : existing.scanlator,
                    thumbnailUrl: patch.thumbnailUrl !== undefined ? patch.thumbnailUrl : existing.thumbnailUrl,
                    notes: patch.notes !== undefined ? patch.notes : existing.notes,
                    updatedAt: timestamp,
                };
            });

            if (!changed) {
                return [...existingItems];
            }

            const nextLists = [...this.listsById.values()].map((entry) =>
                entry.id === listId ? { ...entry, updatedAt: timestamp } : entry,
            );

            await this.commitGlobalMetaChanges({
                nextLists,
                updatedListItems: [{ listId, items: nextItems }],
            });

            return nextItems;
        });
    }

    public async removeItem(listId: string, itemId: string): Promise<void> {
        await this.removeItems(listId, [itemId]);
    }

    public async removeItems(listId: string, itemIds: readonly string[]): Promise<void> {
        return this.enqueueMutation(async () => {
            if (!itemIds.length) {
                return;
            }

            await this.ensureLoaded();
            const list = this.listsById.get(listId);
            if (!list) {
                throw new Error(`Reading list "${listId}" not found`);
            }

            const removeIdSet = new Set(itemIds);
            const sortedItems = sortByPosition(this.itemsByListId.get(listId) ?? []);
            const remaining = sortedItems.filter((item) => !removeIdSet.has(item.id));
            if (remaining.length === sortedItems.length) {
                return;
            }

            let nextCursorItemId = list.cursorItemId;
            if (nextCursorItemId && removeIdSet.has(nextCursorItemId)) {
                const oldCursorIndex = sortedItems.findIndex((item) => item.id === nextCursorItemId);
                const nextAfterCursor =
                    oldCursorIndex >= 0
                        ? sortedItems.slice(oldCursorIndex + 1).find((item) => !removeIdSet.has(item.id))
                        : undefined;
                const fallbackPrev =
                    oldCursorIndex > 0
                        ? [...sortedItems.slice(0, oldCursorIndex)].reverse().find((item) => !removeIdSet.has(item.id))
                        : undefined;
                nextCursorItemId = nextAfterCursor?.id ?? fallbackPrev?.id ?? remaining[0]?.id ?? null;
            }

            const updatedList: ReadingListRecord = {
                ...list,
                cursorItemId: nextCursorItemId,
                updatedAt: this.now(),
            };
            const nextLists = [...this.listsById.values()].map((entry) => (entry.id === listId ? updatedList : entry));

            await this.commitGlobalMetaChanges({
                nextLists,
                updatedListItems: [{ listId, items: remaining }],
            });
        });
    }

    public async setCursor(listId: string, cursorItemId: string | null): Promise<ReadingListRecord> {
        return this.updateList(listId, { cursorItemId });
    }

    public async markItemCompletedAndAdvance(
        listId: string,
        itemId: string,
    ): Promise<{
        list: ReadingListRecord;
        item: ReadingListItemRecord;
        nextItem: ReadingListItemRecord | null;
    }> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const list = this.listsById.get(listId);
            if (!list) {
                throw new Error(`Reading list "${listId}" not found`);
            }

            const sortedItems = sortByPosition(this.itemsByListId.get(listId) ?? []);
            const currentIndex = sortedItems.findIndex((item) => item.id === itemId);
            if (currentIndex === -1) {
                throw new Error(`Reading list item "${itemId}" not found in list "${listId}"`);
            }

            const timestamp = this.now();
            const updatedItem: ReadingListItemRecord = {
                ...sortedItems[currentIndex],
                completedInList: true,
                updatedAt: timestamp,
            };
            const nextItem = sortedItems[currentIndex + 1] ?? null;
            const nextItems = sortedItems.map((item) => (item.id === itemId ? updatedItem : item));

            const updatedList: ReadingListRecord = {
                ...list,
                cursorItemId: nextItem?.id ?? null,
                updatedAt: timestamp,
            };
            const nextLists = [...this.listsById.values()].map((entry) => (entry.id === listId ? updatedList : entry));

            await this.commitGlobalMetaChanges({
                nextLists,
                updatedListItems: [{ listId, items: nextItems }],
            });

            return {
                list: updatedList,
                item: updatedItem,
                nextItem,
            };
        });
    }

    public async exportSidecar(listIds?: readonly string[]): Promise<ReadingListSidecarV1> {
        const allLists = await this.getAllLists();
        const listIdFilter = listIds ? new Set(listIds) : null;
        const selectedLists = allLists
            .filter((list) => !listIdFilter || listIdFilter.has(list.id))
            .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

        const entries = selectedLists.map((list) => ({
            list,
            items: this.itemsByListId.get(list.id) ?? [],
        }));

        return serializeReadingListSidecar(entries, this.now());
    }

    public async importSidecar(
        rawSidecar: unknown,
        options: { mode?: ReadingListImportMode } = {},
    ): Promise<{ importedListIds: string[]; importedItemCount: number }> {
        return this.enqueueMutation(async () => {
            const validation = validateReadingListSidecar(rawSidecar);
            if (!validation.ok) {
                throw new ReadingListSidecarValidationError(validation.errors);
            }

            await this.refreshFromServer(true);

            const mode: ReadingListImportMode = options.mode ?? 'merge';
            const { lists: incomingLists } = validation.data;

            const nextListsById = mode === 'replace' ? new Map<string, ReadingListRecord>() : new Map(this.listsById);
            const deletedListIds: string[] = [];

            if (mode === 'replace') {
                const incomingIdSet = new Set(incomingLists.map((list) => list.id));
                this.listsById.forEach((_list, existingId) => {
                    if (!incomingIdSet.has(existingId)) {
                        deletedListIds.push(existingId);
                    }
                });
            }

            const updatedListItems: { listId: string; items: ReadingListItemRecord[] }[] = [];
            const importedListIds: string[] = [];
            let importedItemCount = 0;

            incomingLists.forEach((sidecarList) => {
                const listRecord: ReadingListRecord = {
                    id: sidecarList.id,
                    name: sidecarList.name,
                    description: sidecarList.description,
                    cursorItemId: sidecarList.cursorItemId,
                    createdAt: sidecarList.createdAt,
                    updatedAt: sidecarList.updatedAt,
                };
                nextListsById.set(listRecord.id, listRecord);
                importedListIds.push(listRecord.id);

                const hydratedItems: ReadingListItemRecord[] = sidecarList.items.map((sidecarItem) => ({
                    ...sidecarItem,
                    listId: sidecarList.id,
                }));
                importedItemCount += hydratedItems.length;
                updatedListItems.push({ listId: listRecord.id, items: hydratedItems });
            });

            await this.commitGlobalMetaChanges({
                nextLists: [...nextListsById.values()],
                updatedListItems,
                deletedListIds,
            });

            return {
                importedListIds,
                importedItemCount,
            };
        });
    }

    public async clearAll(): Promise<void> {
        return this.enqueueMutation(async () => {
            await this.refreshFromServer(true);
            const allListIds = [...this.listsById.keys()];
            if (!allListIds.length && decodeChunkedMeta(this.rawGlobalMeta, READING_LISTS_INDEX_META_KEY) === null) {
                return;
            }

            await this.commitGlobalMetaChanges({
                nextLists: [],
                deletedListIds: allListIds,
            });
        });
    }
}
