/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    ReadingListItemRecord,
    ResolutionCandidate,
    ResolvedReadingListItem,
    ResolverChapterNode,
    ResolverMangaNode,
} from '@/features/readingLists/ReadingLists.types.ts';
import {
    extractChapterIssue,
    normalizeIssueNumber,
    normalizeSeriesTitleBase,
    normalizeSeriesTitleStrict,
} from '@/features/readingLists/utils/issueNormalizer.ts';

export const DEFAULT_RESOLVER_BATCH_SIZE = 100;

export interface ReadingListGraphQLDataSource {
    getChaptersByIds(ids: number[]): Promise<ResolverChapterNode[]>;
    getMangasByIds(ids: number[]): Promise<ResolverMangaNode[]>;
    getAllMangas(): Promise<ResolverMangaNode[]>;
    getChaptersByMangaIds(mangaIds: number[]): Promise<ResolverChapterNode[]>;
    invalidateCatalogCache?: () => void;
}

const buildMangaTitleIndexes = (
    mangas: readonly ResolverMangaNode[],
): {
    byStrictTitle: Map<string, ResolverMangaNode[]>;
    byBaseTitle: Map<string, ResolverMangaNode[]>;
} => {
    const byStrictTitle = new Map<string, ResolverMangaNode[]>();
    const byBaseTitle = new Map<string, ResolverMangaNode[]>();

    mangas.forEach((manga) => {
        const strictKey = normalizeSeriesTitleStrict(manga.title);
        if (strictKey) {
            const existing = byStrictTitle.get(strictKey);
            if (existing) {
                existing.push(manga);
            } else {
                byStrictTitle.set(strictKey, [manga]);
            }
        }

        const baseKey = normalizeSeriesTitleBase(manga.title);
        if (baseKey) {
            const existing = byBaseTitle.get(baseKey);
            if (existing) {
                existing.push(manga);
            } else {
                byBaseTitle.set(baseKey, [manga]);
            }
        }
    });

    return { byStrictTitle, byBaseTitle };
};

const findCandidateMangasForTitle = (
    seriesTitle: string,
    byStrictTitle: Map<string, ResolverMangaNode[]>,
    byBaseTitle: Map<string, ResolverMangaNode[]>,
): ResolverMangaNode[] => {
    const strictKey = normalizeSeriesTitleStrict(seriesTitle);
    if (strictKey) {
        const strictMatches = byStrictTitle.get(strictKey);
        if (strictMatches?.length) {
            return strictMatches;
        }
    }

    const baseKey = normalizeSeriesTitleBase(seriesTitle);
    if (baseKey) {
        const baseMatches = byBaseTitle.get(baseKey);
        if (baseMatches?.length) {
            return baseMatches;
        }
    }

    return [];
};

export const resolveReadingListItems = async (
    items: readonly ReadingListItemRecord[],
    dataSource: ReadingListGraphQLDataSource,
): Promise<ResolvedReadingListItem[]> => {
    if (!items.length) {
        return [];
    }

    // Step 1: Exact ID match (batched)
    const chapterIdsToLookup = [
        ...new Set(items.map((item) => item.chapterId).filter((id): id is number => id !== null)),
    ];

    const exactChapters = chapterIdsToLookup.length ? await dataSource.getChaptersByIds(chapterIdsToLookup) : [];
    const exactChapterById = new Map<number, ResolverChapterNode>(
        exactChapters.map((chapter) => [chapter.id, chapter]),
    );

    const exactMangaIdsToLookup = [...new Set(exactChapters.map((chapter) => chapter.mangaId))];
    const exactMangas = exactMangaIdsToLookup.length ? await dataSource.getMangasByIds(exactMangaIdsToLookup) : [];
    const exactMangaById = new Map<number, ResolverMangaNode>(exactMangas.map((manga) => [manga.id, manga]));

    const resolvedByItemId = new Map<string, ResolvedReadingListItem>();
    const unresolvedItems: ReadingListItemRecord[] = [];

    items.forEach((item) => {
        if (item.chapterId !== null) {
            const chapter = exactChapterById.get(item.chapterId);
            const manga = chapter ? exactMangaById.get(chapter.mangaId) : undefined;
            if (chapter && manga) {
                resolvedByItemId.set(item.id, {
                    item,
                    status: 'resolved',
                    matchMethod: 'exact_id',
                    manga,
                    chapter,
                    candidates: [{ manga, chapter }],
                });
                return;
            }
        }

        unresolvedItems.push(item);
    });

    // Step 2: Normalized seriesTitle + issueNumber fallback (batched)
    if (unresolvedItems.length > 0) {
        const allMangas = await dataSource.getAllMangas();
        const { byStrictTitle, byBaseTitle } = buildMangaTitleIndexes(allMangas);

        const candidateMangasByItemId = new Map<string, ResolverMangaNode[]>();
        const candidateMangaIds = new Set<number>();

        unresolvedItems.forEach((item) => {
            const matchedMangas = findCandidateMangasForTitle(item.seriesTitle, byStrictTitle, byBaseTitle);
            candidateMangasByItemId.set(item.id, matchedMangas);
            matchedMangas.forEach((manga) => candidateMangaIds.add(manga.id));
        });

        const fallbackChapters =
            candidateMangaIds.size > 0 ? await dataSource.getChaptersByMangaIds([...candidateMangaIds]) : [];
        const chaptersByMangaId = new Map<number, ResolverChapterNode[]>();

        fallbackChapters.forEach((chapter) => {
            const existing = chaptersByMangaId.get(chapter.mangaId);
            if (existing) {
                existing.push(chapter);
            } else {
                chaptersByMangaId.set(chapter.mangaId, [chapter]);
            }
        });

        unresolvedItems.forEach((item) => {
            const targetIssue = normalizeIssueNumber(item.issueNumber ?? item.chapterName);
            const matchedMangas = candidateMangasByItemId.get(item.id) ?? [];

            if (!targetIssue || !matchedMangas.length) {
                resolvedByItemId.set(item.id, {
                    item,
                    status: 'missing',
                    matchMethod: 'none',
                    manga: null,
                    chapter: null,
                    candidates: [],
                });
                return;
            }

            const candidates: ResolutionCandidate[] = [];

            matchedMangas.forEach((manga) => {
                const mangaChapters = chaptersByMangaId.get(manga.id) ?? [];
                mangaChapters.forEach((chapter) => {
                    const chapterIssue = extractChapterIssue(chapter);
                    if (chapterIssue && chapterIssue.canonical === targetIssue.canonical) {
                        candidates.push({ manga, chapter });
                    }
                });
            });

            if (candidates.length === 1) {
                const [match] = candidates;
                resolvedByItemId.set(item.id, {
                    item,
                    status: 'resolved',
                    matchMethod: 'normalized_fallback',
                    manga: match.manga,
                    chapter: match.chapter,
                    candidates,
                });
                return;
            }

            if (candidates.length > 1) {
                const sortedCandidates = [...candidates].sort((a, b) => {
                    if (a.manga.inLibrary !== b.manga.inLibrary) {
                        return a.manga.inLibrary ? -1 : 1;
                    }
                    return a.manga.title.localeCompare(b.manga.title);
                });

                const inLibraryCandidates = sortedCandidates.filter((candidate) => candidate.manga.inLibrary);
                if (inLibraryCandidates.length === 1) {
                    const [match] = inLibraryCandidates;
                    resolvedByItemId.set(item.id, {
                        item,
                        status: 'resolved',
                        matchMethod: 'normalized_fallback',
                        manga: match.manga,
                        chapter: match.chapter,
                        candidates: sortedCandidates,
                    });
                    return;
                }

                resolvedByItemId.set(item.id, {
                    item,
                    status: 'ambiguous',
                    matchMethod: 'none',
                    manga: null,
                    chapter: null,
                    candidates: sortedCandidates,
                });
                return;
            }

            resolvedByItemId.set(item.id, {
                item,
                status: 'missing',
                matchMethod: 'none',
                manga: null,
                chapter: null,
                candidates: [],
            });
        });
    }

    return items.map((item) => resolvedByItemId.get(item.id)!);
};
