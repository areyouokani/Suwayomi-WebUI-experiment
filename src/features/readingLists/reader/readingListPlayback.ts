/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';

export const READING_LIST_ID_PARAM = 'readingListId';
export const READING_LIST_ITEM_ID_PARAM = 'readingListItemId';

export interface ReadingListReaderParams {
    listId: string;
    itemId: string;
}

export const buildReadingListReaderUrl = (
    mangaId: number,
    chapterSourceOrder: number,
    listId: string,
    itemId: string,
): string => {
    const params = new URLSearchParams({
        [READING_LIST_ID_PARAM]: listId,
        [READING_LIST_ITEM_ID_PARAM]: itemId,
    });

    return `/manga/${mangaId}/chapter/${chapterSourceOrder}?${params.toString()}`;
};

export const parseReadingListReaderParams = (search: string): ReadingListReaderParams | null => {
    const params = new URLSearchParams(search);
    const listId = params.get(READING_LIST_ID_PARAM)?.trim();
    const itemId = params.get(READING_LIST_ITEM_ID_PARAM)?.trim();

    if (!listId || !itemId) {
        return null;
    }

    return { listId, itemId };
};

export interface ReadingListPlaybackContext {
    activeIndex: number;
    totalCount: number;
    activeEntry: ResolvedReadingListItem | null;
    previousEntry: ResolvedReadingListItem | null;
    nextEntry: ResolvedReadingListItem | null;
    previousResolvedEntry: ResolvedReadingListItem | null;
    nextResolvedEntry: ResolvedReadingListItem | null;
}

const isResolvedPlayable = (entry: ResolvedReadingListItem): boolean =>
    entry.status === 'resolved' && entry.manga !== null && entry.chapter !== null;

export const computeReadingListPlaybackContext = (
    resolvedItems: readonly ResolvedReadingListItem[],
    activeItemId: string,
): ReadingListPlaybackContext => {
    const activeIndex = resolvedItems.findIndex((entry) => entry.item.id === activeItemId);
    if (activeIndex === -1) {
        return {
            activeIndex: -1,
            totalCount: resolvedItems.length,
            activeEntry: null,
            previousEntry: null,
            nextEntry: null,
            previousResolvedEntry: null,
            nextResolvedEntry: null,
        };
    }

    let previousResolvedEntry: ResolvedReadingListItem | null = null;
    for (let i = activeIndex - 1; i >= 0; i -= 1) {
        if (isResolvedPlayable(resolvedItems[i])) {
            previousResolvedEntry = resolvedItems[i];
            break;
        }
    }

    let nextResolvedEntry: ResolvedReadingListItem | null = null;
    for (let i = activeIndex + 1; i < resolvedItems.length; i += 1) {
        if (isResolvedPlayable(resolvedItems[i])) {
            nextResolvedEntry = resolvedItems[i];
            break;
        }
    }

    return {
        activeIndex,
        totalCount: resolvedItems.length,
        activeEntry: resolvedItems[activeIndex],
        previousEntry: activeIndex > 0 ? resolvedItems[activeIndex - 1] : null,
        nextEntry: activeIndex < resolvedItems.length - 1 ? resolvedItems[activeIndex + 1] : null,
        previousResolvedEntry,
        nextResolvedEntry,
    };
};

export const shouldAutoCompleteReadingListItem = ({
    activeEntry,
    currentChapterId,
    currentChapterPageCount,
    isCurrentChapterReady = true,
    currentPageIndex,
    totalPages,
    alreadyMarkedItemId,
}: {
    activeEntry: ResolvedReadingListItem | null;
    currentChapterId: number | undefined;
    currentChapterPageCount?: number;
    isCurrentChapterReady?: boolean;
    currentPageIndex: number;
    totalPages: number;
    alreadyMarkedItemId: string | null;
}): boolean => {
    if (!isCurrentChapterReady || !activeEntry || currentChapterId === undefined) {
        return false;
    }

    if (activeEntry.item.completedInList || alreadyMarkedItemId === activeEntry.item.id) {
        return false;
    }

    const expectedChapterId = activeEntry.chapter?.id ?? activeEntry.item.chapterId;
    if (expectedChapterId === null || expectedChapterId !== currentChapterId) {
        return false;
    }

    if (!Number.isFinite(totalPages) || totalPages <= 0) {
        return false;
    }

    if (
        currentChapterPageCount !== undefined &&
        currentChapterPageCount > 0 &&
        totalPages !== currentChapterPageCount
    ) {
        return false;
    }

    return currentPageIndex >= totalPages - 1;
};

export const pickResumeReadingListEntry = (
    resolvedItems: readonly ResolvedReadingListItem[],
    cursorItemId: string | null,
): ResolvedReadingListItem | null => {
    if (cursorItemId) {
        const cursorEntry = resolvedItems.find((entry) => entry.item.id === cursorItemId);
        if (cursorEntry && isResolvedPlayable(cursorEntry)) {
            return cursorEntry;
        }
    }

    const firstRemaining = resolvedItems.find((entry) => !entry.item.completedInList && isResolvedPlayable(entry));
    if (firstRemaining) {
        return firstRemaining;
    }

    return resolvedItems.find((entry) => isResolvedPlayable(entry)) ?? null;
};
