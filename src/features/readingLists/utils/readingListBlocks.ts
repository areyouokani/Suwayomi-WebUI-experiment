/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';
import { normalizeSeriesTitleStrict } from '@/features/readingLists/utils/issueNormalizer.ts';

export type ReadingListViewMode = 'grouped' | 'flat';

export const READING_LIST_VIEW_MODE_STORAGE_KEY = 'reading-list-detail-view-mode';

export const normalizeReadingListViewMode = (raw: unknown): ReadingListViewMode =>
    raw === 'flat' ? 'flat' : 'grouped';

export interface ReadingListSeriesBlock {
    /** Stable key derived from the first item ID in the block. */
    id: string;
    seriesTitle: string;
    normalizedSeriesKey: string;
    mangaId: number | null;
    sourceId: string | null;
    sourceName: string | null;
    thumbnailUrl: string | null;
    entries: ResolvedReadingListItem[];
    itemIds: string[];
    startOrderNumber: number;
    endOrderNumber: number;
    issueRangeLabel: string | null;
    completedCount: number;
    resolvedCount: number;
    ambiguousCount: number;
    missingCount: number;
    notInLibraryCount: number;
    containsCursor: boolean;
    /** True when the immediately preceding block is the same series and was explicitly split here. */
    canMergeWithPrevious: boolean;
}

const getNormalizedTitleKey = (entry: ResolvedReadingListItem): string => {
    const title = entry.manga?.title ?? entry.item.seriesTitle;
    return normalizeSeriesTitleStrict(title) || title.trim().toLowerCase();
};

const getEffectiveMangaId = (entry: ResolvedReadingListItem): number | null => entry.manga?.id ?? entry.item.mangaId;

export const entriesBelongToSameSeries = (a: ResolvedReadingListItem, b: ResolvedReadingListItem): boolean => {
    const mangaA = getEffectiveMangaId(a);
    const mangaB = getEffectiveMangaId(b);

    if (mangaA !== null && mangaB !== null) {
        return mangaA === mangaB;
    }

    return getNormalizedTitleKey(a) === getNormalizedTitleKey(b);
};

const getEntryIssueDisplay = (entry: ResolvedReadingListItem): string | null => {
    if (entry.item.issueNumber?.trim()) {
        return entry.item.issueNumber.trim();
    }

    if (entry.chapter && entry.chapter.chapterNumber >= 0) {
        return String(entry.chapter.chapterNumber);
    }

    return null;
};

const formatIssueRangeLabel = (entries: readonly ResolvedReadingListItem[]): string | null => {
    if (!entries.length) {
        return null;
    }

    const firstIssue = getEntryIssueDisplay(entries[0]);
    if (entries.length === 1) {
        return firstIssue ? `#${firstIssue}` : null;
    }

    const lastIssue = getEntryIssueDisplay(entries[entries.length - 1]);
    if (firstIssue && lastIssue) {
        return firstIssue === lastIssue ? `#${firstIssue}` : `#${firstIssue} – #${lastIssue}`;
    }

    if (firstIssue) {
        return `#${firstIssue}+`;
    }

    return null;
};

/**
 * Groups consecutive reading list entries from the same series into collapsible, draggable blocks.
 * Any item ID in `splitBeforeItemIds` forces a new block boundary before that item.
 */
export const buildReadingListBlocks = (
    entries: readonly ResolvedReadingListItem[],
    options: {
        orderIndexByItemId?: ReadonlyMap<string, number>;
        cursorItemId?: string | null;
        splitBeforeItemIds?: ReadonlySet<string>;
    } = {},
): ReadingListSeriesBlock[] => {
    if (!entries.length) {
        return [];
    }

    const { orderIndexByItemId, cursorItemId = null, splitBeforeItemIds } = options;

    interface MutableRun {
        entries: ResolvedReadingListItem[];
        canMergeWithPrevious: boolean;
    }

    const runs: MutableRun[] = [];

    entries.forEach((entry) => {
        const currentRun = runs[runs.length - 1];
        const prevEntry = currentRun ? currentRun.entries[currentRun.entries.length - 1] : null;
        const sameSeriesAsPrev = prevEntry ? entriesBelongToSameSeries(prevEntry, entry) : false;
        const forcedSplit = Boolean(splitBeforeItemIds?.has(entry.item.id));

        if (currentRun && sameSeriesAsPrev && !forcedSplit) {
            currentRun.entries.push(entry);
        } else {
            runs.push({
                entries: [entry],
                canMergeWithPrevious: Boolean(currentRun && sameSeriesAsPrev && forcedSplit),
            });
        }
    });

    return runs.map((run, runIndex) => {
        const [first] = run.entries;
        const last = run.entries[run.entries.length - 1];
        const firstResolvedWithManga = run.entries.find((e) => e.manga !== null) ?? null;
        const firstWithThumbnail = run.entries.find((e) => e.manga?.thumbnailUrl || e.item.thumbnailUrl) ?? null;
        const mangaId = firstResolvedWithManga?.manga?.id ?? first.item.mangaId ?? null;

        let completedCount = 0;
        let resolvedCount = 0;
        let ambiguousCount = 0;
        let missingCount = 0;
        let notInLibraryCount = 0;
        let containsCursor = false;

        run.entries.forEach((entry) => {
            if (entry.item.completedInList) {
                completedCount += 1;
            }
            if (entry.status === 'resolved') {
                resolvedCount += 1;
                if (entry.manga && !entry.manga.inLibrary) {
                    notInLibraryCount += 1;
                }
            } else if (entry.status === 'ambiguous') {
                ambiguousCount += 1;
            } else {
                missingCount += 1;
            }
            if (cursorItemId && entry.item.id === cursorItemId) {
                containsCursor = true;
            }
        });

        const startOrderNumber = orderIndexByItemId?.get(first.item.id) ?? runIndex + 1;
        const endOrderNumber = orderIndexByItemId?.get(last.item.id) ?? startOrderNumber + run.entries.length - 1;

        return {
            id: first.item.id,
            seriesTitle: firstResolvedWithManga?.manga?.title ?? first.item.seriesTitle,
            normalizedSeriesKey: getNormalizedTitleKey(first),
            mangaId,
            sourceId: firstResolvedWithManga?.manga?.sourceId ?? null,
            sourceName: firstResolvedWithManga?.manga?.sourceName ?? null,
            thumbnailUrl: firstWithThumbnail?.manga?.thumbnailUrl ?? firstWithThumbnail?.item.thumbnailUrl ?? null,
            entries: run.entries,
            itemIds: run.entries.map((entry) => entry.item.id),
            startOrderNumber,
            endOrderNumber,
            issueRangeLabel: formatIssueRangeLabel(run.entries),
            completedCount,
            resolvedCount,
            ambiguousCount,
            missingCount,
            notInLibraryCount,
            containsCursor,
            canMergeWithPrevious: run.canMergeWithPrevious,
        };
    });
};

/**
 * Given a list of contiguous blocks, computes the exact flat insertion index into the
 * remaining items (after removing the moving block's items) so that moving block
 * `fromBlockIndex` to `toBlockIndex` produces the exact expected block ordering.
 */
export const computeBlockMoveTargetIndex = (
    blocks: readonly ReadingListSeriesBlock[],
    fromBlockIndex: number,
    toBlockIndex: number,
): number | null => {
    if (
        fromBlockIndex < 0 ||
        fromBlockIndex >= blocks.length ||
        toBlockIndex < 0 ||
        toBlockIndex >= blocks.length ||
        fromBlockIndex === toBlockIndex
    ) {
        return null;
    }

    const remainingBlocks = blocks.filter((_, idx) => idx !== fromBlockIndex);
    let targetIndex = 0;
    for (let i = 0; i < toBlockIndex; i += 1) {
        targetIndex += remainingBlocks[i].entries.length;
    }

    return targetIndex;
};
