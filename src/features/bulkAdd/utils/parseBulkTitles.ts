/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { enhancedCleanup } from '@/base/utils/Strings.ts';

export interface ParsedBulkTitle {
    lineNumber: number;
    rawLine: string;
    title: string;
    normalizedTitle: string;
}

export interface BulkTitleParseResult {
    titles: ParsedBulkTitle[];
    duplicateCount: number;
    skippedLines: number;
}

export interface ParseBulkTitlesOptions {
    stripIssueNumbers?: boolean;
}

const HEADING_REGEX = /^#{1,6}\s+/;
const HORIZONTAL_RULE_REGEX = /^[-*_]{3,}$/;
const COMMENT_REGEX = /^\/\//;
const CHECKBOX_PREFIX_REGEX = /^[-*+]\s+\[[ xX]\]\s+/;
const BULLET_PREFIX_REGEX = /^[-*+•▪▫◦]\s+/;
const NUMBERED_PREFIX_REGEX = /^\d+[.)]\s+/;
const MARKDOWN_LINK_REGEX = /\[([^\]]+)\]\([^)]+\)/g;
const BOLD_ASTERISK_REGEX = /\*\*([^*]+)\*\*/g;
const BOLD_UNDERSCORE_REGEX = /__([^_]+)__/g;
const SURROUNDING_QUOTES_REGEX = /^["'](.*)["']$/;

const TRAILING_NOTE_SEPARATOR_REGEX = /\s+(?:—|–|\||\/\/)\s+.*$/;
const TRAILING_ISSUE_RANGE_REGEX =
    /\s+(?:(?:annual|special)\s+)?(?:#|no\.?|num(?:ber)?\.?|issue|iss\.?|ch(?:apter)?\.?)\s*\d+(?:\.\d+)?(?:\s*[-–—,]\s*#?\d+(?:\.\d+)?)*$/i;
const TRAILING_QUALIFIED_ISSUE_REGEX = /\s+(?:annual|special)\s*(?:#|no\.?)?\s*\d+(?:\.\d+)?$/i;
const TRAILING_ONESHOT_REGEX = /\s+(?:one[\s-]?shot|oneshot)$/i;

const cleanRawLine = (rawLine: string): string => {
    let cleaned = rawLine.trim();

    // If pasted from a spreadsheet (TSV), take the first non-empty column.
    if (cleaned.includes('\t')) {
        const firstNonEmptyCell = cleaned
            .split('\t')
            .map((cell) => cell.trim())
            .find((cell) => cell.length > 0);
        cleaned = firstNonEmptyCell ?? '';
    }

    cleaned = cleaned
        .replace(CHECKBOX_PREFIX_REGEX, '')
        .replace(BULLET_PREFIX_REGEX, '')
        .replace(NUMBERED_PREFIX_REGEX, '')
        .replaceAll(MARKDOWN_LINK_REGEX, '$1')
        .replaceAll(BOLD_ASTERISK_REGEX, '$1')
        .replaceAll(BOLD_UNDERSCORE_REGEX, '$1')
        .trim();

    const quoteMatch = SURROUNDING_QUOTES_REGEX.exec(cleaned);
    if (quoteMatch && quoteMatch[1].trim().length > 0) {
        cleaned = quoteMatch[1].trim();
    }

    return cleaned;
};

export const stripIssueMarkerFromTitle = (title: string): string => {
    const withoutNote = title.replace(TRAILING_NOTE_SEPARATOR_REGEX, '').trim();
    const stripped = withoutNote
        .replace(TRAILING_ISSUE_RANGE_REGEX, '')
        .replace(TRAILING_QUALIFIED_ISSUE_REGEX, '')
        .replace(TRAILING_ONESHOT_REGEX, '')
        .trim();

    return stripped.length > 0 ? stripped : title.trim();
};

export const parseBulkTitles = (rawText: string, options: ParseBulkTitlesOptions = {}): BulkTitleParseResult => {
    const { stripIssueNumbers = false } = options;
    const titles: ParsedBulkTitle[] = [];
    const seenNormalized = new Set<string>();

    let duplicateCount = 0;
    let skippedLines = 0;

    const lines = rawText.split(/\r?\n/);

    lines.forEach((rawLine, index) => {
        const trimmed = rawLine.trim();

        if (!trimmed) {
            return;
        }

        if (HEADING_REGEX.test(trimmed) || HORIZONTAL_RULE_REGEX.test(trimmed) || COMMENT_REGEX.test(trimmed)) {
            skippedLines += 1;
            return;
        }

        let cleaned = cleanRawLine(trimmed);
        if (stripIssueNumbers && cleaned) {
            cleaned = stripIssueMarkerFromTitle(cleaned);
        }

        if (!cleaned) {
            skippedLines += 1;
            return;
        }

        const normalizedTitle = enhancedCleanup(cleaned) || cleaned.toLowerCase();
        if (seenNormalized.has(normalizedTitle)) {
            duplicateCount += 1;
            return;
        }

        seenNormalized.add(normalizedTitle);
        titles.push({
            lineNumber: index + 1,
            rawLine,
            title: cleaned,
            normalizedTitle,
        });
    });

    return {
        titles,
        duplicateCount,
        skippedLines,
    };
};
