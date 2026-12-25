/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect } from 'react';
import {
    mergeCategoryReaderSettings,
    resolveCategoryReaderSettings,
} from '@/features/category/utils/categoryReaderSettings.ts';
import type { useDefaultReaderSettings } from '@/features/reader/settings/ReaderSettingsMetadata.ts';
import { getReaderSettings, getReaderSettingsFor } from '@/features/reader/settings/ReaderSettingsMetadata.ts';
import { isAutoWebtoonMode } from '@/features/reader/settings/ReaderSettings.utils.tsx';
import { ReadingMode } from '@/features/reader/Reader.types.ts';
import type {
    GetCategoriesLibraryQuery,
    GetCategoriesLibraryQueryVariables,
    GetMangaCategoriesQuery,
    GetMangaReaderQuery,
} from '@/lib/graphql/generated/graphql.ts';
import type { requestManager } from '@/lib/requests/RequestManager.ts';
import { getReaderSettingsStore } from '@/features/reader/stores/ReaderStore.ts';

export const useReaderSetSettingsState = (
    mangaResponse: ReturnType<typeof requestManager.useGetManga<GetMangaReaderQuery>>,
    defaultSettingsResponse: ReturnType<typeof useDefaultReaderSettings>['request'],
    defaultSettings: ReturnType<typeof useDefaultReaderSettings>['settings'],
    defaultSettingsMetadata: ReturnType<typeof useDefaultReaderSettings>['metadata'],
    setAreSettingsSet: (areSet: boolean) => void,
    mangaCategoriesResponse?: ReturnType<typeof requestManager.useGetManga<GetMangaCategoriesQuery>>,
    categoriesResponse?: ReturnType<
        typeof requestManager.useGetCategories<GetCategoriesLibraryQuery, GetCategoriesLibraryQueryVariables>
    >,
) => {
    useEffect(() => {
        const mangaFromResponse = mangaResponse.data?.manga;
        if (!mangaFromResponse || defaultSettingsResponse.loading || defaultSettingsResponse.error) {
            return;
        }

        if (mangaFromResponse.inLibrary && (mangaCategoriesResponse?.loading || categoriesResponse?.loading)) {
            return;
        }

        const categoryOverrides = resolveCategoryReaderSettings(
            categoriesResponse?.data?.categories?.nodes,
            mangaCategoriesResponse?.data?.manga?.categories?.nodes?.map((category) => category.id),
            mangaFromResponse.inLibrary,
        );

        const baseDefaultsWithCategory = mergeCategoryReaderSettings(defaultSettings, categoryOverrides);
        const settingsWithDefaultProfileFallback = getReaderSettingsFor(mangaFromResponse, baseDefaultsWithCategory);

        const hasExplicitReadingMode =
            !settingsWithDefaultProfileFallback.readingMode.isDefault || categoryOverrides.readingMode !== undefined;
        const shouldUseWebtoonMode =
            !hasExplicitReadingMode &&
            isAutoWebtoonMode(
                mangaFromResponse,
                settingsWithDefaultProfileFallback.shouldUseAutoWebtoonMode,
                settingsWithDefaultProfileFallback.readingMode,
            );

        const defaultSettingsWithAutoReadingMode = {
            ...defaultSettings,
            readingMode: shouldUseWebtoonMode ? ReadingMode.WEBTOON : defaultSettings.readingMode,
        };

        const profile = shouldUseWebtoonMode
            ? ReadingMode.WEBTOON
            : settingsWithDefaultProfileFallback.readingMode.value;
        const profileSettings = getReaderSettings(
            'global',
            { meta: defaultSettingsMetadata! },
            defaultSettingsWithAutoReadingMode,
            undefined,
            profile,
        );

        const effectiveDefaults = mergeCategoryReaderSettings(profileSettings, categoryOverrides);
        const finalSettings = getReaderSettingsFor(mangaFromResponse, effectiveDefaults);
        getReaderSettingsStore().setSettings(finalSettings);
        setAreSettingsSet(true);
    }, [
        mangaResponse.data?.manga,
        defaultSettings,
        defaultSettingsMetadata,
        mangaCategoriesResponse?.loading,
        mangaCategoriesResponse?.data?.manga?.categories?.nodes,
        categoriesResponse?.loading,
        categoriesResponse?.data?.categories?.nodes,
    ]);
};
