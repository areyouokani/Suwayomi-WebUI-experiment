/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    ChapterIdInfo,
    ChapterNameInfo,
    ChapterNumberInfo,
    ChapterReadInfo,
    ChapterScanlatorInfo,
    ChapterSourceOrderInfo,
} from '@/features/chapter/Chapter.types.ts';

export interface ParsedSplitChapterTitle {
    baseTitle: string;
    partNumber: number;
    partLabel: string;
}

export interface ChapterDisplayEntry<T> {
    key: string;
    isCombined: boolean;
    title: string;
    primaryChapter: T;
    parts: T[];
    minChapterNumber: number;
    maxChapterNumber: number;
}

const BRACKETED_PART_REGEX =
    /^(.+?)\s*[([](?:part|pt\.?)\s*(\d+|[ivx]+)(?:\s*(?:of|\/)\s*(?:\d+|[ivx]+))?\s*[)\]]\s*$/i;
const DELIMITED_PART_REGEX =
    /^(.+?)(?:\s*[-–—:,]\s*|\s+)(?:part|pt\.?)\s*(\d+|[ivx]+)(?:\s*(?:of|\/)\s*(?:\d+|[ivx]+))?\s*$/i;

const ROMAN_NUMERALS: Record<string, number> = {
    i: 1,
    ii: 2,
    iii: 3,
    iv: 4,
    v: 5,
    vi: 6,
    vii: 7,
    viii: 8,
    ix: 9,
    x: 10,
};

const parsePartNumber = (raw: string): number | null => {
    if (/^\d+$/.test(raw)) {
        const parsed = Number(raw);
        return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
    }

    return ROMAN_NUMERALS[raw.toLowerCase()] ?? null;
};

export const parseSplitChapterTitle = (name: string): ParsedSplitChapterTitle | null => {
    const trimmed = name.trim();
    if (!trimmed) {
        return null;
    }

    const match = BRACKETED_PART_REGEX.exec(trimmed) ?? DELIMITED_PART_REGEX.exec(trimmed);
    if (!match) {
        return null;
    }

    const [, rawBaseTitle, partLabel] = match;
    const baseTitle = rawBaseTitle
        .trim()
        .replace(/[-–—:,]+\s*$/, '')
        .trim();
    if (!baseTitle) {
        return null;
    }

    const partNumber = parsePartNumber(partLabel);
    if (partNumber === null) {
        return null;
    }

    return {
        baseTitle,
        partNumber,
        partLabel,
    };
};

type SplitChapterCandidate = ChapterIdInfo &
    ChapterNameInfo &
    ChapterNumberInfo &
    ChapterReadInfo &
    ChapterScanlatorInfo &
    ChapterSourceOrderInfo;

const buildGroupKey = (chapter: SplitChapterCandidate, parsed: ParsedSplitChapterTitle): string => {
    const normalizedScanlator = (chapter.scanlator ?? '').trim().toLowerCase();
    const normalizedTitle = parsed.baseTitle.toLowerCase().replaceAll(/\s+/g, ' ');
    return `${normalizedScanlator}::${normalizedTitle}`;
};

export const groupSplitChapters = <T extends SplitChapterCandidate>(
    chapters: readonly T[],
    enabled: boolean,
): ChapterDisplayEntry<T>[] => {
    if (!enabled) {
        return chapters.map((chapter) => ({
            key: `single:${chapter.id}`,
            isCombined: false,
            title: chapter.name,
            primaryChapter: chapter,
            parts: [chapter],
            minChapterNumber: chapter.chapterNumber,
            maxChapterNumber: chapter.chapterNumber,
        }));
    }

    const groups = new Map<string, { chapter: T; parsed: ParsedSplitChapterTitle }[]>();
    const parsedById = new Map<number, { groupKey: string; parsed: ParsedSplitChapterTitle }>();

    chapters.forEach((chapter) => {
        const parsed = parseSplitChapterTitle(chapter.name);
        if (!parsed) {
            return;
        }
        const groupKey = buildGroupKey(chapter, parsed);
        parsedById.set(chapter.id, { groupKey, parsed });
        const existing = groups.get(groupKey) ?? [];
        existing.push({ chapter, parsed });
        groups.set(groupKey, existing);
    });

    const combinableKeys = new Set<string>();
    groups.forEach((members, groupKey) => {
        if (members.length < 2) {
            return;
        }
        const distinctPartNumbers = new Set(members.map((member) => member.parsed.partNumber));
        if (distinctPartNumbers.size === members.length) {
            combinableKeys.add(groupKey);
        }
    });

    const emittedGroups = new Set<string>();
    const entries: ChapterDisplayEntry<T>[] = [];

    chapters.forEach((chapter) => {
        const info = parsedById.get(chapter.id);
        if (!info || !combinableKeys.has(info.groupKey)) {
            entries.push({
                key: `single:${chapter.id}`,
                isCombined: false,
                title: chapter.name,
                primaryChapter: chapter,
                parts: [chapter],
                minChapterNumber: chapter.chapterNumber,
                maxChapterNumber: chapter.chapterNumber,
            });
            return;
        }

        if (emittedGroups.has(info.groupKey)) {
            return;
        }
        emittedGroups.add(info.groupKey);

        const sortedMembers = [...(groups.get(info.groupKey) ?? [])].sort(
            (a, b) => a.parsed.partNumber - b.parsed.partNumber || a.chapter.sourceOrder - b.chapter.sourceOrder,
        );
        const sortedChapters = sortedMembers.map((member) => member.chapter);
        const primaryChapter = sortedChapters.find((item) => !item.isRead) ?? sortedChapters[0];
        const minChapterNumber = Math.min(...sortedChapters.map((item) => item.chapterNumber));
        const maxChapterNumber = Math.max(...sortedChapters.map((item) => item.chapterNumber));

        entries.push({
            key: `combined:${sortedChapters[0].id}`,
            isCombined: true,
            title: sortedMembers[0].parsed.baseTitle,
            primaryChapter,
            parts: sortedChapters,
            minChapterNumber,
            maxChapterNumber,
        });
    });

    return entries;
};

export const getCombinedEntryMissingGap = (
    index: number,
    isSortDesc: boolean,
    entries: readonly Pick<ChapterDisplayEntry<unknown>, 'minChapterNumber' | 'maxChapterNumber'>[],
): number => {
    const previous = entries[isSortDesc ? index + 1 : index - 1];
    if (!previous) {
        return 0;
    }

    const currentNum = Math.floor(entries[index].minChapterNumber);
    const prevNum = Math.floor(previous.maxChapterNumber);
    if (currentNum <= 0 || prevNum <= 0) {
        return 0;
    }

    return Math.max(0, currentNum - prevNum - 1);
};
