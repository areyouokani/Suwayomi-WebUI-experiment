/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export const MAX_PASTE_RANGE_EXPANSION = 200;

export interface ParsedPasteEntry {
    lineNumber: number;
    rawLine: string;
    seriesTitle: string;
    issueNumber: string | null;
    notes: string | null;
}

export interface UnparsedPasteLine {
    lineNumber: number;
    rawLine: string;
    reason: string;
}

export interface PasteParseResult {
    entries: ParsedPasteEntry[];
    unparsedLines: UnparsedPasteLine[];
}

const HEADING_REGEX = /^#{1,6}\s+/;
const HORIZONTAL_RULE_REGEX = /^[-*_]{3,}$/;
const COMMENT_REGEX = /^\/\//;
const CHECKBOX_PREFIX_REGEX = /^[-*+]\s+\[[ xX]\]\s+/;
const BULLET_PREFIX_REGEX = /^[-*+]\s+/;
const NUMBERED_PREFIX_REGEX = /^\d+[.)]\s+/;
const MARKDOWN_LINK_REGEX = /\[([^\]]+)\]\([^)]+\)/g;
const BOLD_ASTERISK_REGEX = /\*\*([^*]+)\*\*/g;
const BOLD_UNDERSCORE_REGEX = /__([^_]+)__/g;
const NOTE_SEPARATOR_REGEX = /\s+(?:—|–|-|\||\/\/)\s+/;

const RANGE_ISSUE_REGEX =
    /^(.*?)\s+(?:(annual|special)\s+)?(?:#|no\.?|num(?:ber)?\.?|issue|iss\.?|ch(?:apter)?\.?)?\s*(\d+)\s*[-–—]\s*#?(\d+)$/i;
const COMMA_ISSUE_LIST_REGEX =
    /^(.*?)\s+(?:(annual|special)\s+)?(?:#|no\.?|num(?:ber)?\.?|issue|iss\.?|ch(?:apter)?\.?)\s*(\d+(?:\.\d+)?(?:\s*,\s*#?\d+(?:\.\d+)?)+)$/i;
const QUALIFIED_SINGLE_ISSUE_REGEX = /^(.*?)\s+(annual|special)\s*(?:#|no\.?)?\s*(\d+(?:\.\d+)?)$/i;
const ONESHOT_REGEX = /^(.*?)\s+(one[\s-]?shot|oneshot)$/i;
const MARKED_SINGLE_ISSUE_REGEX =
    /^(.*?)\s+(?:#|no\.?|num(?:ber)?\.?|issue|iss\.?|ch(?:apter)?\.?|ep(?:isode)?\.?|pt\.?|part)\s*(\d+(?:\.\d+)?|\.\d+)$/i;
const BARE_SINGLE_ISSUE_REGEX = /^(.*?)\s+(\d+(?:\.\d+)?|\.\d+)$/;

const ISSUE_SPEC_ONLY_REGEX =
    /^(?:(?:annual|special)\s*)?(?:#|no\.?|issue|iss\.?|ch(?:apter)?\.?)?\s*(?:\d+(?:\.\d+)?(?:\s*[-–—]\s*#?\d+)?|\.\d+)|^(?:one[\s-]?shot|oneshot)$/i;
const HAS_ISSUE_TOKEN_REGEX = /(?:#|\b(?:issue|iss\.?|ch(?:apter)?\.?|annual|special|one[\s-]?shot)\b)/i;

const capitalizeWord = (word: string): string =>
    word.length ? `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}` : word;

const cleanLine = (rawLine: string): string =>
    rawLine
        .trim()
        .replace(CHECKBOX_PREFIX_REGEX, '')
        .replace(BULLET_PREFIX_REGEX, '')
        .replace(NUMBERED_PREFIX_REGEX, '')
        .replaceAll(MARKDOWN_LINK_REGEX, '$1')
        .replaceAll(BOLD_ASTERISK_REGEX, '$1')
        .replaceAll(BOLD_UNDERSCORE_REGEX, '$1')
        .trim();

const formatIssueWithQualifier = (qualifier: string | undefined, numText: string): string => {
    const cleanedNum = numText.replace(/^#/, '').trim();
    if (!qualifier) {
        return cleanedNum;
    }

    return `${capitalizeWord(qualifier)} ${cleanedNum}`;
};

const expandIssueSpec = (
    seriesTitle: string,
    issueSpec: string,
    notes: string | null,
    lineNumber: number,
    rawLine: string,
    maxRangeExpansion: number,
): { entries: ParsedPasteEntry[]; error?: string } => {
    const trimmedTitle = seriesTitle.trim();
    const trimmedSpec = issueSpec.trim();

    if (!trimmedTitle) {
        return { entries: [], error: 'Missing series title' };
    }

    if (!trimmedSpec) {
        return { entries: [], error: 'Missing issue number' };
    }

    const combined = `${trimmedTitle} ${trimmedSpec}`;

    const rangeMatch = RANGE_ISSUE_REGEX.exec(combined);
    if (rangeMatch) {
        const [, matchedTitle, qualifier, startStr, endStr] = rangeMatch;
        const start = Number(startStr);
        const end = Number(endStr);

        if (end < start) {
            return { entries: [], error: `Invalid descending issue range ${startStr}-${endStr}` };
        }

        const span = end - start + 1;
        if (span > maxRangeExpansion) {
            return {
                entries: [],
                error: `Issue range ${startStr}-${endStr} (${span} entries) exceeds max limit of ${maxRangeExpansion}`,
            };
        }

        const entries: ParsedPasteEntry[] = [];
        for (let num = start; num <= end; num += 1) {
            entries.push({
                lineNumber,
                rawLine,
                seriesTitle: matchedTitle.trim(),
                issueNumber: formatIssueWithQualifier(qualifier, String(num)),
                notes,
            });
        }
        return { entries };
    }

    if (/^(?:one[\s-]?shot|oneshot)$/i.test(trimmedSpec)) {
        return {
            entries: [
                {
                    lineNumber,
                    rawLine,
                    seriesTitle: trimmedTitle,
                    issueNumber: 'One-Shot',
                    notes,
                },
            ],
        };
    }

    const normalizedSingle = trimmedSpec.replace(/^(?:#|no\.?|issue|iss\.?|ch(?:apter)?\.?)\s*/i, '').trim();
    return {
        entries: [
            {
                lineNumber,
                rawLine,
                seriesTitle: trimmedTitle,
                issueNumber: normalizedSingle || null,
                notes,
            },
        ],
    };
};

const tryParseDelimitedRow = (
    cleaned: string,
    lineNumber: number,
    rawLine: string,
    maxRangeExpansion: number,
): { matched: true; entries: ParsedPasteEntry[]; error?: string } | { matched: false } => {
    if (cleaned.includes('\t')) {
        const parts = cleaned.split('\t').map((part) => part.trim());
        if (parts.length >= 2 && parts[0] && parts[1]) {
            const notes = parts.slice(2).filter(Boolean).join(' — ') || null;
            const expanded = expandIssueSpec(parts[0], parts[1], notes, lineNumber, rawLine, maxRangeExpansion);
            return { matched: true, ...expanded };
        }
    }

    if (cleaned.includes(',')) {
        const parts = cleaned.split(',').map((part) => part.trim());
        if (
            parts.length >= 2 &&
            parts[0] &&
            parts[1] &&
            !HAS_ISSUE_TOKEN_REGEX.test(parts[0]) &&
            ISSUE_SPEC_ONLY_REGEX.test(parts[1])
        ) {
            const notes = parts.slice(2).filter(Boolean).join(', ') || null;
            const expanded = expandIssueSpec(parts[0], parts[1], notes, lineNumber, rawLine, maxRangeExpansion);
            return { matched: true, ...expanded };
        }
    }

    return { matched: false };
};

const parseSingleLine = (
    cleaned: string,
    lineNumber: number,
    rawLine: string,
    maxRangeExpansion: number,
): { entries: ParsedPasteEntry[]; error?: string } => {
    const delimited = tryParseDelimitedRow(cleaned, lineNumber, rawLine, maxRangeExpansion);
    if (delimited.matched) {
        return { entries: delimited.entries, error: delimited.error };
    }

    const noteSplitMatch = NOTE_SEPARATOR_REGEX.exec(cleaned);
    const body = noteSplitMatch ? cleaned.slice(0, noteSplitMatch.index).trim() : cleaned;
    const notes = noteSplitMatch ? cleaned.slice(noteSplitMatch.index + noteSplitMatch[0].length).trim() || null : null;

    if (!body) {
        return { entries: [], error: 'Line has no series or issue information' };
    }

    const rangeMatch = RANGE_ISSUE_REGEX.exec(body);
    if (rangeMatch) {
        const [, titlePart, qualifier, startStr, endStr] = rangeMatch;
        const start = Number(startStr);
        const end = Number(endStr);

        if (!titlePart.trim()) {
            return { entries: [], error: 'Missing series title before issue range' };
        }

        if (end < start) {
            return { entries: [], error: `Invalid descending issue range ${startStr}-${endStr}` };
        }

        const span = end - start + 1;
        if (span > maxRangeExpansion) {
            return {
                entries: [],
                error: `Issue range ${startStr}-${endStr} (${span} entries) exceeds max limit of ${maxRangeExpansion}`,
            };
        }

        const entries: ParsedPasteEntry[] = [];
        for (let num = start; num <= end; num += 1) {
            entries.push({
                lineNumber,
                rawLine,
                seriesTitle: titlePart.trim(),
                issueNumber: formatIssueWithQualifier(qualifier, String(num)),
                notes,
            });
        }
        return { entries };
    }

    const commaListMatch = COMMA_ISSUE_LIST_REGEX.exec(body);
    if (commaListMatch) {
        const [, titlePart, qualifier, listPart] = commaListMatch;
        if (!titlePart.trim()) {
            return { entries: [], error: 'Missing series title before issue list' };
        }

        const tokens = listPart
            .split(',')
            .map((token) => token.trim())
            .filter(Boolean);

        return {
            entries: tokens.map((token) => ({
                lineNumber,
                rawLine,
                seriesTitle: titlePart.trim(),
                issueNumber: formatIssueWithQualifier(qualifier, token),
                notes,
            })),
        };
    }

    const qualifiedMatch = QUALIFIED_SINGLE_ISSUE_REGEX.exec(body);
    if (qualifiedMatch) {
        const [, titlePart, qualifier, numStr] = qualifiedMatch;
        if (!titlePart.trim()) {
            return { entries: [], error: 'Missing series title' };
        }

        return {
            entries: [
                {
                    lineNumber,
                    rawLine,
                    seriesTitle: titlePart.trim(),
                    issueNumber: formatIssueWithQualifier(qualifier, numStr),
                    notes,
                },
            ],
        };
    }

    const oneshotMatch = ONESHOT_REGEX.exec(body);
    if (oneshotMatch) {
        const [, titlePart] = oneshotMatch;
        if (!titlePart.trim()) {
            return { entries: [], error: 'Missing series title' };
        }

        return {
            entries: [
                {
                    lineNumber,
                    rawLine,
                    seriesTitle: titlePart.trim(),
                    issueNumber: 'One-Shot',
                    notes,
                },
            ],
        };
    }

    const markedMatch = MARKED_SINGLE_ISSUE_REGEX.exec(body);
    if (markedMatch) {
        const [, titlePart, numStr] = markedMatch;
        if (!titlePart.trim()) {
            return { entries: [], error: 'Missing series title' };
        }

        return {
            entries: [
                {
                    lineNumber,
                    rawLine,
                    seriesTitle: titlePart.trim(),
                    issueNumber: numStr.trim(),
                    notes,
                },
            ],
        };
    }

    const bareMatch = BARE_SINGLE_ISSUE_REGEX.exec(body);
    if (bareMatch) {
        const [, titlePart, numStr] = bareMatch;
        if (!titlePart.trim()) {
            return { entries: [], error: 'Missing series title' };
        }

        return {
            entries: [
                {
                    lineNumber,
                    rawLine,
                    seriesTitle: titlePart.trim(),
                    issueNumber: numStr.trim(),
                    notes,
                },
            ],
        };
    }

    return {
        entries: [],
        error: 'Could not detect an issue or chapter number',
    };
};

export const parseReadingOrderText = (
    rawText: string,
    options: { maxRangeExpansion?: number } = {},
): PasteParseResult => {
    const maxRangeExpansion = options.maxRangeExpansion ?? MAX_PASTE_RANGE_EXPANSION;
    const entries: ParsedPasteEntry[] = [];
    const unparsedLines: UnparsedPasteLine[] = [];

    const lines = rawText.split(/\r?\n/);

    lines.forEach((rawLine, index) => {
        const lineNumber = index + 1;
        const trimmed = rawLine.trim();

        if (
            !trimmed ||
            HEADING_REGEX.test(trimmed) ||
            HORIZONTAL_RULE_REGEX.test(trimmed) ||
            COMMENT_REGEX.test(trimmed)
        ) {
            return;
        }

        const cleaned = cleanLine(trimmed);
        if (!cleaned) {
            return;
        }

        const result = parseSingleLine(cleaned, lineNumber, rawLine, maxRangeExpansion);
        if (result.error) {
            unparsedLines.push({
                lineNumber,
                rawLine,
                reason: result.error,
            });
            return;
        }

        entries.push(...result.entries);
    });

    return { entries, unparsedLines };
};
