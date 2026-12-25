/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    FolderItemRecord,
    FolderLiveMangaInfo,
    FolderRecord,
    FolderStats,
    FolderTreeNode,
} from '@/features/folders/Folders.types.ts';
import type { LibrarySortMode } from '@/features/library/Library.types.ts';

const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const EPOCH_SECONDS_THRESHOLD = 1e11;

const toEpochMs = (value: number | null | undefined): number => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        return 0;
    }

    return value < EPOCH_SECONDS_THRESHOLD ? value * 1000 : value;
};

export const compareFoldersByPosition = (a: FolderRecord, b: FolderRecord): number => {
    if (a.position !== b.position) {
        return a.position - b.position;
    }

    const nameCmp = nameCollator.compare(a.name, b.name);
    if (nameCmp !== 0) {
        return nameCmp;
    }

    return a.id.localeCompare(b.id);
};

export const compareFoldersByName = (a: FolderRecord, b: FolderRecord): number =>
    nameCollator.compare(a.name, b.name) || compareFoldersByPosition(a, b);

export type FolderSortMode = 'alphabetical' | 'updated' | 'created';

export interface FolderSortPrefs {
    mode: FolderSortMode;
    /** Alphabetical: Z→A. Updated/Created: oldest first. */
    reversed: boolean;
}

export const DEFAULT_FOLDER_SORT_PREFS: FolderSortPrefs = { mode: 'alphabetical', reversed: false };

export const normalizeFolderSortPrefs = (value: unknown): FolderSortPrefs => {
    if (typeof value !== 'object' || value === null) {
        return DEFAULT_FOLDER_SORT_PREFS;
    }
    const { mode, reversed } = value as Partial<FolderSortPrefs>;
    return {
        mode:
            mode === 'alphabetical' || mode === 'updated' || mode === 'created' ? mode : DEFAULT_FOLDER_SORT_PREFS.mode,
        reversed: reversed === true,
    };
};

export const getFolderComparator = ({
    mode,
    reversed,
}: FolderSortPrefs): ((a: FolderRecord, b: FolderRecord) => number) => {
    const sign = reversed ? -1 : 1;

    return (a, b) => {
        let primary: number;
        if (mode === 'updated') {
            primary = b.updatedAt - a.updatedAt;
        } else if (mode === 'created') {
            primary = b.createdAt - a.createdAt;
        } else {
            primary = nameCollator.compare(a.name, b.name);
        }

        return sign * primary || compareFoldersByName(a, b);
    };
};

export const sortFoldersByPosition = (folders: readonly FolderRecord[]): FolderRecord[] =>
    [...folders].sort(compareFoldersByPosition);

export const getDirectSubfolders = (
    folders: readonly FolderRecord[],
    categoryId: number,
    parentId: string | null,
): FolderRecord[] =>
    sortFoldersByPosition(folders.filter((folder) => folder.categoryId === categoryId && folder.parentId === parentId));

export const buildCategoryFolderTree = (
    folders: readonly FolderRecord[],
    categoryId: number,
    compare: (a: FolderRecord, b: FolderRecord) => number = compareFoldersByPosition,
): FolderTreeNode[] => {
    const categoryFolders = folders.filter((folder) => folder.categoryId === categoryId);
    const byParent = new Map<string | null, FolderRecord[]>();

    categoryFolders.forEach((folder) => {
        const list = byParent.get(folder.parentId);
        if (list) {
            list.push(folder);
        } else {
            byParent.set(folder.parentId, [folder]);
        }
    });

    const visited = new Set<string>();

    const buildLevel = (parentId: string | null, depth: number): FolderTreeNode[] => {
        const siblings = [...(byParent.get(parentId) ?? [])].sort(compare);
        const nodes: FolderTreeNode[] = [];

        siblings.forEach((folder) => {
            if (visited.has(folder.id)) {
                return;
            }
            visited.add(folder.id);
            nodes.push({
                folder,
                depth,
                children: buildLevel(folder.id, depth + 1),
            });
        });

        return nodes;
    };

    return buildLevel(null, 0);
};

export const flattenFolderTree = (nodes: readonly FolderTreeNode[]): FolderTreeNode[] => {
    const result: FolderTreeNode[] = [];

    const visit = (list: readonly FolderTreeNode[]) => {
        list.forEach((node) => {
            result.push(node);
            if (node.children.length > 0) {
                visit(node.children);
            }
        });
    };

    visit(nodes);
    return result;
};

export const getFolderAncestors = (folders: readonly FolderRecord[], folderId: string | null): FolderRecord[] => {
    if (!folderId) {
        return [];
    }

    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const chain: FolderRecord[] = [];
    const seen = new Set<string>();

    let cursor: string | null = folderId;
    while (cursor && !seen.has(cursor)) {
        const current = byId.get(cursor);
        if (!current) {
            break;
        }
        seen.add(cursor);
        chain.push(current);
        cursor = current.parentId;
    }

    chain.reverse();
    return chain;
};

export const getDescendantFolderIds = (folders: readonly FolderRecord[], rootFolderId: string): Set<string> => {
    const childrenByParent = new Map<string, string[]>();
    folders.forEach((folder) => {
        if (folder.parentId === null) {
            return;
        }
        const existing = childrenByParent.get(folder.parentId);
        if (existing) {
            existing.push(folder.id);
        } else {
            childrenByParent.set(folder.parentId, [folder.id]);
        }
    });

    const descendants = new Set<string>();
    const stack: string[] = [...(childrenByParent.get(rootFolderId) ?? [])];

    while (stack.length > 0) {
        const currentId = stack.pop()!;
        if (descendants.has(currentId)) {
            continue;
        }
        descendants.add(currentId);
        const children = childrenByParent.get(currentId);
        if (children) {
            children.forEach((childId) => stack.push(childId));
        }
    }

    return descendants;
};

export const wouldCreateFolderCycle = (
    folders: readonly FolderRecord[],
    folderId: string,
    targetParentId: string | null,
): boolean => {
    if (targetParentId === null) {
        return false;
    }

    if (targetParentId === folderId) {
        return true;
    }

    return getDescendantFolderIds(folders, folderId).has(targetParentId);
};

export const computeCategoryFolderStats = (
    folders: readonly FolderRecord[],
    items: readonly FolderItemRecord[],
    categoryId: number,
    liveCategoryMangas: readonly FolderLiveMangaInfo[],
): Record<string, FolderStats> => {
    const categoryFolders = folders.filter((folder) => folder.categoryId === categoryId);
    const liveMangaById = new Map(liveCategoryMangas.map((manga) => [manga.id, manga]));

    const childrenByParent = new Map<string | null, FolderRecord[]>();
    categoryFolders.forEach((folder) => {
        const list = childrenByParent.get(folder.parentId);
        if (list) {
            list.push(folder);
        } else {
            childrenByParent.set(folder.parentId, [folder]);
        }
    });

    const itemsByFolderId = new Map<string, FolderItemRecord[]>();
    items.forEach((item) => {
        if (item.categoryId !== categoryId) {
            return;
        }
        const list = itemsByFolderId.get(item.folderId);
        if (list) {
            list.push(item);
        } else {
            itemsByFolderId.set(item.folderId, [item]);
        }
    });

    const statsByFolderId: Record<string, FolderStats> = {};
    const recursiveLiveIdsCache = new Map<string, number[]>();
    const recursiveDormantCountCache = new Map<string, number>();

    const collectSubtree = (
        folder: FolderRecord,
        visiting: Set<string>,
    ): { liveIds: number[]; dormantCount: number } => {
        const cachedIds = recursiveLiveIdsCache.get(folder.id);
        if (cachedIds) {
            return {
                liveIds: cachedIds,
                dormantCount: recursiveDormantCountCache.get(folder.id) ?? 0,
            };
        }

        if (visiting.has(folder.id)) {
            return { liveIds: [], dormantCount: 0 };
        }
        visiting.add(folder.id);

        const directItems = itemsByFolderId.get(folder.id) ?? [];
        const directLiveSet = new Set<number>();
        let directDormant = 0;

        directItems.forEach((item) => {
            if (liveMangaById.has(item.mangaId)) {
                directLiveSet.add(item.mangaId);
            } else {
                directDormant += 1;
            }
        });

        const recursiveLiveOrder: number[] = [...directLiveSet];
        const recursiveLiveSet = new Set<number>(directLiveSet);
        let recursiveDormant = directDormant;

        const directSubfolders = sortFoldersByPosition(childrenByParent.get(folder.id) ?? []);
        directSubfolders.forEach((child) => {
            const childResult = collectSubtree(child, visiting);
            recursiveDormant += childResult.dormantCount;
            childResult.liveIds.forEach((mangaId) => {
                if (!recursiveLiveSet.has(mangaId)) {
                    recursiveLiveSet.add(mangaId);
                    recursiveLiveOrder.push(mangaId);
                }
            });
        });

        visiting.delete(folder.id);

        let recursiveUnreadCount = 0;
        let recursiveTotalChapters = 0;
        let latestDateAddedAt = 0;
        let latestLastReadAt = 0;
        let latestFetchedChapterAt = 0;
        let latestUploadedChapterAt = 0;

        recursiveLiveOrder.forEach((mangaId) => {
            const manga = liveMangaById.get(mangaId);
            if (!manga) {
                return;
            }
            if (typeof manga.unreadCount === 'number' && manga.unreadCount > 0) {
                recursiveUnreadCount += manga.unreadCount;
            }
            if (typeof manga.totalChapters === 'number' && manga.totalChapters > 0) {
                recursiveTotalChapters += manga.totalChapters;
            }
            latestDateAddedAt = Math.max(latestDateAddedAt, toEpochMs(manga.inLibraryAt));
            latestLastReadAt = Math.max(latestLastReadAt, toEpochMs(manga.lastReadAt));
            latestFetchedChapterAt = Math.max(latestFetchedChapterAt, toEpochMs(manga.latestFetchedAt));
            latestUploadedChapterAt = Math.max(latestUploadedChapterAt, toEpochMs(manga.latestUploadedAt));
        });

        if (recursiveLiveOrder.length === 0) {
            latestDateAddedAt = toEpochMs(folder.createdAt);
        }

        const mosaicThumbnails: string[] = [];
        const pinnedCoverManga = folder.coverMangaId !== null ? liveMangaById.get(folder.coverMangaId) : undefined;
        if (pinnedCoverManga?.thumbnailUrl) {
            mosaicThumbnails.push(pinnedCoverManga.thumbnailUrl);
        } else {
            for (const mangaId of recursiveLiveOrder) {
                const thumb = liveMangaById.get(mangaId)?.thumbnailUrl;
                if (thumb && !mosaicThumbnails.includes(thumb)) {
                    mosaicThumbnails.push(thumb);
                    if (mosaicThumbnails.length >= 4) {
                        break;
                    }
                }
            }
        }

        recursiveLiveIdsCache.set(folder.id, recursiveLiveOrder);
        recursiveDormantCountCache.set(folder.id, recursiveDormant);

        statsByFolderId[folder.id] = {
            directSeriesCount: directLiveSet.size,
            recursiveSeriesCount: recursiveLiveOrder.length,
            directSubfolderCount: directSubfolders.length,
            recursiveUnreadCount,
            recursiveTotalChapters,
            latestDateAddedAt,
            latestLastReadAt,
            latestFetchedChapterAt,
            latestUploadedChapterAt,
            mosaicThumbnails,
            dormantDirectCount: directDormant,
            dormantRecursiveCount: recursiveDormant,
        };

        return { liveIds: recursiveLiveOrder, dormantCount: recursiveDormant };
    };

    categoryFolders.forEach((folder) => {
        collectSubtree(folder, new Set());
    });

    return statsByFolderId;
};

export interface PartitionCategoryMangasOptions {
    includeSubfolders: boolean;
    flatView: boolean;
    query?: string | null;
}

export interface PartitionCategoryMangasResult<TManga extends Pick<FolderLiveMangaInfo, 'id'>> {
    visibleSubfolders: FolderRecord[];
    visibleMangas: TManga[];
    effectiveFolderId: string | null;
}

export const partitionCategoryMangasForFolder = <TManga extends Pick<FolderLiveMangaInfo, 'id'>>(
    folders: readonly FolderRecord[],
    items: readonly FolderItemRecord[],
    categoryId: number,
    liveVisibleMangas: readonly TManga[],
    activeFolderId: string | null,
    options: PartitionCategoryMangasOptions,
): PartitionCategoryMangasResult<TManga> => {
    const categoryFolders = folders.filter((folder) => folder.categoryId === categoryId);
    const categoryFolderIds = new Set(categoryFolders.map((folder) => folder.id));
    const effectiveFolderId = activeFolderId && categoryFolderIds.has(activeFolderId) ? activeFolderId : null;

    if (options.flatView) {
        return {
            visibleSubfolders: [],
            visibleMangas: [...liveVisibleMangas],
            effectiveFolderId: null,
        };
    }

    const categoryItems = items.filter(
        (item) => item.categoryId === categoryId && categoryFolderIds.has(item.folderId),
    );
    const normalizedQuery = (options.query ?? '').trim().toLowerCase();

    const directSubfolders = getDirectSubfolders(categoryFolders, categoryId, effectiveFolderId);

    if (normalizedQuery) {
        // When searching: match folders inside the current subtree by name AND show all matching live series in this subtree
        const allowedSubtreeFolderIds =
            effectiveFolderId === null
                ? categoryFolderIds
                : new Set<string>([effectiveFolderId, ...getDescendantFolderIds(categoryFolders, effectiveFolderId)]);

        const matchingSubfolders = sortFoldersByPosition(
            categoryFolders.filter(
                (folder) =>
                    folder.id !== effectiveFolderId &&
                    allowedSubtreeFolderIds.has(folder.id) &&
                    (folder.name.toLowerCase().includes(normalizedQuery) ||
                        (folder.description ?? '').toLowerCase().includes(normalizedQuery)),
            ),
        );

        if (effectiveFolderId === null) {
            return {
                visibleSubfolders: matchingSubfolders,
                visibleMangas: [...liveVisibleMangas],
                effectiveFolderId: null,
            };
        }

        const subtreeMangaIds = new Set(
            categoryItems.filter((item) => allowedSubtreeFolderIds.has(item.folderId)).map((item) => item.mangaId),
        );

        return {
            visibleSubfolders: matchingSubfolders,
            visibleMangas: liveVisibleMangas.filter((manga) => subtreeMangaIds.has(manga.id)),
            effectiveFolderId,
        };
    }

    if (effectiveFolderId === null) {
        // Category root: show top-level folders + unfiled series (not assigned to any folder in this category)
        const filedMangaIds = new Set(categoryItems.map((item) => item.mangaId));
        return {
            visibleSubfolders: directSubfolders,
            visibleMangas: liveVisibleMangas.filter((manga) => !filedMangaIds.has(manga.id)),
            effectiveFolderId: null,
        };
    }

    const allowedFolderIds = options.includeSubfolders
        ? new Set<string>([effectiveFolderId, ...getDescendantFolderIds(categoryFolders, effectiveFolderId)])
        : new Set<string>([effectiveFolderId]);

    const folderMangaIds = new Set(
        categoryItems.filter((item) => allowedFolderIds.has(item.folderId)).map((item) => item.mangaId),
    );

    return {
        visibleSubfolders: directSubfolders,
        visibleMangas: liveVisibleMangas.filter((manga) => folderMangaIds.has(manga.id)),
        effectiveFolderId,
    };
};

export const findDormantFolderItems = (
    items: readonly FolderItemRecord[],
    liveMangaIdsByCategoryId: ReadonlyMap<number, ReadonlySet<number>>,
): FolderItemRecord[] =>
    items.filter((item) => {
        const liveIds = liveMangaIdsByCategoryId.get(item.categoryId);
        if (!liveIds) {
            return false;
        }
        return !liveIds.has(item.mangaId);
    });

export const sortFoldersForLibrary = (
    folders: readonly FolderRecord[],
    statsByFolderId: Readonly<Record<string, FolderStats>>,
    sortBy: LibrarySortMode | null | undefined,
    sortDesc: boolean | null | undefined,
    randomFn: () => number = Math.random,
): FolderRecord[] => {
    if (!sortBy) {
        return sortFoldersByPosition(folders);
    }

    const result = [...folders];

    if (sortBy === 'random') {
        for (let i = result.length - 1; i > 0; i -= 1) {
            const j = Math.floor(randomFn() * (i + 1));
            const temp = result[i];
            result[i] = result[j];
            result[j] = temp;
        }
        return result;
    }

    const getPrimaryDiff = (a: FolderRecord, b: FolderRecord): number => {
        const statsA = statsByFolderId[a.id];
        const statsB = statsByFolderId[b.id];

        switch (sortBy) {
            case 'alphabetically':
                return nameCollator.compare(a.name, b.name);
            case 'unreadChapters':
                return (statsA?.recursiveUnreadCount ?? 0) - (statsB?.recursiveUnreadCount ?? 0);
            case 'totalChapters':
                return (statsA?.recursiveTotalChapters ?? 0) - (statsB?.recursiveTotalChapters ?? 0);
            case 'dateAdded':
                return (
                    (statsA?.latestDateAddedAt ?? toEpochMs(a.createdAt)) -
                    (statsB?.latestDateAddedAt ?? toEpochMs(b.createdAt))
                );
            case 'lastRead':
                return (statsA?.latestLastReadAt ?? 0) - (statsB?.latestLastReadAt ?? 0);
            case 'latestFetchedChapter':
                return (statsA?.latestFetchedChapterAt ?? 0) - (statsB?.latestFetchedChapterAt ?? 0);
            case 'latestUploadedChapter':
                return (statsA?.latestUploadedChapterAt ?? 0) - (statsB?.latestUploadedChapterAt ?? 0);
            default:
                return 0;
        }
    };

    result.sort((a, b) => {
        const cmp = getPrimaryDiff(a, b);
        if (cmp !== 0) {
            return sortDesc ? -cmp : cmp;
        }

        const nameCmp = nameCollator.compare(a.name, b.name);
        if (nameCmp !== 0) {
            return nameCmp;
        }

        return a.id.localeCompare(b.id);
    });

    return result;
};

export interface FolderPickerEntry {
    folder: FolderRecord;
    depth: number;
    /** Parent path ("A / B") shown for pinned entries so they are identifiable outside the tree. */
    pathLabel: string | null;
}

export interface FolderPickerList {
    pinned: FolderPickerEntry[];
    tree: FolderPickerEntry[];
}

/**
 * Builds the folder list for the "move" dialogs: pinned folders of the category (flat, sorted) followed by the
 * full sorted tree. Pinned folders also remain in the tree.
 */
export const buildFolderPickerList = (
    folders: readonly FolderRecord[],
    categoryId: number,
    prefs: FolderSortPrefs,
): FolderPickerList => {
    const compare = getFolderComparator(prefs);
    const tree = flattenFolderTree(buildCategoryFolderTree(folders, categoryId, compare)).map(
        ({ folder, depth }): FolderPickerEntry => ({ folder, depth, pathLabel: null }),
    );

    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const getPathLabel = (folder: FolderRecord): string | null => {
        const names: string[] = [];
        const seen = new Set<string>([folder.id]);
        let { parentId } = folder;
        while (parentId !== null && !seen.has(parentId)) {
            seen.add(parentId);
            const parent = byId.get(parentId);
            if (!parent) {
                break;
            }
            names.unshift(parent.name);
            ({ parentId } = parent);
        }
        return names.length > 0 ? names.join(' / ') : null;
    };

    const pinned = folders
        .filter((folder) => folder.categoryId === categoryId && folder.pinned === true)
        .sort(compare)
        .map((folder): FolderPickerEntry => ({ folder, depth: 0, pathLabel: getPathLabel(folder) }));

    return { pinned, tree };
};

export const compareFolderItemsByPosition = (a: FolderItemRecord, b: FolderItemRecord): number => {
    if (a.position !== b.position) {
        return a.position - b.position;
    }

    if (a.addedAt !== b.addedAt) {
        return a.addedAt - b.addedAt;
    }

    return a.id.localeCompare(b.id);
};

export const sortFolderMangasByItemPosition = <TManga extends { id: number }>(
    mangas: readonly TManga[],
    folderItems: readonly FolderItemRecord[],
): TManga[] => {
    const sortedItems = [...folderItems].sort(compareFolderItemsByPosition);
    const rankByMangaId = new Map<number, number>();
    sortedItems.forEach((item, index) => {
        if (!rankByMangaId.has(item.mangaId)) {
            rankByMangaId.set(item.mangaId, index);
        }
    });

    return [...mangas].sort((a, b) => {
        const rankA = rankByMangaId.get(a.id);
        const rankB = rankByMangaId.get(b.id);
        if (rankA !== undefined && rankB !== undefined) {
            return rankA - rankB;
        }
        if (rankA !== undefined) {
            return -1;
        }
        if (rankB !== undefined) {
            return 1;
        }
        return 0;
    });
};

export const computeReorderedFolderItems = (
    existingFolderItems: readonly FolderItemRecord[],
    orderedMangaIds: readonly number[],
    timestamp: number,
    positionStep: number = 1024,
): FolderItemRecord[] => {
    const orderedIds = [...new Set(orderedMangaIds)];
    const remaining = [...existingFolderItems].sort(compareFolderItemsByPosition);
    const placed: FolderItemRecord[] = [];
    const placedItemIds = new Set<string>();

    orderedIds.forEach((mangaId) => {
        remaining.forEach((item) => {
            if (item.mangaId === mangaId && !placedItemIds.has(item.id)) {
                placed.push(item);
                placedItemIds.add(item.id);
            }
        });
    });

    remaining.forEach((item) => {
        if (!placedItemIds.has(item.id)) {
            placed.push(item);
        }
    });

    return placed.map((item, index) => ({
        ...item,
        position: (index + 1) * positionStep,
        updatedAt: timestamp,
    }));
};
