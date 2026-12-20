/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export interface HistorySuppressionState {
    v: 1;
    /** Entries with lastReadAt <= clearedBefore (Unix epoch seconds) are hidden. */
    clearedBefore: number;
    /** Per-chapter watermark: hidden while lastReadAt <= hiddenChapters[chapterId]. */
    hiddenChapters: Record<string, number>;
    /** Per-manga watermark: hidden while lastReadAt <= hiddenMangas[mangaId]. */
    hiddenMangas: Record<string, number>;
}

export interface HistoryEntryTimestampRef {
    id: number;
    mangaId: number;
    lastReadAt: string | number;
}

export const EMPTY_HISTORY_SUPPRESSION_STATE: HistorySuppressionState = {
    v: 1,
    clearedBefore: 0,
    hiddenChapters: {},
    hiddenMangas: {},
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const sanitizeTimestampMap = (raw: unknown): Record<string, number> => {
    if (!isRecord(raw)) {
        return {};
    }

    const result: Record<string, number> = {};
    Object.entries(raw).forEach(([key, value]) => {
        const numeric = typeof value === 'number' ? value : Number(value);
        if (Number.isFinite(numeric) && numeric > 0) {
            result[key] = Math.floor(numeric);
        }
    });
    return result;
};

export const toEpochSeconds = (value: string | number | null | undefined): number => {
    if (value === null || value === undefined) {
        return 0;
    }
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) {
        return 0;
    }
    return Math.floor(numeric);
};

export const parseHistorySuppressionState = (raw: string | null): HistorySuppressionState => {
    if (!raw) {
        return EMPTY_HISTORY_SUPPRESSION_STATE;
    }

    try {
        const parsed: unknown = JSON.parse(raw);
        if (!isRecord(parsed) || parsed.v !== 1) {
            return EMPTY_HISTORY_SUPPRESSION_STATE;
        }

        const clearedBefore = toEpochSeconds(parsed.clearedBefore as number | string | undefined);
        const hiddenChapters = sanitizeTimestampMap(parsed.hiddenChapters);
        const hiddenMangas = sanitizeTimestampMap(parsed.hiddenMangas);

        return {
            v: 1,
            clearedBefore,
            hiddenChapters,
            hiddenMangas,
        };
    } catch {
        return EMPTY_HISTORY_SUPPRESSION_STATE;
    }
};

export const serializeHistorySuppressionState = (state: HistorySuppressionState): string =>
    JSON.stringify({
        v: 1,
        clearedBefore: state.clearedBefore,
        hiddenChapters: state.hiddenChapters,
        hiddenMangas: state.hiddenMangas,
    });

export const isHistoryEntryHidden = (entry: HistoryEntryTimestampRef, state: HistorySuppressionState): boolean => {
    const readAt = toEpochSeconds(entry.lastReadAt);
    if (readAt <= 0) {
        return true;
    }

    if (state.clearedBefore > 0 && readAt <= state.clearedBefore) {
        return true;
    }

    const hiddenMangaAt = state.hiddenMangas[String(entry.mangaId)] ?? 0;
    if (hiddenMangaAt > 0 && readAt <= hiddenMangaAt) {
        return true;
    }

    const hiddenChapterAt = state.hiddenChapters[String(entry.id)] ?? 0;
    if (hiddenChapterAt > 0 && readAt <= hiddenChapterAt) {
        return true;
    }

    return false;
};

export const filterVisibleHistoryEntries = <T extends HistoryEntryTimestampRef>(
    entries: readonly T[],
    state: HistorySuppressionState,
): T[] => entries.filter((entry) => !isHistoryEntryHidden(entry, state));

export const hideHistoryChaptersInState = (
    state: HistorySuppressionState,
    entries: readonly Pick<HistoryEntryTimestampRef, 'id' | 'lastReadAt'>[],
): HistorySuppressionState => {
    if (!entries.length) {
        return state;
    }

    const nextHiddenChapters: Record<string, number> = { ...state.hiddenChapters };
    let changed = false;

    entries.forEach((entry) => {
        const readAt = toEpochSeconds(entry.lastReadAt);
        if (readAt <= 0 || (state.clearedBefore > 0 && readAt <= state.clearedBefore)) {
            return;
        }

        const key = String(entry.id);
        const current = nextHiddenChapters[key] ?? 0;
        if (readAt > current) {
            nextHiddenChapters[key] = readAt;
            changed = true;
        }
    });

    if (!changed) {
        return state;
    }

    return {
        ...state,
        hiddenChapters: nextHiddenChapters,
    };
};

export const hideHistoryMangaInState = (
    state: HistorySuppressionState,
    mangaId: number,
    maxLastReadAt: string | number,
    chapterIdsToPrune: readonly number[] = [],
): HistorySuppressionState => {
    const readAt = toEpochSeconds(maxLastReadAt);
    if (readAt <= 0) {
        return state;
    }

    const key = String(mangaId);
    const current = state.hiddenMangas[key] ?? 0;
    const nextTimestamp = Math.max(current, readAt);

    const nextHiddenChapters: Record<string, number> = { ...state.hiddenChapters };
    chapterIdsToPrune.forEach((chapterId) => {
        const chapterKey = String(chapterId);
        if ((nextHiddenChapters[chapterKey] ?? 0) <= nextTimestamp) {
            delete nextHiddenChapters[chapterKey];
        }
    });

    return {
        ...state,
        hiddenMangas: {
            ...state.hiddenMangas,
            [key]: nextTimestamp,
        },
        hiddenChapters: nextHiddenChapters,
    };
};

export const clearAllHistoryInState = (
    nowEpochSeconds: number,
    loadedEntries: readonly Pick<HistoryEntryTimestampRef, 'lastReadAt'>[] = [],
): HistorySuppressionState => {
    let maxLoaded = 0;
    loadedEntries.forEach((entry) => {
        const ts = toEpochSeconds(entry.lastReadAt);
        if (ts > maxLoaded) {
            maxLoaded = ts;
        }
    });

    return {
        v: 1,
        clearedBefore: Math.max(Math.floor(nowEpochSeconds), maxLoaded),
        hiddenChapters: {},
        hiddenMangas: {},
    };
};

/**
 * Since server history is returned sorted by lastReadAt DESC, once the oldest loaded entry
 * is at or before `clearedBefore`, all further pages are guaranteed hidden as well.
 */
export const hasReachedClearedHistoryCutoff = (
    allLoadedEntries: readonly Pick<HistoryEntryTimestampRef, 'lastReadAt'>[],
    clearedBefore: number,
): boolean => {
    if (clearedBefore <= 0 || !allLoadedEntries.length) {
        return false;
    }

    const oldest = allLoadedEntries[allLoadedEntries.length - 1];
    return toEpochSeconds(oldest.lastReadAt) <= clearedBefore;
};
