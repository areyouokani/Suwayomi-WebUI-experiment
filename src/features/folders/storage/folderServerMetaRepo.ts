/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    FolderDeleteMode,
    FolderImportMode,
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
import type { FolderCategoryTransferPlan } from '@/features/folders/utils/folderCategoryTransfer.ts';
import { planFolderCategoryTransfer } from '@/features/folders/utils/folderCategoryTransfer.ts';
import { createFolderId } from '@/features/folders/utils/folderId.ts';
import {
    computeReorderedFolderItems,
    getDescendantFolderIds,
    sortFoldersByPosition,
    wouldCreateFolderCycle,
} from '@/features/folders/utils/folderTree.ts';
import {
    POSITION_STEP,
    computeInsertedPosition,
    computeInsertedPositionsBatch,
    rebalancePositions,
} from '@/features/folders/utils/folderPositionSpacing.ts';
import { createMutationQueue } from '@/features/serverMeta/mutationQueue.ts';
import type { CategoryMetaWriteOperation, ServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';
import type { ServerMetaRecord } from '@/features/serverMeta/serverMetaCodec.ts';
import {
    applyMetaBatchToRecord,
    buildServerMetaKey,
    decodeChunkedMeta,
} from '@/features/serverMeta/serverMetaCodec.ts';

export const FOLDERS_CATEGORY_META_KEY = buildServerMetaKey('folders_v1');

interface CategoryFoldersMetaPayloadV1 {
    v: 1;
    folders: FolderRecord[];
    items: FolderItemRecord[];
}

export interface IFolderRepository {
    getAllState: () => Promise<{ folders: FolderRecord[]; items: FolderItemRecord[] }>;
    getCategoryState: (categoryId: number) => Promise<{ folders: FolderRecord[]; items: FolderItemRecord[] }>;
    createFolder: (input: {
        id?: string;
        categoryId: number;
        categoryNameSnapshot: string;
        parentId?: string | null;
        name: string;
        description?: string | null;
        coverMangaId?: number | null;
        color?: string | null;
    }) => Promise<FolderRecord>;
    updateFolder: (
        folderId: string,
        patch: Partial<
            Pick<
                FolderRecord,
                'name' | 'description' | 'coverMangaId' | 'color' | 'pinned' | 'manualSort' | 'categoryNameSnapshot'
            >
        >,
    ) => Promise<FolderRecord>;
    reorderFolderItems: (
        folderId: string,
        orderedMangaIds: readonly number[],
    ) => Promise<{ folder: FolderRecord; items: FolderItemRecord[] }>;
    moveFolder: (folderId: string, targetParentId: string | null, targetIndex?: number) => Promise<FolderRecord[]>;
    deleteFolder: (folderId: string, mode?: FolderDeleteMode) => Promise<void>;
    moveFolderToCategory: (
        folderId: string,
        targetCategoryId: number,
        targetParentId: string | null,
    ) => Promise<FolderCategoryTransferPlan>;
    moveMangasToFolder: (
        categoryId: number,
        targetFolderId: string | null,
        mangas: readonly FolderMangaSnapshotInput[],
    ) => Promise<FolderItemRecord[]>;
    setMangasFolders: (
        categoryId: number,
        folderIds: readonly string[],
        mangas: readonly FolderMangaSnapshotInput[],
    ) => Promise<FolderItemRecord[]>;
    pruneDormantItems: (itemIds: readonly string[]) => Promise<number>;
    migrateManga: (
        fromMangaId: number,
        toManga: FolderMangaSnapshotInput,
        options?: { skipRefresh?: boolean },
    ) => Promise<number>;
    exportSidecar: (options?: {
        categoryIds?: readonly number[];
        folderIds?: readonly string[];
    }) => Promise<FolderSidecarV1>;
    importSidecar: (
        rawSidecar: unknown,
        options?: { mode?: FolderImportMode },
    ) => Promise<{ importedFolderCount: number; importedItemCount: number }>;
    clearAll: () => Promise<void>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const parseCategoryFoldersPayload = (
    raw: string | null,
    categoryId: number,
    categoryName: string,
): { folders: FolderRecord[]; items: FolderItemRecord[] } => {
    if (!raw) {
        return { folders: [], items: [] };
    }

    try {
        const parsed: unknown = JSON.parse(raw);
        if (!isRecord(parsed) || parsed.v !== 1 || !Array.isArray(parsed.folders) || !Array.isArray(parsed.items)) {
            return { folders: [], items: [] };
        }

        const validation = validateFolderSidecar({
            schemaVersion: 1,
            exportedAt: 0,
            folders: parsed.folders,
            items: parsed.items,
        });
        if (!validation.ok) {
            return { folders: [], items: [] };
        }

        const folders = validation.data.folders
            .filter((folder) => folder.categoryId === categoryId)
            .map((folder) => ({
                ...folder,
                categoryNameSnapshot: folder.categoryNameSnapshot || categoryName,
            }));
        const folderIdSet = new Set(folders.map((folder) => folder.id));
        const items = validation.data.items.filter(
            (item) => item.categoryId === categoryId && folderIdSet.has(item.folderId),
        );

        return {
            folders: sortFoldersByPosition(folders),
            items,
        };
    } catch {
        return { folders: [], items: [] };
    }
};

const serializeCategoryFoldersPayload = (
    folders: readonly FolderRecord[],
    items: readonly FolderItemRecord[],
): string | null => {
    if (!folders.length && !items.length) {
        return null;
    }

    const payload: CategoryFoldersMetaPayloadV1 = {
        v: 1,
        folders: sortFoldersByPosition(folders),
        items: [...items],
    };

    return JSON.stringify(payload);
};

interface CachedCategoryBucket {
    categoryId: number;
    categoryName: string;
    rawMeta: ServerMetaRecord;
    folders: FolderRecord[];
    items: FolderItemRecord[];
}

export interface CategoryMetaFolderRepositoryOptions {
    client: ServerMetaClient;
    now?: () => number;
}

export class CategoryMetaFolderRepository implements IFolderRepository {
    private readonly client: ServerMetaClient;

    private readonly now: () => number;

    private bucketsByCategoryId = new Map<number, CachedCategoryBucket>();

    private hasLoadedFromServer = false;

    private loadPromise: Promise<void> | null = null;

    private readonly enqueueMutation = createMutationQueue();

    constructor(options: CategoryMetaFolderRepositoryOptions) {
        this.client = options.client;
        this.now = options.now ?? (() => Date.now());
    }

    public async refreshFromServer(networkOnly: boolean = true): Promise<void> {
        const snapshots = await this.client.getCategoriesMeta({ networkOnly });
        const nextBuckets = new Map<number, CachedCategoryBucket>();

        snapshots.forEach((snapshot) => {
            const rawPayload = decodeChunkedMeta(snapshot.meta, FOLDERS_CATEGORY_META_KEY);
            const { folders, items } = parseCategoryFoldersPayload(
                rawPayload,
                snapshot.categoryId,
                snapshot.categoryName,
            );
            nextBuckets.set(snapshot.categoryId, {
                categoryId: snapshot.categoryId,
                categoryName: snapshot.categoryName,
                rawMeta: { ...snapshot.meta },
                folders,
                items,
            });
        });

        this.bucketsByCategoryId = nextBuckets;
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

    private requireBucket(categoryId: number): CachedCategoryBucket {
        const bucket = this.bucketsByCategoryId.get(categoryId);
        if (!bucket) {
            throw new Error(`Category ${categoryId} not found on Suwayomi server`);
        }
        return bucket;
    }

    private findFolderLocation(folderId: string): { bucket: CachedCategoryBucket; folder: FolderRecord } | null {
        for (const bucket of this.bucketsByCategoryId.values()) {
            const folder = bucket.folders.find((candidate) => candidate.id === folderId);
            if (folder) {
                return { bucket, folder };
            }
        }
        return null;
    }

    private async persistCategoryBuckets(
        updates: readonly { categoryId: number; folders: FolderRecord[]; items: FolderItemRecord[] }[],
    ): Promise<void> {
        if (!updates.length) {
            return;
        }

        const operations: CategoryMetaWriteOperation[] = updates.map(({ categoryId, folders, items }) => {
            const bucket = this.requireBucket(categoryId);
            return {
                categoryId,
                baseKey: FOLDERS_CATEGORY_META_KEY,
                value: serializeCategoryFoldersPayload(folders, items),
                existingMeta: bucket.rawMeta,
            };
        });

        await this.client.batchUpdateCategoryMetas(operations);

        updates.forEach(({ categoryId, folders, items }, index) => {
            const bucket = this.requireBucket(categoryId);
            const operation = operations[index];
            const nextRawMeta =
                operation.value === null
                    ? applyMetaBatchToRecord(bucket.rawMeta, { deletes: [FOLDERS_CATEGORY_META_KEY] })
                    : applyMetaBatchToRecord(bucket.rawMeta, {
                          sets: [{ baseKey: FOLDERS_CATEGORY_META_KEY, value: operation.value }],
                      });

            this.bucketsByCategoryId.set(categoryId, {
                ...bucket,
                rawMeta: nextRawMeta,
                folders: sortFoldersByPosition(folders),
                items: [...items],
            });
        });
    }

    public async getAllState(): Promise<{ folders: FolderRecord[]; items: FolderItemRecord[] }> {
        await this.refreshFromServer(true);

        const folders: FolderRecord[] = [];
        const items: FolderItemRecord[] = [];

        this.bucketsByCategoryId.forEach((bucket) => {
            folders.push(...bucket.folders);
            items.push(...bucket.items);
        });

        return {
            folders: sortFoldersByPosition(folders),
            items,
        };
    }

    public async getCategoryState(categoryId: number): Promise<{ folders: FolderRecord[]; items: FolderItemRecord[] }> {
        await this.ensureLoaded();
        const bucket = this.bucketsByCategoryId.get(categoryId);
        if (!bucket) {
            return { folders: [], items: [] };
        }

        return {
            folders: sortFoldersByPosition(bucket.folders),
            items: [...bucket.items],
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
        return this.enqueueMutation(async () => {
            const trimmedName = input.name.trim();
            if (!trimmedName) {
                throw new Error('Folder name cannot be empty');
            }

            await this.ensureLoaded();
            if (!this.bucketsByCategoryId.has(input.categoryId)) {
                await this.refreshFromServer(true);
            }
            const bucket = this.requireBucket(input.categoryId);
            const parentId = input.parentId ?? null;

            if (parentId !== null) {
                const parent = bucket.folders.find((folder) => folder.id === parentId);
                if (!parent) {
                    throw new Error(`Parent folder "${parentId}" not found in category ${input.categoryId}`);
                }
            }

            const siblings = sortFoldersByPosition(bucket.folders.filter((folder) => folder.parentId === parentId));
            const lastSibling = siblings.length > 0 ? siblings[siblings.length - 1] : null;
            const nextPosition = computeInsertedPosition(lastSibling?.position ?? null, null) ?? POSITION_STEP;

            const timestamp = this.now();
            const record: FolderRecord = {
                id: input.id ?? createFolderId(),
                categoryId: input.categoryId,
                categoryNameSnapshot: input.categoryNameSnapshot.trim() || bucket.categoryName,
                parentId,
                name: trimmedName,
                description: input.description ?? null,
                position: nextPosition,
                coverMangaId: input.coverMangaId ?? null,
                color: input.color ?? null,
                createdAt: timestamp,
                updatedAt: timestamp,
            };

            const nextFolders = sortFoldersByPosition([
                ...bucket.folders.filter((folder) => folder.id !== record.id),
                record,
            ]);
            await this.persistCategoryBuckets([
                {
                    categoryId: bucket.categoryId,
                    folders: nextFolders,
                    items: bucket.items,
                },
            ]);

            return record;
        });
    }

    public async updateFolder(
        folderId: string,
        patch: Partial<
            Pick<
                FolderRecord,
                'name' | 'description' | 'coverMangaId' | 'color' | 'pinned' | 'manualSort' | 'categoryNameSnapshot'
            >
        >,
    ): Promise<FolderRecord> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const location = this.findFolderLocation(folderId);
            if (!location) {
                throw new Error(`Folder "${folderId}" not found`);
            }

            const { bucket, folder: existing } = location;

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
                // Pinning and manual sort are view preferences: they must not bump "last updated" sorting.
                updatedAt: Object.keys(patch).every((key) => key === 'pinned' || key === 'manualSort')
                    ? existing.updatedAt
                    : this.now(),
            };
            if (patch.pinned !== undefined) {
                if (patch.pinned) {
                    updated.pinned = true;
                } else {
                    delete updated.pinned;
                }
            }
            if (patch.manualSort !== undefined) {
                if (patch.manualSort) {
                    updated.manualSort = true;
                } else {
                    delete updated.manualSort;
                }
            }

            const nextFolders = bucket.folders.map((folder) => (folder.id === folderId ? updated : folder));
            await this.persistCategoryBuckets([
                {
                    categoryId: bucket.categoryId,
                    folders: nextFolders,
                    items: bucket.items,
                },
            ]);

            return updated;
        });
    }

    public async reorderFolderItems(
        folderId: string,
        orderedMangaIds: readonly number[],
    ): Promise<{ folder: FolderRecord; items: FolderItemRecord[] }> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const location = this.findFolderLocation(folderId);
            if (!location) {
                throw new Error(`Folder "${folderId}" not found`);
            }

            const { bucket, folder: existingFolder } = location;
            const timestamp = this.now();
            const folderItems = bucket.items.filter((item) => item.folderId === folderId);
            const otherItems = bucket.items.filter((item) => item.folderId !== folderId);
            const reorderedItems = computeReorderedFolderItems(folderItems, orderedMangaIds, timestamp, POSITION_STEP);

            const updatedFolder: FolderRecord = {
                ...existingFolder,
                manualSort: true,
            };
            const nextFolders = bucket.folders.map((folder) => (folder.id === folderId ? updatedFolder : folder));
            const nextItems = [...otherItems, ...reorderedItems];

            await this.persistCategoryBuckets([
                {
                    categoryId: bucket.categoryId,
                    folders: nextFolders,
                    items: nextItems,
                },
            ]);

            return { folder: updatedFolder, items: reorderedItems };
        });
    }

    public async moveFolder(
        folderId: string,
        targetParentId: string | null,
        targetIndex?: number,
    ): Promise<FolderRecord[]> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const location = this.findFolderLocation(folderId);
            if (!location) {
                throw new Error(`Folder "${folderId}" not found`);
            }

            const { bucket, folder: existing } = location;
            const categoryFolders = bucket.folders;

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

            const insertedPosition = computeInsertedPosition(
                prevSibling?.position ?? null,
                nextSibling?.position ?? null,
            );
            const timestamp = this.now();

            let updatedCategoryFolders: FolderRecord[];
            if (insertedPosition !== null) {
                const movedRecord: FolderRecord = {
                    ...existing,
                    parentId: targetParentId,
                    position: insertedPosition,
                    updatedAt: timestamp,
                };
                updatedCategoryFolders = categoryFolders.map((folder) =>
                    folder.id === folderId ? movedRecord : folder,
                );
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
                updatedCategoryFolders = categoryFolders.map((folder) => rebalancedById.get(folder.id) ?? folder);
            }

            const sortedUpdated = sortFoldersByPosition(updatedCategoryFolders);
            await this.persistCategoryBuckets([
                {
                    categoryId: bucket.categoryId,
                    folders: sortedUpdated,
                    items: bucket.items,
                },
            ]);

            return sortedUpdated;
        });
    }

    public async deleteFolder(folderId: string, mode: FolderDeleteMode = 'reparent'): Promise<void> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            const location = this.findFolderLocation(folderId);
            if (!location) {
                return;
            }

            const { bucket, folder: target } = location;
            const categoryFolders = bucket.folders;
            const categoryItems = bucket.items;
            const timestamp = this.now();

            if (mode === 'unfile') {
                const idsToRemove = new Set<string>([folderId, ...getDescendantFolderIds(categoryFolders, folderId)]);
                const nextFolders = categoryFolders.filter((folder) => !idsToRemove.has(folder.id));
                const nextItems = categoryItems.filter((item) => !idsToRemove.has(item.folderId));
                await this.persistCategoryBuckets([
                    {
                        categoryId: bucket.categoryId,
                        folders: nextFolders,
                        items: nextItems,
                    },
                ]);
                return;
            }

            const directChildren = sortFoldersByPosition(
                categoryFolders.filter((folder) => folder.parentId === folderId),
            );
            const parentSiblings = sortFoldersByPosition(
                categoryFolders.filter((folder) => folder.parentId === target.parentId && folder.id !== folderId),
            );

            const updatedFoldersById = new Map<string, FolderRecord>();
            categoryFolders.forEach((folder) => {
                if (folder.id !== folderId) {
                    updatedFoldersById.set(folder.id, folder);
                }
            });

            if (directChildren.length > 0) {
                const lastParentSibling = parentSiblings.length > 0 ? parentSiblings[parentSiblings.length - 1] : null;
                const batchPositions = computeInsertedPositionsBatch(
                    lastParentSibling?.position ?? null,
                    null,
                    directChildren.length,
                );

                if (batchPositions !== null) {
                    directChildren.forEach((child, index) => {
                        updatedFoldersById.set(child.id, {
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
                        updatedFoldersById.set(folder.id, folder);
                    });
                }
            }

            const nextItems: FolderItemRecord[] = [];
            if (target.parentId === null) {
                categoryItems.forEach((item) => {
                    if (item.folderId !== folderId) {
                        nextItems.push(item);
                    }
                });
            } else {
                const parentMangaIds = new Set(
                    categoryItems.filter((item) => item.folderId === target.parentId).map((item) => item.mangaId),
                );
                categoryItems.forEach((item) => {
                    if (item.folderId !== folderId) {
                        nextItems.push(item);
                        return;
                    }
                    if (!parentMangaIds.has(item.mangaId)) {
                        parentMangaIds.add(item.mangaId);
                        nextItems.push({
                            ...item,
                            folderId: target.parentId!,
                            updatedAt: timestamp,
                        });
                    }
                });
            }

            await this.persistCategoryBuckets([
                {
                    categoryId: bucket.categoryId,
                    folders: [...updatedFoldersById.values()],
                    items: nextItems,
                },
            ]);
        });
    }

    /**
     * Moves a folder with all nested subfolders and filed series entries into another category.
     * Both categories' CategoryMeta are written in a single batch. Server-side series category membership is NOT
     * changed here (that is the caller's responsibility).
     */
    public async moveFolderToCategory(
        folderId: string,
        targetCategoryId: number,
        targetParentId: string | null,
    ): Promise<FolderCategoryTransferPlan> {
        return this.enqueueMutation(async () => {
            await this.ensureLoaded();
            if (!this.bucketsByCategoryId.has(targetCategoryId)) {
                await this.refreshFromServer(true);
            }

            const location = this.findFolderLocation(folderId);
            if (!location) {
                throw new Error(`Folder "${folderId}" not found`);
            }

            const sourceBucket = location.bucket;
            const targetBucket = this.requireBucket(targetCategoryId);

            const plan = planFolderCategoryTransfer({
                folderId,
                sourceCategoryId: sourceBucket.categoryId,
                targetCategoryId,
                targetCategoryName: targetBucket.categoryName,
                targetParentId,
                sourceFolders: sourceBucket.folders,
                sourceItems: sourceBucket.items,
                targetFolders: targetBucket.folders,
                targetItems: targetBucket.items,
                timestamp: this.now(),
            });

            await this.persistCategoryBuckets([
                {
                    categoryId: targetCategoryId,
                    folders: plan.nextTargetFolders,
                    items: plan.nextTargetItems,
                },
                {
                    categoryId: sourceBucket.categoryId,
                    folders: plan.nextSourceFolders,
                    items: plan.nextSourceItems,
                },
            ]);

            return plan;
        });
    }

    public async moveMangasToFolder(
        categoryId: number,
        targetFolderId: string | null,
        mangas: readonly FolderMangaSnapshotInput[],
    ): Promise<FolderItemRecord[]> {
        return this.enqueueMutation(async () => {
            if (!mangas.length) {
                return [];
            }

            await this.ensureLoaded();
            const bucket = this.requireBucket(categoryId);

            if (targetFolderId !== null) {
                const targetFolder = bucket.folders.find((folder) => folder.id === targetFolderId);
                if (!targetFolder) {
                    throw new Error(`Target folder "${targetFolderId}" not found in category ${categoryId}`);
                }
            }

            const uniqueMangasById = new Map<number, FolderMangaSnapshotInput>();
            mangas.forEach((manga) => uniqueMangasById.set(manga.mangaId, manga));
            const movedMangaIds = new Set(uniqueMangasById.keys());

            const existingTargetItems = targetFolderId
                ? bucket.items.filter((item) => item.folderId === targetFolderId)
                : [];
            const existingInTargetByMangaId = new Map(existingTargetItems.map((item) => [item.mangaId, item]));
            let maxTargetPosition = existingTargetItems.reduce((max, item) => Math.max(max, item.position), 0);

            const keptItems = bucket.items.filter((item) => !movedMangaIds.has(item.mangaId));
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
                    resultingItems.push(created);
                });
            }

            await this.persistCategoryBuckets([
                {
                    categoryId,
                    folders: bucket.folders,
                    items: [...keptItems, ...resultingItems],
                },
            ]);

            return resultingItems;
        });
    }

    public async setMangasFolders(
        categoryId: number,
        folderIds: readonly string[],
        mangas: readonly FolderMangaSnapshotInput[],
    ): Promise<FolderItemRecord[]> {
        return this.enqueueMutation(async () => {
            if (!mangas.length) {
                return [];
            }

            await this.ensureLoaded();
            const bucket = this.requireBucket(categoryId);
            const uniqueFolderIds = [...new Set(folderIds)];
            const validFolderIds = new Set(bucket.folders.map((folder) => folder.id));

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
            const unaffectedItems: FolderItemRecord[] = [];

            bucket.items.forEach((item) => {
                const currentMax = maxPositionByFolderId.get(item.folderId) ?? 0;
                if (item.position > currentMax) {
                    maxPositionByFolderId.set(item.folderId, item.position);
                }

                if (!targetMangaIds.has(item.mangaId)) {
                    unaffectedItems.push(item);
                    return;
                }

                if (desiredFolderIdSet.has(item.folderId)) {
                    existingByFolderMangaKey.set(`${item.folderId}:${item.mangaId}`, item);
                }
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
                        resultingItems.push({
                            ...existing,
                            seriesTitle: snapshot.seriesTitle.trim() || existing.seriesTitle,
                            sourceId: snapshot.sourceId !== undefined ? snapshot.sourceId : existing.sourceId,
                            thumbnailUrl:
                                snapshot.thumbnailUrl !== undefined ? snapshot.thumbnailUrl : existing.thumbnailUrl,
                            updatedAt: timestamp,
                        });
                        return;
                    }

                    maxPos += POSITION_STEP;
                    resultingItems.push({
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
                    });
                    offset += 1;
                });

                maxPositionByFolderId.set(folderId, maxPos);
            });

            await this.persistCategoryBuckets([
                {
                    categoryId,
                    folders: bucket.folders,
                    items: [...unaffectedItems, ...resultingItems],
                },
            ]);

            return resultingItems;
        });
    }

    public async pruneDormantItems(itemIds: readonly string[]): Promise<number> {
        return this.enqueueMutation(async () => {
            if (!itemIds.length) {
                return 0;
            }

            await this.ensureLoaded();
            const idSet = new Set(itemIds);
            const dirtyBuckets: { categoryId: number; folders: FolderRecord[]; items: FolderItemRecord[] }[] = [];
            let removedCount = 0;

            this.bucketsByCategoryId.forEach((bucket) => {
                const remaining = bucket.items.filter((item) => !idSet.has(item.id));
                const removedInBucket = bucket.items.length - remaining.length;
                if (removedInBucket > 0) {
                    removedCount += removedInBucket;
                    dirtyBuckets.push({
                        categoryId: bucket.categoryId,
                        folders: bucket.folders,
                        items: remaining,
                    });
                }
            });

            if (dirtyBuckets.length > 0) {
                await this.persistCategoryBuckets(dirtyBuckets);
            }

            return removedCount;
        });
    }

    public async migrateManga(
        fromMangaId: number,
        toManga: FolderMangaSnapshotInput,
        options: { skipRefresh?: boolean } = {},
    ): Promise<number> {
        return this.enqueueMutation(async () => {
            if (fromMangaId === toManga.mangaId) {
                return 0;
            }

            if (options.skipRefresh) {
                await this.ensureLoaded();
            } else {
                await this.refreshFromServer(true);
            }
            const timestamp = this.now();
            const dirtyBuckets: { categoryId: number; folders: FolderRecord[]; items: FolderItemRecord[] }[] = [];
            let migratedItemCount = 0;

            this.bucketsByCategoryId.forEach((bucket) => {
                const hasAffectedItem = bucket.items.some((item) => item.mangaId === fromMangaId);
                const hasAffectedCover = bucket.folders.some((folder) => folder.coverMangaId === fromMangaId);
                if (!hasAffectedItem && !hasAffectedCover) {
                    return;
                }

                const nextFolders = hasAffectedCover
                    ? bucket.folders.map((folder) =>
                          folder.coverMangaId === fromMangaId
                              ? { ...folder, coverMangaId: toManga.mangaId, updatedAt: timestamp }
                              : folder,
                      )
                    : bucket.folders;

                const destFolderIdSet = new Set(
                    bucket.items.filter((item) => item.mangaId === toManga.mangaId).map((item) => item.folderId),
                );

                const nextItems: FolderItemRecord[] = [];
                bucket.items.forEach((item) => {
                    if (item.mangaId !== fromMangaId) {
                        nextItems.push(item);
                        return;
                    }

                    migratedItemCount += 1;
                    if (destFolderIdSet.has(item.folderId)) {
                        return;
                    }

                    destFolderIdSet.add(item.folderId);
                    nextItems.push({
                        ...item,
                        mangaId: toManga.mangaId,
                        seriesTitle: toManga.seriesTitle.trim() || item.seriesTitle,
                        sourceId: toManga.sourceId !== undefined ? toManga.sourceId : item.sourceId,
                        thumbnailUrl: toManga.thumbnailUrl !== undefined ? toManga.thumbnailUrl : item.thumbnailUrl,
                        updatedAt: timestamp,
                    });
                });

                dirtyBuckets.push({
                    categoryId: bucket.categoryId,
                    folders: nextFolders,
                    items: nextItems,
                });
            });

            if (dirtyBuckets.length > 0) {
                await this.persistCategoryBuckets(dirtyBuckets);
            }

            return migratedItemCount;
        });
    }

    public async exportSidecar(
        options: { categoryIds?: readonly number[]; folderIds?: readonly string[] } = {},
    ): Promise<FolderSidecarV1> {
        const { folders: allFolders, items: allItems } = await this.getAllState();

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
        return this.enqueueMutation(async () => {
            const validation = validateFolderSidecar(rawSidecar);
            if (!validation.ok) {
                throw new FolderSidecarValidationError(validation.errors);
            }

            await this.refreshFromServer(true);

            const mode: FolderImportMode = options.mode ?? 'merge';
            const { folders: incomingFolders, items: incomingItems } = validation.data;

            const validIncomingFolders = incomingFolders.filter((folder) =>
                this.bucketsByCategoryId.has(folder.categoryId),
            );
            const validFolderIds = new Set(validIncomingFolders.map((folder) => folder.id));
            const validIncomingItems = incomingItems.filter(
                (item) => this.bucketsByCategoryId.has(item.categoryId) && validFolderIds.has(item.folderId),
            );

            const incomingFoldersByCategory = new Map<number, FolderRecord[]>();
            validIncomingFolders.forEach((folder) => {
                const list = incomingFoldersByCategory.get(folder.categoryId) ?? [];
                list.push(folder);
                incomingFoldersByCategory.set(folder.categoryId, list);
            });

            const incomingItemsByCategory = new Map<number, FolderItemRecord[]>();
            validIncomingItems.forEach((item) => {
                const list = incomingItemsByCategory.get(item.categoryId) ?? [];
                list.push(item);
                incomingItemsByCategory.set(item.categoryId, list);
            });

            const dirtyBuckets: { categoryId: number; folders: FolderRecord[]; items: FolderItemRecord[] }[] = [];

            if (mode === 'replace') {
                this.bucketsByCategoryId.forEach((bucket) => {
                    const nextFolders = incomingFoldersByCategory.get(bucket.categoryId) ?? [];
                    const nextItems = incomingItemsByCategory.get(bucket.categoryId) ?? [];
                    const hadExisting = bucket.folders.length > 0 || bucket.items.length > 0;
                    const hasNext = nextFolders.length > 0 || nextItems.length > 0;

                    if (hadExisting || hasNext) {
                        dirtyBuckets.push({
                            categoryId: bucket.categoryId,
                            folders: nextFolders,
                            items: nextItems,
                        });
                    }
                });
            } else {
                incomingFoldersByCategory.forEach((catIncomingFolders, categoryId) => {
                    const bucket = this.requireBucket(categoryId);
                    const mergedFolderMap = new Map<string, FolderRecord>(
                        bucket.folders.map((folder) => [folder.id, folder]),
                    );
                    catIncomingFolders.forEach((folder) => mergedFolderMap.set(folder.id, folder));
                    const mergedFolders = [...mergedFolderMap.values()];

                    catIncomingFolders.forEach((folder) => {
                        if (wouldCreateFolderCycle(mergedFolders, folder.id, folder.parentId)) {
                            throw new Error(`Importing folder "${folder.id}" would create a cycle in existing folders`);
                        }
                    });

                    const overwrittenFolderIds = new Set(catIncomingFolders.map((folder) => folder.id));
                    const keptItems = bucket.items.filter((item) => !overwrittenFolderIds.has(item.folderId));
                    const catIncomingItems = incomingItemsByCategory.get(categoryId) ?? [];

                    dirtyBuckets.push({
                        categoryId,
                        folders: mergedFolders,
                        items: [...keptItems, ...catIncomingItems],
                    });
                });
            }

            await this.persistCategoryBuckets(dirtyBuckets);

            return {
                importedFolderCount: validIncomingFolders.length,
                importedItemCount: validIncomingItems.length,
            };
        });
    }

    public async clearAll(): Promise<void> {
        return this.enqueueMutation(async () => {
            await this.refreshFromServer(true);
            const dirtyBuckets: { categoryId: number; folders: FolderRecord[]; items: FolderItemRecord[] }[] = [];

            this.bucketsByCategoryId.forEach((bucket) => {
                if (
                    bucket.folders.length > 0 ||
                    bucket.items.length > 0 ||
                    decodeChunkedMeta(bucket.rawMeta, FOLDERS_CATEGORY_META_KEY) !== null
                ) {
                    dirtyBuckets.push({
                        categoryId: bucket.categoryId,
                        folders: [],
                        items: [],
                    });
                }
            });

            await this.persistCategoryBuckets(dirtyBuckets);
        });
    }
}
