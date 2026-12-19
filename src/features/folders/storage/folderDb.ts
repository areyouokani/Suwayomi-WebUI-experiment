/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { SubpathUtil } from '@/lib/utils/SubpathUtil.ts';
import type {
    FolderDeleteMode,
    FolderItemRecord,
    FolderMangaSnapshotInput,
    FolderRecord,
    FolderSidecarV1,
} from '@/features/folders/Folders.types.ts';
import {
    FolderSidecarValidationError,
    serializeFolderSidecar,
    validateFolderSidecar,
} from '@/features/folders/sidecar/folderSidecar.ts';
import { createFolderId } from '@/features/folders/utils/folderId.ts';
import {
    getDescendantFolderIds,
    sortFoldersByPosition,
    wouldCreateFolderCycle,
} from '@/features/folders/utils/folderTree.ts';
import {
    POSITION_STEP,
    computeInsertedPosition,
    computeInsertedPositionsBatch,
    rebalancePositions,
} from '@/features/readingLists/utils/positionSpacing.ts';

export const FOLDER_DB_BASE_NAME = 'suwayomi_folders';
export const FOLDER_DB_VERSION = 1;
export const FOLDERS_STORE = 'folders';
export const FOLDER_ITEMS_STORE = 'folder_items';

export const FOLDERS_BY_CATEGORY_ID_INDEX = 'by_categoryId';
export const FOLDER_ITEMS_BY_CATEGORY_ID_INDEX = 'by_categoryId';
export const FOLDER_ITEMS_BY_FOLDER_ID_INDEX = 'by_folderId';
export const FOLDER_ITEMS_BY_MANGA_ID_INDEX = 'by_mangaId';

export const getFolderDbName = (subpath?: string): string => {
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
        return FOLDER_DB_BASE_NAME;
    }

    return `${FOLDER_DB_BASE_NAME}_${sanitized}`;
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

export interface FolderRepositoryOptions {
    dbName?: string;
    indexedDB?: IDBFactory;
    now?: () => number;
}

export type FolderImportMode = 'merge' | 'replace';

export class FolderRepository {
    private readonly dbName: string;

    private readonly idbFactory: IDBFactory | undefined;

    private readonly now: () => number;

    private dbPromise: Promise<IDBDatabase> | null = null;

    constructor(options: FolderRepositoryOptions = {}) {
        this.dbName = options.dbName ?? getFolderDbName();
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
            const request = factory.open(this.dbName, FOLDER_DB_VERSION);

            request.onupgradeneeded = () => {
                const db = request.result;

                if (!db.objectStoreNames.contains(FOLDERS_STORE)) {
                    const foldersStore = db.createObjectStore(FOLDERS_STORE, { keyPath: 'id' });
                    foldersStore.createIndex(FOLDERS_BY_CATEGORY_ID_INDEX, 'categoryId', { unique: false });
                }

                if (!db.objectStoreNames.contains(FOLDER_ITEMS_STORE)) {
                    const itemsStore = db.createObjectStore(FOLDER_ITEMS_STORE, { keyPath: 'id' });
                    itemsStore.createIndex(FOLDER_ITEMS_BY_CATEGORY_ID_INDEX, 'categoryId', { unique: false });
                    itemsStore.createIndex(FOLDER_ITEMS_BY_FOLDER_ID_INDEX, 'folderId', { unique: false });
                    itemsStore.createIndex(FOLDER_ITEMS_BY_MANGA_ID_INDEX, 'mangaId', { unique: false });
                }
            };

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => {
                this.dbPromise = null;
                reject(request.error ?? new Error('Failed to open Folders IndexedDB'));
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

    public async getAllState(): Promise<{ folders: FolderRecord[]; items: FolderItemRecord[] }> {
        const db = await this.open();
        const tx = db.transaction([FOLDERS_STORE, FOLDER_ITEMS_STORE], 'readonly');
        const [folders, items] = await Promise.all([
            requestToPromise(tx.objectStore(FOLDERS_STORE).getAll()) as Promise<FolderRecord[]>,
            requestToPromise(tx.objectStore(FOLDER_ITEMS_STORE).getAll()) as Promise<FolderItemRecord[]>,
        ]);
        await transactionToPromise(tx);

        return {
            folders: sortFoldersByPosition(folders),
            items,
        };
    }

    public async getCategoryState(categoryId: number): Promise<{ folders: FolderRecord[]; items: FolderItemRecord[] }> {
        const db = await this.open();
        const tx = db.transaction([FOLDERS_STORE, FOLDER_ITEMS_STORE], 'readonly');
        const [folders, items] = await Promise.all([
            requestToPromise(
                tx.objectStore(FOLDERS_STORE).index(FOLDERS_BY_CATEGORY_ID_INDEX).getAll(categoryId),
            ) as Promise<FolderRecord[]>,
            requestToPromise(
                tx.objectStore(FOLDER_ITEMS_STORE).index(FOLDER_ITEMS_BY_CATEGORY_ID_INDEX).getAll(categoryId),
            ) as Promise<FolderItemRecord[]>,
        ]);
        await transactionToPromise(tx);

        return {
            folders: sortFoldersByPosition(folders),
            items,
        };
    }

    public async createFolder(input: {
        id?: string;
        categoryId: number;
        categoryNameSnapshot: string;
        parentId?: string | null;
        name: string;
        description?: string | null;
        coverMangaId?: number | null;
        color?: string | null;
    }): Promise<FolderRecord> {
        const trimmedName = input.name.trim();
        if (!trimmedName) {
            throw new Error('Folder name cannot be empty');
        }

        const parentId = input.parentId ?? null;
        const db = await this.open();
        const tx = db.transaction(FOLDERS_STORE, 'readwrite');
        const foldersStore = tx.objectStore(FOLDERS_STORE);

        const categoryFolders = (await requestToPromise(
            foldersStore.index(FOLDERS_BY_CATEGORY_ID_INDEX).getAll(input.categoryId),
        )) as FolderRecord[];

        if (parentId !== null) {
            const parent = categoryFolders.find((folder) => folder.id === parentId);
            if (!parent) {
                throw new Error(`Parent folder "${parentId}" not found in category ${input.categoryId}`);
            }
        }

        const siblings = sortFoldersByPosition(categoryFolders.filter((folder) => folder.parentId === parentId));
        const lastSibling = siblings.length > 0 ? siblings[siblings.length - 1] : null;
        const nextPosition = computeInsertedPosition(lastSibling?.position ?? null, null) ?? POSITION_STEP;

        const timestamp = this.now();
        const record: FolderRecord = {
            id: input.id ?? createFolderId(),
            categoryId: input.categoryId,
            categoryNameSnapshot: input.categoryNameSnapshot.trim(),
            parentId,
            name: trimmedName,
            description: input.description ?? null,
            position: nextPosition,
            coverMangaId: input.coverMangaId ?? null,
            color: input.color ?? null,
            createdAt: timestamp,
            updatedAt: timestamp,
        };

        foldersStore.put(record);
        await transactionToPromise(tx);

        return record;
    }

    public async updateFolder(
        folderId: string,
        patch: Partial<Pick<FolderRecord, 'name' | 'description' | 'coverMangaId' | 'color' | 'categoryNameSnapshot'>>,
    ): Promise<FolderRecord> {
        const db = await this.open();
        const tx = db.transaction(FOLDERS_STORE, 'readwrite');
        const foldersStore = tx.objectStore(FOLDERS_STORE);

        const existing = (await requestToPromise(foldersStore.get(folderId))) as FolderRecord | undefined;
        if (!existing) {
            throw new Error(`Folder "${folderId}" not found`);
        }

        let nextName = existing.name;
        if (patch.name !== undefined) {
            const trimmed = patch.name.trim();
            if (!trimmed) {
                throw new Error('Folder name cannot be empty');
            }
            nextName = trimmed;
        }

        const updated: FolderRecord = {
            ...existing,
            name: nextName,
            description: patch.description !== undefined ? patch.description : existing.description,
            coverMangaId: patch.coverMangaId !== undefined ? patch.coverMangaId : existing.coverMangaId,
            color: patch.color !== undefined ? patch.color : existing.color,
            categoryNameSnapshot:
                patch.categoryNameSnapshot !== undefined
                    ? patch.categoryNameSnapshot.trim()
                    : existing.categoryNameSnapshot,
            updatedAt: this.now(),
        };

        foldersStore.put(updated);
        await transactionToPromise(tx);

        return updated;
    }

    public async moveFolder(
        folderId: string,
        targetParentId: string | null,
        targetIndex?: number,
    ): Promise<FolderRecord[]> {
        const db = await this.open();
        const tx = db.transaction(FOLDERS_STORE, 'readwrite');
        const foldersStore = tx.objectStore(FOLDERS_STORE);

        const existing = (await requestToPromise(foldersStore.get(folderId))) as FolderRecord | undefined;
        if (!existing) {
            throw new Error(`Folder "${folderId}" not found`);
        }

        const categoryFolders = (await requestToPromise(
            foldersStore.index(FOLDERS_BY_CATEGORY_ID_INDEX).getAll(existing.categoryId),
        )) as FolderRecord[];

        if (targetParentId !== null) {
            const targetParent = categoryFolders.find((folder) => folder.id === targetParentId);
            if (!targetParent) {
                throw new Error(
                    `Target parent folder "${targetParentId}" not found in category ${existing.categoryId}`,
                );
            }
            if (wouldCreateFolderCycle(categoryFolders, folderId, targetParentId)) {
                throw new Error('Cannot move a folder into itself or one of its subfolders');
            }
        }

        const siblingsWithoutMoved = sortFoldersByPosition(
            categoryFolders.filter((folder) => folder.parentId === targetParentId && folder.id !== folderId),
        );

        const desiredIndex =
            targetIndex === undefined
                ? siblingsWithoutMoved.length
                : Math.max(0, Math.min(targetIndex, siblingsWithoutMoved.length));

        const prevSibling = desiredIndex > 0 ? siblingsWithoutMoved[desiredIndex - 1] : null;
        const nextSibling = desiredIndex < siblingsWithoutMoved.length ? siblingsWithoutMoved[desiredIndex] : null;

        const insertedPosition = computeInsertedPosition(prevSibling?.position ?? null, nextSibling?.position ?? null);
        const timestamp = this.now();

        let updatedCategoryFolders: FolderRecord[];

        if (insertedPosition !== null) {
            const movedRecord: FolderRecord = {
                ...existing,
                parentId: targetParentId,
                position: insertedPosition,
                updatedAt: timestamp,
            };
            foldersStore.put(movedRecord);
            updatedCategoryFolders = categoryFolders.map((folder) => (folder.id === folderId ? movedRecord : folder));
        } else {
            const movedDraft: FolderRecord = {
                ...existing,
                parentId: targetParentId,
                updatedAt: timestamp,
            };
            const orderedTargetSiblings = [
                ...siblingsWithoutMoved.slice(0, desiredIndex),
                movedDraft,
                ...siblingsWithoutMoved.slice(desiredIndex),
            ];
            const rebalancedSiblings = rebalancePositions(orderedTargetSiblings);
            const rebalancedById = new Map(rebalancedSiblings.map((folder) => [folder.id, folder]));

            rebalancedSiblings.forEach((folder) => {
                foldersStore.put(folder);
            });

            updatedCategoryFolders = categoryFolders.map((folder) => rebalancedById.get(folder.id) ?? folder);
        }

        await transactionToPromise(tx);

        return sortFoldersByPosition(updatedCategoryFolders);
    }

    public async deleteFolder(folderId: string, mode: FolderDeleteMode = 'reparent'): Promise<void> {
        const db = await this.open();
        const tx = db.transaction([FOLDERS_STORE, FOLDER_ITEMS_STORE], 'readwrite');
        const foldersStore = tx.objectStore(FOLDERS_STORE);
        const itemsStore = tx.objectStore(FOLDER_ITEMS_STORE);

        const target = (await requestToPromise(foldersStore.get(folderId))) as FolderRecord | undefined;
        if (!target) {
            await transactionToPromise(tx);
            return;
        }

        const [categoryFolders, categoryItems] = await Promise.all([
            requestToPromise(foldersStore.index(FOLDERS_BY_CATEGORY_ID_INDEX).getAll(target.categoryId)) as Promise<
                FolderRecord[]
            >,
            requestToPromise(itemsStore.index(FOLDER_ITEMS_BY_CATEGORY_ID_INDEX).getAll(target.categoryId)) as Promise<
                FolderItemRecord[]
            >,
        ]);

        const timestamp = this.now();

        if (mode === 'unfile') {
            const idsToRemove = new Set<string>([folderId, ...getDescendantFolderIds(categoryFolders, folderId)]);
            idsToRemove.forEach((id) => {
                foldersStore.delete(id);
            });

            categoryItems.forEach((item) => {
                if (idsToRemove.has(item.folderId)) {
                    itemsStore.delete(item.id);
                }
            });

            await transactionToPromise(tx);
            return;
        }

        // 'reparent': move direct child folders and direct items up to target.parentId (non-destructive)
        const directChildren = sortFoldersByPosition(categoryFolders.filter((folder) => folder.parentId === folderId));
        const parentSiblings = sortFoldersByPosition(
            categoryFolders.filter((folder) => folder.parentId === target.parentId && folder.id !== folderId),
        );

        if (directChildren.length > 0) {
            const lastParentSibling = parentSiblings.length > 0 ? parentSiblings[parentSiblings.length - 1] : null;
            const batchPositions = computeInsertedPositionsBatch(
                lastParentSibling?.position ?? null,
                null,
                directChildren.length,
            );

            if (batchPositions !== null) {
                directChildren.forEach((child, index) => {
                    foldersStore.put({
                        ...child,
                        parentId: target.parentId,
                        position: batchPositions[index],
                        updatedAt: timestamp,
                    });
                });
            } else {
                const combined = [
                    ...parentSiblings,
                    ...directChildren.map((child) => ({
                        ...child,
                        parentId: target.parentId,
                        updatedAt: timestamp,
                    })),
                ];
                rebalancePositions(combined).forEach((folder) => {
                    foldersStore.put(folder);
                });
            }
        }

        const directItems = categoryItems.filter((item) => item.folderId === folderId);
        if (target.parentId === null) {
            // Returning items to Category Root (Unfiled) removes their folder item links while keeping series in Library
            directItems.forEach((item) => {
                itemsStore.delete(item.id);
            });
        } else {
            const parentMangaIds = new Set(
                categoryItems.filter((item) => item.folderId === target.parentId).map((item) => item.mangaId),
            );
            directItems.forEach((item) => {
                if (parentMangaIds.has(item.mangaId)) {
                    itemsStore.delete(item.id);
                } else {
                    parentMangaIds.add(item.mangaId);
                    itemsStore.put({
                        ...item,
                        folderId: target.parentId!,
                        updatedAt: timestamp,
                    });
                }
            });
        }

        foldersStore.delete(folderId);
        await transactionToPromise(tx);
    }

    /**
     * Default strict single-folder move within a category.
     * Passing targetFolderId = null removes folder assignments in that category (returns series to Category Root / Unfiled).
     * Never touches other categories or Suwayomi Library membership.
     */
    public async moveMangasToFolder(
        categoryId: number,
        targetFolderId: string | null,
        mangas: readonly FolderMangaSnapshotInput[],
    ): Promise<FolderItemRecord[]> {
        if (!mangas.length) {
            return [];
        }

        const db = await this.open();
        const tx = db.transaction([FOLDERS_STORE, FOLDER_ITEMS_STORE], 'readwrite');
        const foldersStore = tx.objectStore(FOLDERS_STORE);
        const itemsStore = tx.objectStore(FOLDER_ITEMS_STORE);

        if (targetFolderId !== null) {
            const targetFolder = (await requestToPromise(foldersStore.get(targetFolderId))) as FolderRecord | undefined;
            if (!targetFolder || targetFolder.categoryId !== categoryId) {
                throw new Error(`Target folder "${targetFolderId}" not found in category ${categoryId}`);
            }
        }

        const categoryItems = (await requestToPromise(
            itemsStore.index(FOLDER_ITEMS_BY_CATEGORY_ID_INDEX).getAll(categoryId),
        )) as FolderItemRecord[];

        const uniqueMangasById = new Map<number, FolderMangaSnapshotInput>();
        mangas.forEach((manga) => {
            uniqueMangasById.set(manga.mangaId, manga);
        });
        const movedMangaIds = new Set(uniqueMangasById.keys());

        const existingTargetItems = targetFolderId
            ? categoryItems.filter((item) => item.folderId === targetFolderId)
            : [];
        const existingInTargetByMangaId = new Map(existingTargetItems.map((item) => [item.mangaId, item]));
        let maxTargetPosition = existingTargetItems.reduce((max, item) => Math.max(max, item.position), 0);

        // Remove assignments in other folders of THIS category (strict move)
        categoryItems.forEach((item) => {
            if (!movedMangaIds.has(item.mangaId)) {
                return;
            }
            if (targetFolderId === null || item.folderId !== targetFolderId) {
                itemsStore.delete(item.id);
            }
        });

        const timestamp = this.now();
        const resultingItems: FolderItemRecord[] = [];

        if (targetFolderId !== null) {
            let offset = 0;
            uniqueMangasById.forEach((snapshot) => {
                const existing = existingInTargetByMangaId.get(snapshot.mangaId);
                if (existing) {
                    const updated: FolderItemRecord = {
                        ...existing,
                        seriesTitle: snapshot.seriesTitle.trim() || existing.seriesTitle,
                        sourceId: snapshot.sourceId !== undefined ? snapshot.sourceId : existing.sourceId,
                        thumbnailUrl:
                            snapshot.thumbnailUrl !== undefined ? snapshot.thumbnailUrl : existing.thumbnailUrl,
                        updatedAt: timestamp,
                    };
                    itemsStore.put(updated);
                    resultingItems.push(updated);
                    return;
                }

                maxTargetPosition += POSITION_STEP;
                const created: FolderItemRecord = {
                    id: createFolderId(),
                    categoryId,
                    folderId: targetFolderId,
                    mangaId: snapshot.mangaId,
                    seriesTitle: snapshot.seriesTitle.trim() || `Series #${snapshot.mangaId}`,
                    sourceId: snapshot.sourceId ?? null,
                    thumbnailUrl: snapshot.thumbnailUrl ?? null,
                    position: maxTargetPosition,
                    addedAt: timestamp + offset,
                    updatedAt: timestamp,
                };
                offset += 1;
                itemsStore.put(created);
                resultingItems.push(created);
            });
        }

        await transactionToPromise(tx);
        return resultingItems;
    }

    /**
     * Optional multi-folder checkbox assignment for one or more series within a single category.
     */
    public async setMangasFolders(
        categoryId: number,
        folderIds: readonly string[],
        mangas: readonly FolderMangaSnapshotInput[],
    ): Promise<FolderItemRecord[]> {
        if (!mangas.length) {
            return [];
        }

        const uniqueFolderIds = [...new Set(folderIds)];
        const db = await this.open();
        const tx = db.transaction([FOLDERS_STORE, FOLDER_ITEMS_STORE], 'readwrite');
        const foldersStore = tx.objectStore(FOLDERS_STORE);
        const itemsStore = tx.objectStore(FOLDER_ITEMS_STORE);

        const [categoryFolders, categoryItems] = await Promise.all([
            requestToPromise(foldersStore.index(FOLDERS_BY_CATEGORY_ID_INDEX).getAll(categoryId)) as Promise<
                FolderRecord[]
            >,
            requestToPromise(itemsStore.index(FOLDER_ITEMS_BY_CATEGORY_ID_INDEX).getAll(categoryId)) as Promise<
                FolderItemRecord[]
            >,
        ]);

        const validFolderIds = new Set(categoryFolders.map((folder) => folder.id));
        uniqueFolderIds.forEach((folderId) => {
            if (!validFolderIds.has(folderId)) {
                throw new Error(`Folder "${folderId}" not found in category ${categoryId}`);
            }
        });

        const desiredFolderIdSet = new Set(uniqueFolderIds);
        const uniqueMangasById = new Map<number, FolderMangaSnapshotInput>();
        mangas.forEach((manga) => uniqueMangasById.set(manga.mangaId, manga));
        const targetMangaIds = new Set(uniqueMangasById.keys());

        const existingByFolderMangaKey = new Map<string, FolderItemRecord>();
        const maxPositionByFolderId = new Map<string, number>();

        categoryItems.forEach((item) => {
            const currentMax = maxPositionByFolderId.get(item.folderId) ?? 0;
            if (item.position > currentMax) {
                maxPositionByFolderId.set(item.folderId, item.position);
            }

            if (!targetMangaIds.has(item.mangaId)) {
                return;
            }

            if (!desiredFolderIdSet.has(item.folderId)) {
                itemsStore.delete(item.id);
                return;
            }

            existingByFolderMangaKey.set(`${item.folderId}:${item.mangaId}`, item);
        });

        const timestamp = this.now();
        const resultingItems: FolderItemRecord[] = [];
        let offset = 0;

        uniqueFolderIds.forEach((folderId) => {
            let maxPos = maxPositionByFolderId.get(folderId) ?? 0;

            uniqueMangasById.forEach((snapshot) => {
                const key = `${folderId}:${snapshot.mangaId}`;
                const existing = existingByFolderMangaKey.get(key);
                if (existing) {
                    const updated: FolderItemRecord = {
                        ...existing,
                        seriesTitle: snapshot.seriesTitle.trim() || existing.seriesTitle,
                        sourceId: snapshot.sourceId !== undefined ? snapshot.sourceId : existing.sourceId,
                        thumbnailUrl:
                            snapshot.thumbnailUrl !== undefined ? snapshot.thumbnailUrl : existing.thumbnailUrl,
                        updatedAt: timestamp,
                    };
                    itemsStore.put(updated);
                    resultingItems.push(updated);
                    return;
                }

                maxPos += POSITION_STEP;
                const created: FolderItemRecord = {
                    id: createFolderId(),
                    categoryId,
                    folderId,
                    mangaId: snapshot.mangaId,
                    seriesTitle: snapshot.seriesTitle.trim() || `Series #${snapshot.mangaId}`,
                    sourceId: snapshot.sourceId ?? null,
                    thumbnailUrl: snapshot.thumbnailUrl ?? null,
                    position: maxPos,
                    addedAt: timestamp + offset,
                    updatedAt: timestamp,
                };
                offset += 1;
                itemsStore.put(created);
                resultingItems.push(created);
            });

            maxPositionByFolderId.set(folderId, maxPos);
        });

        await transactionToPromise(tx);
        return resultingItems;
    }

    public async pruneDormantItems(itemIds: readonly string[]): Promise<number> {
        if (!itemIds.length) {
            return 0;
        }

        const uniqueIds = [...new Set(itemIds)];
        const db = await this.open();
        const tx = db.transaction(FOLDER_ITEMS_STORE, 'readwrite');
        const itemsStore = tx.objectStore(FOLDER_ITEMS_STORE);

        let removedCount = 0;
        const existingRecords = await Promise.all(
            uniqueIds.map((id) => requestToPromise(itemsStore.get(id)) as Promise<FolderItemRecord | undefined>),
        );

        existingRecords.forEach((record) => {
            if (record) {
                itemsStore.delete(record.id);
                removedCount += 1;
            }
        });

        await transactionToPromise(tx);
        return removedCount;
    }

    public async exportSidecar(
        options: { categoryIds?: readonly number[]; folderIds?: readonly string[] } = {},
    ): Promise<FolderSidecarV1> {
        const db = await this.open();
        const tx = db.transaction([FOLDERS_STORE, FOLDER_ITEMS_STORE], 'readonly');
        const [allFolders, allItems] = await Promise.all([
            requestToPromise(tx.objectStore(FOLDERS_STORE).getAll()) as Promise<FolderRecord[]>,
            requestToPromise(tx.objectStore(FOLDER_ITEMS_STORE).getAll()) as Promise<FolderItemRecord[]>,
        ]);
        await transactionToPromise(tx);

        let selectedFolders = allFolders;

        if (options.categoryIds) {
            const catFilter = new Set(options.categoryIds);
            selectedFolders = selectedFolders.filter((folder) => catFilter.has(folder.categoryId));
        }

        if (options.folderIds) {
            const includedIds = new Set<string>();
            options.folderIds.forEach((rootId) => {
                if (selectedFolders.some((f) => f.id === rootId)) {
                    includedIds.add(rootId);
                    getDescendantFolderIds(selectedFolders, rootId).forEach((descId) => includedIds.add(descId));
                }
            });
            selectedFolders = selectedFolders
                .filter((folder) => includedIds.has(folder.id))
                .map((folder) => ({
                    ...folder,
                    parentId: folder.parentId && includedIds.has(folder.parentId) ? folder.parentId : null,
                }));
        }

        return serializeFolderSidecar(selectedFolders, allItems, this.now());
    }

    public async importSidecar(
        rawSidecar: unknown,
        options: { mode?: FolderImportMode } = {},
    ): Promise<{ importedFolderCount: number; importedItemCount: number }> {
        const validation = validateFolderSidecar(rawSidecar);
        if (!validation.ok) {
            throw new FolderSidecarValidationError(validation.errors);
        }

        const mode: FolderImportMode = options.mode ?? 'merge';
        const { folders, items } = validation.data;

        const db = await this.open();
        const tx = db.transaction([FOLDERS_STORE, FOLDER_ITEMS_STORE], 'readwrite');
        const foldersStore = tx.objectStore(FOLDERS_STORE);
        const itemsStore = tx.objectStore(FOLDER_ITEMS_STORE);

        if (mode === 'replace') {
            foldersStore.clear();
            itemsStore.clear();
        } else {
            // Merge: ensure no cycle can be introduced against existing folders, and replace items for overwritten folders
            const existingFolders = (await requestToPromise(foldersStore.getAll())) as FolderRecord[];
            const mergedMap = new Map<string, FolderRecord>(existingFolders.map((folder) => [folder.id, folder]));
            folders.forEach((folder) => mergedMap.set(folder.id, folder));
            const mergedFolders = [...mergedMap.values()];

            folders.forEach((folder) => {
                if (wouldCreateFolderCycle(mergedFolders, folder.id, folder.parentId)) {
                    throw new Error(`Importing folder "${folder.id}" would create a cycle in existing folders`);
                }
            });

            const existingItemsPerFolder = await Promise.all(
                folders.map(
                    (folder) =>
                        requestToPromise(
                            itemsStore.index(FOLDER_ITEMS_BY_FOLDER_ID_INDEX).getAll(folder.id),
                        ) as Promise<FolderItemRecord[]>,
                ),
            );
            existingItemsPerFolder.flat().forEach((item) => {
                itemsStore.delete(item.id);
            });
        }

        folders.forEach((folder) => {
            foldersStore.put(folder);
        });

        items.forEach((item) => {
            itemsStore.put(item);
        });

        await transactionToPromise(tx);

        return {
            importedFolderCount: folders.length,
            importedItemCount: items.length,
        };
    }

    public async clearAll(): Promise<void> {
        const db = await this.open();
        const tx = db.transaction([FOLDERS_STORE, FOLDER_ITEMS_STORE], 'readwrite');
        tx.objectStore(FOLDERS_STORE).clear();
        tx.objectStore(FOLDER_ITEMS_STORE).clear();
        await transactionToPromise(tx);
    }
}
