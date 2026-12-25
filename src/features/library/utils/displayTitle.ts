/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

const RELEASE_YEAR_PATTERN = /\s*[([](?:\s*(?:18|19|20)\d{2}(?:\s*[-–—]\s*(?:(?:18|19|20)\d{2}|present)?)?\s*)[)\]]/gi;
const MULTIPLE_SPACES_PATTERN = /\s{2,}/g;

/**
 * Strips parenthesized or bracketed 4-digit release years / year ranges (e.g. `(2009)`,
 * `(1968-2010)`, `[2016]`, `(2012 - Present)`) for display purposes only.
 * Naturally embedded non-parenthesized years (e.g. `1984`, `Spider-Man 2099`) are preserved,
 * and year-only titles (e.g. `(2009)`) fall back to the original trimmed title.
 */
export const stripTitleReleaseYear = (title: string): string => {
    const stripped = title.replace(RELEASE_YEAR_PATTERN, ' ').replace(MULTIPLE_SPACES_PATTERN, ' ').trim();
    return stripped.length > 0 ? stripped : title.trim();
};

export const getDisplayMangaTitle = (title: string, hideReleaseYear?: boolean): string =>
    hideReleaseYear ? stripTitleReleaseYear(title) : title;
