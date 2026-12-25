/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    FolderImportResolutionPreview,
    FolderLiveCategoryInfo,
    FolderLiveMangaInfo,
    FolderSidecarFolderV1,
    FolderSidecarItemV1,
    FolderSidecarV1,
    ResolvedFolderCategoryEntry,
    ResolvedFolderItemEntry,
} from '@/features/folders/Folders.types.ts';
import {
    normalizeSeriesTitleBase,
    normalizeSeriesTitleStrict,
} from '@/features/folders/utils/folderTitleNormalizer.ts';

export interface FolderImportResolverDataSource {
    getCategories(): Promise<FolderLiveCategoryInfo[]>;
    getCategoryMangaIds(categoryId: number): Promise<number[]>;
    getLibraryMangas(): Promise<FolderLiveMangaInfo[]>;
}

const normalizeCategoryName = (name: string): string => normalizeSeriesTitleStrict(name);

export const resolveFolderSidecarImport = async (
    sidecar: FolderSidecarV1,
    dataSource: FolderImportResolverDataSource,
): Promise<FolderImportResolutionPreview> => {
    const [liveCategories, liveMangas] = await Promise.all([dataSource.getCategories(), dataSource.getLibraryMangas()]);

    const liveCategoryById = new Map(liveCategories.map((cat) => [cat.id, cat]));
    const liveCategoriesByNormalizedName = new Map<string, FolderLiveCategoryInfo[]>();
    liveCategories.forEach((cat) => {
        const key = normalizeCategoryName(cat.name);
        if (!key) {
            return;
        }
        const existing = liveCategoriesByNormalizedName.get(key);
        if (existing) {
            existing.push(cat);
        } else {
            liveCategoriesByNormalizedName.set(key, [cat]);
        }
    });

    // Group sidecar folders/items by sourceCategoryId
    const categoryMetaBySourceId = new Map<number, { snapshot: string; folderCount: number; itemCount: number }>();
    sidecar.folders.forEach((folder) => {
        const entry = categoryMetaBySourceId.get(folder.categoryId);
        if (entry) {
            entry.folderCount += 1;
            if (!entry.snapshot && folder.categoryNameSnapshot) {
                entry.snapshot = folder.categoryNameSnapshot;
            }
        } else {
            categoryMetaBySourceId.set(folder.categoryId, {
                snapshot: folder.categoryNameSnapshot,
                folderCount: 1,
                itemCount: 0,
            });
        }
    });
    sidecar.items.forEach((item) => {
        const entry = categoryMetaBySourceId.get(item.categoryId);
        if (entry) {
            entry.itemCount += 1;
        }
    });

    const resolvedCategories: ResolvedFolderCategoryEntry[] = [];
    const targetCategoryBySourceId = new Map<number, FolderLiveCategoryInfo>();

    categoryMetaBySourceId.forEach((meta, sourceCategoryId) => {
        const exact = liveCategoryById.get(sourceCategoryId);
        if (exact) {
            targetCategoryBySourceId.set(sourceCategoryId, exact);
            resolvedCategories.push({
                sourceCategoryId,
                categoryNameSnapshot: meta.snapshot || exact.name,
                status: 'resolved',
                matchMethod: 'exact_id',
                category: exact,
                candidates: [exact],
                folderCount: meta.folderCount,
                itemCount: meta.itemCount,
            });
            return;
        }

        const normalizedKey = normalizeCategoryName(meta.snapshot);
        const nameCandidates = normalizedKey ? (liveCategoriesByNormalizedName.get(normalizedKey) ?? []) : [];

        if (nameCandidates.length === 1) {
            const [matched] = nameCandidates;
            targetCategoryBySourceId.set(sourceCategoryId, matched);
            resolvedCategories.push({
                sourceCategoryId,
                categoryNameSnapshot: meta.snapshot,
                status: 'resolved',
                matchMethod: 'normalized_name',
                category: matched,
                candidates: nameCandidates,
                folderCount: meta.folderCount,
                itemCount: meta.itemCount,
            });
            return;
        }

        if (nameCandidates.length > 1) {
            resolvedCategories.push({
                sourceCategoryId,
                categoryNameSnapshot: meta.snapshot,
                status: 'ambiguous',
                matchMethod: 'none',
                category: null,
                candidates: nameCandidates,
                folderCount: meta.folderCount,
                itemCount: meta.itemCount,
            });
            return;
        }

        resolvedCategories.push({
            sourceCategoryId,
            categoryNameSnapshot: meta.snapshot,
            status: 'missing',
            matchMethod: 'none',
            category: null,
            candidates: [],
            folderCount: meta.folderCount,
            itemCount: meta.itemCount,
        });
    });

    // Fetch live manga membership sets for every resolved target category
    const uniqueTargetCategoryIds = [...new Set([...targetCategoryBySourceId.values()].map((category) => category.id))];
    const categoryMembershipEntries = await Promise.all(
        uniqueTargetCategoryIds.map(async (catId) => ({
            catId,
            mangaIds: new Set(await dataSource.getCategoryMangaIds(catId)),
        })),
    );
    const liveMangaIdsByCategoryId = new Map(categoryMembershipEntries.map(({ catId, mangaIds }) => [catId, mangaIds]));

    // Index live library mangas by id, strict title, and base title
    const liveMangaById = new Map(liveMangas.map((manga) => [manga.id, manga]));
    const liveMangasByStrictTitle = new Map<string, FolderLiveMangaInfo[]>();
    const liveMangasByBaseTitle = new Map<string, FolderLiveMangaInfo[]>();

    liveMangas.forEach((manga) => {
        const strictKey = normalizeSeriesTitleStrict(manga.title);
        if (strictKey) {
            const list = liveMangasByStrictTitle.get(strictKey);
            if (list) {
                list.push(manga);
            } else {
                liveMangasByStrictTitle.set(strictKey, [manga]);
            }
        }

        const baseKey = normalizeSeriesTitleBase(manga.title);
        if (baseKey) {
            const list = liveMangasByBaseTitle.get(baseKey);
            if (list) {
                list.push(manga);
            } else {
                liveMangasByBaseTitle.set(baseKey, [manga]);
            }
        }
    });

    const pickTitleCandidates = (
        seriesTitle: string,
        categoryMangaIds: ReadonlySet<number> | undefined,
    ): FolderLiveMangaInfo[] => {
        const strictKey = normalizeSeriesTitleStrict(seriesTitle);
        const strictMatches = strictKey ? (liveMangasByStrictTitle.get(strictKey) ?? []) : [];
        const baseKey = normalizeSeriesTitleBase(seriesTitle);
        const baseMatches = baseKey ? (liveMangasByBaseTitle.get(baseKey) ?? []) : [];

        const rawCandidates = strictMatches.length > 0 ? strictMatches : baseMatches;
        if (rawCandidates.length <= 1 || !categoryMangaIds) {
            return rawCandidates;
        }

        // Prefer matches that actually belong to the resolved target category
        const inCategory = rawCandidates.filter((manga) => categoryMangaIds.has(manga.id));
        return inCategory.length > 0 ? inCategory : rawCandidates;
    };

    // Remap folders to resolved categories and resolve coverMangaId where possible
    const resolvedItems: ResolvedFolderItemEntry[] = [];
    const remappedItems: FolderSidecarItemV1[] = [];
    const remappedMangaIdBySourceId = new Map<number, number>();
    const seenFolderMangaPairs = new Set<string>();

    sidecar.items.forEach((item) => {
        const targetCategory = targetCategoryBySourceId.get(item.categoryId);
        const resolvedCategoryId = targetCategory?.id ?? item.categoryId;
        const categoryMangaIds = liveMangaIdsByCategoryId.get(resolvedCategoryId);

        const exactManga = liveMangaById.get(item.mangaId);
        if (exactManga) {
            const isInResolvedCategory = categoryMangaIds ? categoryMangaIds.has(exactManga.id) : false;
            remappedMangaIdBySourceId.set(item.mangaId, exactManga.id);
            resolvedItems.push({
                item,
                status: 'resolved',
                matchMethod: 'exact_id',
                resolvedCategoryId,
                manga: exactManga,
                candidates: [exactManga],
                isInResolvedCategory,
            });

            const pairKey = `${item.folderId}:${exactManga.id}`;
            if (!seenFolderMangaPairs.has(pairKey)) {
                seenFolderMangaPairs.add(pairKey);
                remappedItems.push({
                    ...item,
                    categoryId: resolvedCategoryId,
                    mangaId: exactManga.id,
                    seriesTitle: exactManga.title,
                    sourceId: exactManga.sourceId ?? item.sourceId,
                    thumbnailUrl: exactManga.thumbnailUrl ?? item.thumbnailUrl,
                });
            }
            return;
        }

        const candidates = pickTitleCandidates(item.seriesTitle, categoryMangaIds);
        if (candidates.length === 1) {
            const [matched] = candidates;
            const isInResolvedCategory = categoryMangaIds ? categoryMangaIds.has(matched.id) : false;
            remappedMangaIdBySourceId.set(item.mangaId, matched.id);
            resolvedItems.push({
                item,
                status: 'resolved',
                matchMethod: 'normalized_title',
                resolvedCategoryId,
                manga: matched,
                candidates,
                isInResolvedCategory,
            });

            const pairKey = `${item.folderId}:${matched.id}`;
            if (!seenFolderMangaPairs.has(pairKey)) {
                seenFolderMangaPairs.add(pairKey);
                remappedItems.push({
                    ...item,
                    categoryId: resolvedCategoryId,
                    mangaId: matched.id,
                    seriesTitle: matched.title,
                    sourceId: matched.sourceId ?? item.sourceId,
                    thumbnailUrl: matched.thumbnailUrl ?? item.thumbnailUrl,
                });
            }
            return;
        }

        const status = candidates.length > 1 ? 'ambiguous' : 'missing';
        resolvedItems.push({
            item,
            status,
            matchMethod: 'none',
            resolvedCategoryId,
            manga: null,
            candidates,
            isInResolvedCategory: false,
        });

        // Keep unresolved item dormant with its original snapshot metadata (non-destructive)
        const pairKey = `${item.folderId}:${item.mangaId}`;
        if (!seenFolderMangaPairs.has(pairKey)) {
            seenFolderMangaPairs.add(pairKey);
            remappedItems.push({
                ...item,
                categoryId: resolvedCategoryId,
            });
        }
    });

    const remappedFolders: FolderSidecarFolderV1[] = sidecar.folders.map((folder) => {
        const targetCategory = targetCategoryBySourceId.get(folder.categoryId);
        const resolvedCoverMangaId =
            folder.coverMangaId !== null
                ? (remappedMangaIdBySourceId.get(folder.coverMangaId) ??
                  (liveMangaById.has(folder.coverMangaId) ? folder.coverMangaId : folder.coverMangaId))
                : null;

        return {
            ...folder,
            categoryId: targetCategory?.id ?? folder.categoryId,
            categoryNameSnapshot: targetCategory?.name ?? folder.categoryNameSnapshot,
            coverMangaId: resolvedCoverMangaId,
        };
    });

    const resolvedSidecar: FolderSidecarV1 = {
        schemaVersion: sidecar.schemaVersion,
        exportedAt: sidecar.exportedAt,
        folders: remappedFolders,
        items: remappedItems,
    };

    const resolvedCategoriesCount = resolvedCategories.filter((c) => c.status === 'resolved').length;
    const missingCategoriesCount = resolvedCategories.filter((c) => c.status === 'missing').length;
    const ambiguousCategoriesCount = resolvedCategories.filter((c) => c.status === 'ambiguous').length;

    const resolvedItemsCount = resolvedItems.filter((i) => i.status === 'resolved' && i.isInResolvedCategory).length;
    const dormantItemsCount = resolvedItems.filter((i) => i.status === 'resolved' && !i.isInResolvedCategory).length;
    const missingItemsCount = resolvedItems.filter((i) => i.status === 'missing').length;
    const ambiguousItemsCount = resolvedItems.filter((i) => i.status === 'ambiguous').length;

    return {
        categories: resolvedCategories,
        items: resolvedItems,
        resolvedSidecar,
        stats: {
            totalFolders: remappedFolders.length,
            totalItems: remappedItems.length,
            resolvedCategories: resolvedCategoriesCount,
            missingCategories: missingCategoriesCount,
            ambiguousCategories: ambiguousCategoriesCount,
            resolvedItems: resolvedItemsCount,
            dormantItems: dormantItemsCount,
            missingItems: missingItemsCount,
            ambiguousItems: ambiguousItemsCount,
        },
    };
};
