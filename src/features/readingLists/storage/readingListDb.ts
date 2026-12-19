/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { SubpathUtil } from '@/lib/utils/SubpathUtil.ts';
import type {
    NewReadingListItemInput,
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

export const READING_LIST_DB_BASE_NAME = 'suwayomi_reading_lists';
export const READING_LIST_DB_VERSION = 1;
export const READING_LISTS_STORE = 'lists';
export const READING_LIST_ITEMS_STORE = 'items';
export const ITEMS_BY_LIST_ID_INDEX = 'by_listId';
export const ITEMS_BY_LIST_ID_POSITION_INDEX = 'by_listId_position';

export const getReadingListDbName = (subpath?: string): string => {
    const resolvedSubpath =
        subpath !== undefined
            ? subpath
            : (() => {
                  if (typeof document === 'undefined') {
                      return '';
                  }

                  return SubpathUtil.getSubpath();
              })();

    const sanitized = resolvedSubpath
        .trim()
        .replaceAll(/^\/+|\/+$/g, '')
        .replaceAll(/[^a-zA-Z0-9_-]+/g, '_');

    if (!sanitized) {
        return READING_LIST_DB_BASE_NAME;
    }

    return `${READING_LIST_DB_BASE_NAME}_${sanitized}`;
};

const requestToPromise = <T>(request: IDBRequest<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
        request.addEventListener('success', () => resolve(request.result), { once: true });
        request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed')), {
            once: true,
        });
    });

const transactionToPromise = (transaction: IDBTransaction): Promise<void> =>
    new Promise<void>((resolve, reject) => {
        transaction.addEventListener('complete', () => resolve(), { once: true });
        transaction.addEventListener(
            'abort',
            () => reject(transaction.error ?? new Error('IndexedDB transaction aborted')),
            { once: true },
        );
        transaction.addEventListener(
            'error',
            () => reject(transaction.error ?? new Error('IndexedDB transaction failed')),
            { once: true },
        );
    });

export interface ReadingListRepositoryOptions {
    dbName?: string;
    indexedDB?: IDBFactory;
    now?: () => number;
}

export type ReadingListImportMode = 'merge' | 'replace';

export class ReadingListRepository {
    private readonly dbName: string;

    private readonly idbFactory: IDBFactory | undefined;

    private readonly now: () => number;

    private dbPromise: Promise<IDBDatabase> | null = null;

    constructor(options: ReadingListRepositoryOptions = {}) {
        this.dbName = options.dbName ?? getReadingListDbName();
        this.idbFactory = options.indexedDB ?? globalThis.indexedDB;
        this.now = options.now ?? (() => Date.now());
    }

    public open(): Promise<IDBDatabase> {
        if (this.dbPromise) {
            return this.dbPromise;
        }

        const factory = this.idbFactory;
        if (!factory) {
            return Promise.reject(new Error('IndexedDB is not available in this environment'));
        }

        this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
            const request = factory.open(this.dbName, READING_LIST_DB_VERSION);

            request.onupgradeneeded = () => {
                const db = request.result;

                if (!db.objectStoreNames.contains(READING_LISTS_STORE)) {
                    db.createObjectStore(READING_LISTS_STORE, { keyPath: 'id' });
                }

                if (!db.objectStoreNames.contains(READING_LIST_ITEMS_STORE)) {
                    const itemsStore = db.createObjectStore(READING_LIST_ITEMS_STORE, { keyPath: 'id' });
                    itemsStore.createIndex(ITEMS_BY_LIST_ID_INDEX, 'listId', { unique: false });
                    itemsStore.createIndex(ITEMS_BY_LIST_ID_POSITION_INDEX, ['listId', 'position'], {
                        unique: false,
                    });
                }
            };

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => {
                this.dbPromise = null;
                reject(request.error ?? new Error('Failed to open Reading Lists IndexedDB'));
            };
        });

        return this.dbPromise;
    }

    public async close(): Promise<void> {
        if (!this.dbPromise) {
            return;
        }

        const db = await this.dbPromise;
        db.close();
        this.dbPromise = null;
    }

    public async getAllLists(): Promise<ReadingListRecord[]> {
        const db = await this.open();
        const tx = db.transaction(READING_LISTS_STORE, 'readonly');
        const store = tx.objectStore(READING_LISTS_STORE);
        const lists = (await requestToPromise(store.getAll())) as ReadingListRecord[];
        await transactionToPromise(tx);

        return [...lists].sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
    }

    public async getList(listId: string): Promise<ReadingListRecord | null> {
        const db = await this.open();
        const tx = db.transaction(READING_LISTS_STORE, 'readonly');
        const store = tx.objectStore(READING_LISTS_STORE);
        const list = (await requestToPromise(store.get(listId))) as ReadingListRecord | undefined;
        await transactionToPromise(tx);

        return list ?? null;
    }

    public async createList(input: {
        id?: string;
        name: string;
        description?: string | null;
    }): Promise<ReadingListRecord> {
        const trimmedName = input.name.trim();
        if (!trimmedName) {
            throw new Error('Reading list name cannot be empty');
        }

        const timestamp = this.now();
        const record: ReadingListRecord = {
            id: input.id ?? createReadingListId(),
            name: trimmedName,
            description: input.description ?? null,
            cursorItemId: null,
            createdAt: timestamp,
            updatedAt: timestamp,
        };

        const db = await this.open();
        const tx = db.transaction(READING_LISTS_STORE, 'readwrite');
        tx.objectStore(READING_LISTS_STORE).put(record);
        await transactionToPromise(tx);

        return record;
    }

    public async updateList(
        listId: string,
        patch: Partial<Pick<ReadingListRecord, 'name' | 'description' | 'cursorItemId'>>,
    ): Promise<ReadingListRecord> {
        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readwrite');
        const listsStore = tx.objectStore(READING_LISTS_STORE);
        const itemsStore = tx.objectStore(READING_LIST_ITEMS_STORE);

        const existing = (await requestToPromise(listsStore.get(listId))) as ReadingListRecord | undefined;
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
                const cursorItem = (await requestToPromise(itemsStore.get(patch.cursorItemId))) as
                    | ReadingListItemRecord
                    | undefined;
                if (!cursorItem || cursorItem.listId !== listId) {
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

        listsStore.put(updated);
        await transactionToPromise(tx);

        return updated;
    }

    public async deleteList(listId: string): Promise<void> {
        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readwrite');
        const listsStore = tx.objectStore(READING_LISTS_STORE);
        const itemsStore = tx.objectStore(READING_LIST_ITEMS_STORE);

        const listItems = (await requestToPromise(
            itemsStore.index(ITEMS_BY_LIST_ID_INDEX).getAll(listId),
        )) as ReadingListItemRecord[];

        listItems.forEach((item) => {
            itemsStore.delete(item.id);
        });
        listsStore.delete(listId);

        await transactionToPromise(tx);
    }

    public async getItems(listId: string): Promise<ReadingListItemRecord[]> {
        const db = await this.open();
        const tx = db.transaction(READING_LIST_ITEMS_STORE, 'readonly');
        const store = tx.objectStore(READING_LIST_ITEMS_STORE);
        const items = (await requestToPromise(
            store.index(ITEMS_BY_LIST_ID_INDEX).getAll(listId),
        )) as ReadingListItemRecord[];
        await transactionToPromise(tx);

        return sortByPosition(items);
    }

    public async getItem(itemId: string): Promise<ReadingListItemRecord | null> {
        const db = await this.open();
        const tx = db.transaction(READING_LIST_ITEMS_STORE, 'readonly');
        const item = (await requestToPromise(tx.objectStore(READING_LIST_ITEMS_STORE).get(itemId))) as
            | ReadingListItemRecord
            | undefined;
        await transactionToPromise(tx);

        return item ?? null;
    }

    public async addItems(
        listId: string,
        inputs: readonly NewReadingListItemInput[],
        options: { insertAfterItemId?: string | null } = {},
    ): Promise<ReadingListItemRecord[]> {
        if (!inputs.length) {
            return [];
        }

        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readwrite');
        const listsStore = tx.objectStore(READING_LISTS_STORE);
        const itemsStore = tx.objectStore(READING_LIST_ITEMS_STORE);

        const list = (await requestToPromise(listsStore.get(listId))) as ReadingListRecord | undefined;
        if (!list) {
            throw new Error(`Reading list "${listId}" not found`);
        }

        const existingItems = sortByPosition(
            (await requestToPromise(
                itemsStore.index(ITEMS_BY_LIST_ID_INDEX).getAll(listId),
            )) as ReadingListItemRecord[],
        );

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

        let createdItems = createdDrafts;

        if (batchPositions !== null) {
            createdItems.forEach((item) => {
                itemsStore.put(item);
            });
        } else {
            const combined = [
                ...existingItems.slice(0, insertionIndex),
                ...createdDrafts,
                ...existingItems.slice(insertionIndex),
            ];
            const rebalanced = rebalancePositions(combined);
            const createdIds = new Set(createdDrafts.map((item) => item.id));

            rebalanced.forEach((item) => {
                itemsStore.put(item);
            });

            createdItems = rebalanced.filter((item) => createdIds.has(item.id));
        }

        const updatedList: ReadingListRecord = {
            ...list,
            cursorItemId: list.cursorItemId ?? createdItems[0]?.id ?? null,
            updatedAt: timestamp,
        };
        listsStore.put(updatedList);

        await transactionToPromise(tx);

        return createdItems;
    }

    public async moveItem(listId: string, itemId: string, targetIndex: number): Promise<ReadingListItemRecord[]> {
        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readwrite');
        const listsStore = tx.objectStore(READING_LISTS_STORE);
        const itemsStore = tx.objectStore(READING_LIST_ITEMS_STORE);

        const list = (await requestToPromise(listsStore.get(listId))) as ReadingListRecord | undefined;
        if (!list) {
            throw new Error(`Reading list "${listId}" not found`);
        }

        const sortedItems = sortByPosition(
            (await requestToPromise(
                itemsStore.index(ITEMS_BY_LIST_ID_INDEX).getAll(listId),
            )) as ReadingListItemRecord[],
        );

        const { position, rebalanced } = computeMovePosition(sortedItems, itemId, targetIndex);
        const timestamp = this.now();

        let nextItems: ReadingListItemRecord[];
        if (rebalanced !== null) {
            nextItems = rebalanced.map((item) => ({
                ...item,
                updatedAt: item.id === itemId ? timestamp : item.updatedAt,
            }));
            nextItems.forEach((item) => {
                itemsStore.put(item);
            });
        } else {
            const targetItem = sortedItems.find((item) => item.id === itemId)!;
            const updatedTarget: ReadingListItemRecord = {
                ...targetItem,
                position,
                updatedAt: timestamp,
            };
            itemsStore.put(updatedTarget);
            nextItems = sortByPosition(sortedItems.map((item) => (item.id === itemId ? updatedTarget : item)));
        }

        listsStore.put({
            ...list,
            updatedAt: timestamp,
        });

        await transactionToPromise(tx);

        return nextItems;
    }

    public async updateItem(
        itemId: string,
        patch: Partial<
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
        >,
    ): Promise<ReadingListItemRecord> {
        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readwrite');
        const listsStore = tx.objectStore(READING_LISTS_STORE);
        const itemsStore = tx.objectStore(READING_LIST_ITEMS_STORE);

        const existing = (await requestToPromise(itemsStore.get(itemId))) as ReadingListItemRecord | undefined;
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

        itemsStore.put(updated);

        const parentList = (await requestToPromise(listsStore.get(existing.listId))) as ReadingListRecord | undefined;
        if (parentList) {
            listsStore.put({
                ...parentList,
                updatedAt: timestamp,
            });
        }

        await transactionToPromise(tx);

        return updated;
    }

    public async removeItem(listId: string, itemId: string): Promise<void> {
        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readwrite');
        const listsStore = tx.objectStore(READING_LISTS_STORE);
        const itemsStore = tx.objectStore(READING_LIST_ITEMS_STORE);

        const list = (await requestToPromise(listsStore.get(listId))) as ReadingListRecord | undefined;
        if (!list) {
            throw new Error(`Reading list "${listId}" not found`);
        }

        const sortedItems = sortByPosition(
            (await requestToPromise(
                itemsStore.index(ITEMS_BY_LIST_ID_INDEX).getAll(listId),
            )) as ReadingListItemRecord[],
        );

        const itemIndex = sortedItems.findIndex((item) => item.id === itemId);
        if (itemIndex === -1) {
            await transactionToPromise(tx);
            return;
        }

        itemsStore.delete(itemId);

        let nextCursorItemId = list.cursorItemId;
        if (list.cursorItemId === itemId) {
            const remaining = sortedItems.filter((item) => item.id !== itemId);
            const fallbackItem = remaining[itemIndex] ?? remaining[itemIndex - 1] ?? null;
            nextCursorItemId = fallbackItem?.id ?? null;
        }

        listsStore.put({
            ...list,
            cursorItemId: nextCursorItemId,
            updatedAt: this.now(),
        });

        await transactionToPromise(tx);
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
        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readwrite');
        const listsStore = tx.objectStore(READING_LISTS_STORE);
        const itemsStore = tx.objectStore(READING_LIST_ITEMS_STORE);

        const list = (await requestToPromise(listsStore.get(listId))) as ReadingListRecord | undefined;
        if (!list) {
            throw new Error(`Reading list "${listId}" not found`);
        }

        const sortedItems = sortByPosition(
            (await requestToPromise(
                itemsStore.index(ITEMS_BY_LIST_ID_INDEX).getAll(listId),
            )) as ReadingListItemRecord[],
        );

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

        const updatedList: ReadingListRecord = {
            ...list,
            cursorItemId: nextItem?.id ?? null,
            updatedAt: timestamp,
        };

        itemsStore.put(updatedItem);
        listsStore.put(updatedList);

        await transactionToPromise(tx);

        return {
            list: updatedList,
            item: updatedItem,
            nextItem,
        };
    }

    public async exportSidecar(listIds?: readonly string[]): Promise<ReadingListSidecarV1> {
        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readonly');
        const listsStore = tx.objectStore(READING_LISTS_STORE);
        const itemsStore = tx.objectStore(READING_LIST_ITEMS_STORE);

        const allLists = (await requestToPromise(listsStore.getAll())) as ReadingListRecord[];
        const listIdFilter = listIds ? new Set(listIds) : null;
        const selectedLists = allLists
            .filter((list) => !listIdFilter || listIdFilter.has(list.id))
            .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

        const itemsByList = await Promise.all(
            selectedLists.map(async (list) => ({
                list,
                items: (await requestToPromise(
                    itemsStore.index(ITEMS_BY_LIST_ID_INDEX).getAll(list.id),
                )) as ReadingListItemRecord[],
            })),
        );

        await transactionToPromise(tx);

        return serializeReadingListSidecar(itemsByList, this.now());
    }

    public async importSidecar(
        rawSidecar: unknown,
        options: { mode?: ReadingListImportMode } = {},
    ): Promise<{ importedListIds: string[]; importedItemCount: number }> {
        const validation = validateReadingListSidecar(rawSidecar);
        if (!validation.ok) {
            throw new ReadingListSidecarValidationError(validation.errors);
        }

        const mode: ReadingListImportMode = options.mode ?? 'merge';
        const { lists } = validation.data;

        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readwrite');
        const listsStore = tx.objectStore(READING_LISTS_STORE);
        const itemsStore = tx.objectStore(READING_LIST_ITEMS_STORE);

        if (mode === 'replace') {
            listsStore.clear();
            itemsStore.clear();
        } else {
            const existingItemsPerList = await Promise.all(
                lists.map(
                    (sidecarList) =>
                        requestToPromise(itemsStore.index(ITEMS_BY_LIST_ID_INDEX).getAll(sidecarList.id)) as Promise<
                            ReadingListItemRecord[]
                        >,
                ),
            );
            existingItemsPerList.flat().forEach((item) => {
                itemsStore.delete(item.id);
            });
        }

        let importedItemCount = 0;
        const importedListIds: string[] = [];

        lists.forEach((sidecarList) => {
            const listRecord: ReadingListRecord = {
                id: sidecarList.id,
                name: sidecarList.name,
                description: sidecarList.description,
                cursorItemId: sidecarList.cursorItemId,
                createdAt: sidecarList.createdAt,
                updatedAt: sidecarList.updatedAt,
            };
            listsStore.put(listRecord);
            importedListIds.push(listRecord.id);

            sidecarList.items.forEach((sidecarItem) => {
                const itemRecord: ReadingListItemRecord = {
                    ...sidecarItem,
                    listId: sidecarList.id,
                };
                itemsStore.put(itemRecord);
                importedItemCount += 1;
            });
        });

        await transactionToPromise(tx);

        return {
            importedListIds,
            importedItemCount,
        };
    }

    public async clearAll(): Promise<void> {
        const db = await this.open();
        const tx = db.transaction([READING_LISTS_STORE, READING_LIST_ITEMS_STORE], 'readwrite');
        tx.objectStore(READING_LISTS_STORE).clear();
        tx.objectStore(READING_LIST_ITEMS_STORE).clear();
        await transactionToPromise(tx);
    }
}
