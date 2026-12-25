/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { IReaderSettingsManga } from '@/features/reader/Reader.types.ts';

export type CategoryReaderSettings = Partial<IReaderSettingsManga>;

export interface CategoryWithReaderMeta {
    id: number;
    order: number;
    meta?: readonly { key: string; value: string }[] | null;
}

export const CATEGORY_READER_SETTINGS_META_KEY = 'webUI_readerSettings';

export const CATEGORY_READER_SETTING_KEYS: readonly (keyof IReaderSettingsManga)[] = [
    'readingMode',
    'readingDirection',
    'pageScaleMode',
    'shouldStretchPage',
    'shouldOffsetDoubleSpreads',
    'pageGap',
    'readerWidth',
    'tapZoneLayout',
    'tapZoneInvertMode',
];

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteInteger = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);

export const sanitizeCategoryReaderSettings = (raw: unknown): CategoryReaderSettings => {
    if (!isRecord(raw)) {
        return {};
    }

    const result: CategoryReaderSettings = {};

    if (isFiniteInteger(raw.readingMode)) {
        result.readingMode = raw.readingMode;
    }
    if (isFiniteInteger(raw.readingDirection)) {
        result.readingDirection = raw.readingDirection;
    }
    if (isFiniteInteger(raw.pageScaleMode)) {
        result.pageScaleMode = raw.pageScaleMode;
    }
    if (isFiniteInteger(raw.tapZoneLayout)) {
        result.tapZoneLayout = raw.tapZoneLayout;
    }
    if (typeof raw.shouldStretchPage === 'boolean') {
        result.shouldStretchPage = raw.shouldStretchPage;
    }
    if (typeof raw.shouldOffsetDoubleSpreads === 'boolean') {
        result.shouldOffsetDoubleSpreads = raw.shouldOffsetDoubleSpreads;
    }
    if (typeof raw.pageGap === 'number' && Number.isFinite(raw.pageGap)) {
        result.pageGap = Math.round(clamp(raw.pageGap, 0, 20));
    }
    if (
        isRecord(raw.readerWidth) &&
        typeof raw.readerWidth.value === 'number' &&
        Number.isFinite(raw.readerWidth.value) &&
        typeof raw.readerWidth.enabled === 'boolean'
    ) {
        result.readerWidth = {
            value: Math.round(clamp(raw.readerWidth.value, 10, 100)),
            enabled: raw.readerWidth.enabled,
        };
    }
    if (
        isRecord(raw.tapZoneInvertMode) &&
        typeof raw.tapZoneInvertMode.vertical === 'boolean' &&
        typeof raw.tapZoneInvertMode.horizontal === 'boolean'
    ) {
        result.tapZoneInvertMode = {
            vertical: raw.tapZoneInvertMode.vertical,
            horizontal: raw.tapZoneInvertMode.horizontal,
        };
    }

    return result;
};

export const parseCategoryReaderSettingsFromMeta = (
    meta?: readonly { key: string; value: string }[] | null,
): CategoryReaderSettings => {
    const entry = meta?.find((item) => item.key === CATEGORY_READER_SETTINGS_META_KEY);
    if (!entry?.value) {
        return {};
    }

    try {
        return sanitizeCategoryReaderSettings(JSON.parse(entry.value));
    } catch {
        return {};
    }
};

export const countCategoryReaderSettingOverrides = (settings?: CategoryReaderSettings | null): number => {
    if (!settings) {
        return 0;
    }

    const cleaned = sanitizeCategoryReaderSettings(settings);
    return Object.keys(cleaned).length;
};

export const resolveCategoryReaderSettings = (
    categories: readonly CategoryWithReaderMeta[] | null | undefined,
    mangaCategoryIds: readonly number[] | null | undefined,
    isInLibrary: boolean,
): CategoryReaderSettings => {
    if (!isInLibrary || !categories?.length) {
        return {};
    }

    const targetIds = mangaCategoryIds && mangaCategoryIds.length > 0 ? new Set(mangaCategoryIds) : new Set([0]);
    const matching = categories
        .filter((category) => targetIds.has(category.id))
        .sort((a, b) => a.order - b.order || a.id - b.id);

    const merged: CategoryReaderSettings = {};

    matching.forEach((category) => {
        const overrides = parseCategoryReaderSettingsFromMeta(category.meta);
        CATEGORY_READER_SETTING_KEYS.forEach((key) => {
            if (merged[key] === undefined && overrides[key] !== undefined) {
                Object.assign(merged, { [key]: overrides[key] });
            }
        });
    });

    return merged;
};

export const mergeCategoryReaderSettings = <T extends IReaderSettingsManga>(
    baseSettings: T,
    categoryOverrides: CategoryReaderSettings,
): T => {
    const cleaned = sanitizeCategoryReaderSettings(categoryOverrides);
    return {
        ...baseSettings,
        ...cleaned,
    };
};
