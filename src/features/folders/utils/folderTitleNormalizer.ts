/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

const COMBINING_DIACRITICS_REGEX = /[\u0300-\u036f]/g;
const PARENTHETICAL_YEAR_OR_VOL_REGEX =
    /\s*\((?:(?:19|20)\d{2}(?:\s*[-–—]\s*(?:(?:19|20)\d{2}|present)?)?|(?:vol(?:ume)?\.?\s*\d+))\)/gi;
const TRAILING_VOLUME_REGEX = /\s+(?:vol(?:ume)?\.?\s*\d+)$/gi;
const LEADING_ARTICLE_REGEX = /^(?:the|a|an)\s+/i;
const NON_ALPHANUMERIC_REGEX = /[^a-z0-9]+/g;

export const normalizeSeriesTitleStrict = (title: string): string =>
    title
        .normalize('NFKD')
        .replaceAll(COMBINING_DIACRITICS_REGEX, '')
        .toLowerCase()
        .replaceAll('&', ' and ')
        .replaceAll("'", '')
        .replaceAll('\u2019', '')
        .replaceAll(NON_ALPHANUMERIC_REGEX, ' ')
        .trim();

export const normalizeSeriesTitleBase = (title: string): string => {
    const withoutQualifiers = title
        .normalize('NFKD')
        .replaceAll(COMBINING_DIACRITICS_REGEX, '')
        .replaceAll(PARENTHETICAL_YEAR_OR_VOL_REGEX, '')
        .replaceAll(TRAILING_VOLUME_REGEX, '')
        .trim();

    const strict = normalizeSeriesTitleStrict(withoutQualifiers);
    const withoutArticle = strict.replace(LEADING_ARTICLE_REGEX, '').trim();

    return withoutArticle || strict;
};
