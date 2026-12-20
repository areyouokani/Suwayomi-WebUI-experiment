/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    ReadingListItemRecord,
    ResolvedReadingListItem,
    ResolverChapterNode,
    ResolverMangaNode,
} from '@/features/readingLists/ReadingLists.types.ts';
import {
    extractChapterIssue,
    normalizeIssueNumber,
    normalizeSeriesTitleStrict,
} from '@/features/readingLists/utils/issueNormalizer.ts';
import { buildRelinkItemPatch } from '@/features/readingLists/utils/relinkHelpers.ts';

export interface BulkRelinkCandidateSummary {
    manga: ResolverMangaNode;
    matchedCount: number;
    totalInGroup: number;
}

export interface UnresolvedSeriesGroup {
    seriesKey: string;
    seriesTitle: string;
    entries: ResolvedReadingListItem[];
    ambiguousCount: number;
    missingCount: number;
    suggestedMangas: BulkRelinkCandidateSummary[];
}

export interface BulkRelinkMatchItem {
    item: ReadingListItemRecord;
    chapter: ResolverChapterNode;
}

export interface BulkRelinkMatchResult {
    matched: BulkRelinkMatchItem[];
    unmatched: ReadingListItemRecord[];
}

export interface BulkRelinkPatchEntry {
    itemId: string;
    patch: ReturnType<typeof buildRelinkItemPatch>;
}

const getSeriesGroupKey = (seriesTitle: string): string =>
    normalizeSeriesTitleStrict(seriesTitle) || seriesTitle.trim().toLowerCase();

/**
 * Groups unresolved (ambiguous + missing) items by normalized series title and summarizes
 * candidate mangas/sources that already matched one or more items in each group.
 */
export const groupUnresolvedBySeries = (entries: readonly ResolvedReadingListItem[]): UnresolvedSeriesGroup[] => {
    const groupsByKey = new Map<
        string,
        {
            seriesKey: string;
            seriesTitle: string;
            entries: ResolvedReadingListItem[];
            ambiguousCount: number;
            missingCount: number;
            mangaHitItemIds: Map<number, { manga: ResolverMangaNode; itemIds: Set<string> }>;
        }
    >();

    entries.forEach((entry) => {
        if (entry.status === 'resolved') {
            return;
        }

        const seriesKey = getSeriesGroupKey(entry.item.seriesTitle);
        let group = groupsByKey.get(seriesKey);
        if (!group) {
            group = {
                seriesKey,
                seriesTitle: entry.item.seriesTitle,
                entries: [],
                ambiguousCount: 0,
                missingCount: 0,
                mangaHitItemIds: new Map(),
            };
            groupsByKey.set(seriesKey, group);
        }

        group.entries.push(entry);
        if (entry.status === 'ambiguous') {
            group.ambiguousCount += 1;
        } else {
            group.missingCount += 1;
        }

        entry.candidates.forEach((candidate) => {
            const existing = group!.mangaHitItemIds.get(candidate.manga.id);
            if (existing) {
                existing.itemIds.add(entry.item.id);
            } else {
                group!.mangaHitItemIds.set(candidate.manga.id, {
                    manga: candidate.manga,
                    itemIds: new Set([entry.item.id]),
                });
            }
        });
    });

    return [...groupsByKey.values()]
        .map((group) => {
            const suggestedMangas: BulkRelinkCandidateSummary[] = [...group.mangaHitItemIds.values()]
                .map(({ manga, itemIds }) => ({
                    manga,
                    matchedCount: itemIds.size,
                    totalInGroup: group.entries.length,
                }))
                .sort((a, b) => {
                    if (a.manga.inLibrary !== b.manga.inLibrary) {
                        return a.manga.inLibrary ? -1 : 1;
                    }
                    if (a.matchedCount !== b.matchedCount) {
                        return b.matchedCount - a.matchedCount;
                    }
                    return a.manga.title.localeCompare(b.manga.title);
                });

            return {
                seriesKey: group.seriesKey,
                seriesTitle: group.seriesTitle,
                entries: group.entries,
                ambiguousCount: group.ambiguousCount,
                missingCount: group.missingCount,
                suggestedMangas,
            };
        })
        .sort((a, b) => b.entries.length - a.entries.length || a.seriesTitle.localeCompare(b.seriesTitle));
};

/**
 * Matches a batch of reading list items to chapters from a single target manga by canonical
 * issue number (preferring the first chapter in sourceOrder when scanlators duplicate a number,
 * or exact scanlator match if the item already stored a scanlator).
 */
export const matchItemsToTargetManga = (
    items: readonly ReadingListItemRecord[],
    targetChapters: readonly ResolverChapterNode[],
): BulkRelinkMatchResult => {
    const chaptersByCanonicalIssue = new Map<string, ResolverChapterNode[]>();
    const sortedChapters = [...targetChapters].sort((a, b) => a.sourceOrder - b.sourceOrder);

    sortedChapters.forEach((chapter) => {
        const extracted = extractChapterIssue(chapter);
        if (!extracted) {
            return;
        }

        const bucket = chaptersByCanonicalIssue.get(extracted.canonical);
        if (bucket) {
            bucket.push(chapter);
        } else {
            chaptersByCanonicalIssue.set(extracted.canonical, [chapter]);
        }
    });

    const matched: BulkRelinkMatchItem[] = [];
    const unmatched: ReadingListItemRecord[] = [];

    items.forEach((item) => {
        const targetIssue = normalizeIssueNumber(item.issueNumber ?? item.chapterName);
        if (!targetIssue) {
            unmatched.push(item);
            return;
        }

        const candidates = chaptersByCanonicalIssue.get(targetIssue.canonical);
        if (!candidates?.length) {
            unmatched.push(item);
            return;
        }

        const itemScanlator = item.scanlator?.trim().toLowerCase();
        const scanlatorMatch = itemScanlator
            ? candidates.find((ch) => ch.scanlator?.trim().toLowerCase() === itemScanlator)
            : undefined;

        matched.push({
            item,
            chapter: scanlatorMatch ?? candidates[0],
        });
    });

    return { matched, unmatched };
};

export const buildBulkRelinkPatches = (
    matches: readonly BulkRelinkMatchItem[],
    manga: ResolverMangaNode,
): BulkRelinkPatchEntry[] =>
    matches.map(({ item, chapter }) => ({
        itemId: item.id,
        patch: buildRelinkItemPatch(manga, chapter),
    }));

/**
 * Finds other unresolved items in the reading list that share the same normalized series title
 * as `sourceEntry` (excluding `sourceEntry` itself).
 */
export const findSiblingUnresolvedItems = (
    allEntries: readonly ResolvedReadingListItem[],
    sourceEntry: ResolvedReadingListItem,
): ResolvedReadingListItem[] => {
    const targetKey = getSeriesGroupKey(sourceEntry.item.seriesTitle);
    return allEntries.filter(
        (entry) =>
            entry.item.id !== sourceEntry.item.id &&
            entry.status !== 'resolved' &&
            getSeriesGroupKey(entry.item.seriesTitle) === targetKey,
    );
};
