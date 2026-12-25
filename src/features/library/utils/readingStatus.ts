/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export enum SeriesReadingStatus {
    UNREAD = 'UNREAD',
    IN_PROGRESS = 'IN_PROGRESS',
    FINISHED = 'FINISHED',
    ABANDONED = 'ABANDONED',
}

export const SERIES_READING_STATUSES: readonly SeriesReadingStatus[] = [
    SeriesReadingStatus.UNREAD,
    SeriesReadingStatus.IN_PROGRESS,
    SeriesReadingStatus.FINISHED,
    SeriesReadingStatus.ABANDONED,
];

export const MANGA_ABANDONED_META_KEY = 'webUI_isAbandoned';

export const isMangaAbandoned = (meta?: readonly { key: string; value: string }[] | null): boolean =>
    Boolean(meta?.some((entry) => entry.key === MANGA_ABANDONED_META_KEY && entry.value === 'true'));

export const computeSeriesReadingStatus = ({
    totalChapters,
    unreadCount,
    isAbandoned = false,
}: {
    totalChapters?: number | null;
    unreadCount?: number | null;
    isAbandoned?: boolean;
}): SeriesReadingStatus | null => {
    if (isAbandoned) {
        return SeriesReadingStatus.ABANDONED;
    }

    if (totalChapters == null || unreadCount == null) {
        return null;
    }

    const total = Math.max(0, totalChapters);
    const unread = Math.max(0, unreadCount);

    if (total === 0) {
        return SeriesReadingStatus.UNREAD;
    }

    if (unread === 0) {
        return SeriesReadingStatus.FINISHED;
    }

    if (unread >= total) {
        return SeriesReadingStatus.UNREAD;
    }

    return SeriesReadingStatus.IN_PROGRESS;
};

export const getMangaReadingStatus = (manga: {
    chapters?: { totalCount?: number | null } | null;
    unreadCount?: number | null;
    meta?: readonly { key: string; value: string }[] | null;
}): SeriesReadingStatus | null =>
    computeSeriesReadingStatus({
        totalChapters: manga.chapters?.totalCount,
        unreadCount: manga.unreadCount,
        isAbandoned: isMangaAbandoned(manga.meta),
    });

export const matchesReadingStatusFilter = (
    filters: Partial<Record<SeriesReadingStatus, boolean | null | undefined>>,
    status: SeriesReadingStatus | null,
): boolean => {
    const entries = Object.entries(filters);
    const included = entries.filter(([, state]) => state === true);
    const excluded = entries.filter(([, state]) => state === false);

    if (included.length > 0 && (status === null || !included.some(([key]) => key === status))) {
        return false;
    }

    if (status !== null && excluded.some(([key]) => key === status)) {
        return false;
    }

    return true;
};

export const isReadingStatusFilterActive = (
    filters?: Partial<Record<SeriesReadingStatus, boolean | null | undefined>> | null,
): boolean => Object.values(filters ?? {}).some((state) => state != null);
