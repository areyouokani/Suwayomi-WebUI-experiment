/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import gql from 'graphql-tag';
import { useEffect, useMemo } from 'react';
import { DEFAULT_CHAPTER_OPTIONS } from '@/features/chapter/Chapter.constants.ts';
import { getMetadataFrom } from '@/features/metadata/services/MetadataReader.ts';
import type { MangaIdInfo, MangaMetaInfo, MangaMetadata, MangaMetadataKeys } from '@/features/manga/Manga.types.ts';
import type {
    AllowedMetadataValueTypes,
    GqlMetaHolder,
    Metadata,
    MetadataBulkParams,
    MetadataHolder,
} from '@/features/metadata/Metadata.types.ts';
import { convertFromGqlMeta } from '@/features/metadata/services/MetadataConverter.ts';
import {
    requestMangaMetadataUpdate,
    requestBatchMangaMetadataUpdate,
} from '@/features/metadata/services/MetadataUpdater.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { MANGA_META_FIELDS } from '@/lib/graphql/manga/MangaFragments.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';

const MANGA_META_LOOKUP = gql`
    ${MANGA_META_FIELDS}

    fragment MANGA_META_LOOKUP on MangaType {
        id
        meta {
            ...MANGA_META_FIELDS
        }
    }
`;

const DEFAULT_MANGA_METADATA: MangaMetadata = {
    ...DEFAULT_CHAPTER_OPTIONS,
    notes: '',
    isAbandoned: false,
};

const convertAppMetadataToGqlMetadata = (
    metadata: Partial<MangaMetadata>,
): Metadata<string, AllowedMetadataValueTypes> => ({
    ...metadata,
    excludedScanlators: JSON.stringify(metadata.excludedScanlators),
});

const getMangaMetadataWithDefaultValueFallback = (
    meta: MangaIdInfo & MetadataHolder,
    defaultMetadata: MangaMetadata = DEFAULT_MANGA_METADATA,
    useEffectFn?: typeof useEffect,
): MangaMetadata => getMetadataFrom('manga', meta, defaultMetadata, undefined, useEffectFn);

const getMetadata = (
    metaHolder: MangaIdInfo & GqlMetaHolder,
    defaultMetadata?: MangaMetadata,
    useEffectFn?: typeof useEffect,
) =>
    getMangaMetadataWithDefaultValueFallback(
        { ...metaHolder, meta: convertFromGqlMeta(metaHolder.meta) },
        defaultMetadata,
        useEffectFn,
    );

export const getMangaMetadata = (
    metaHolder: MangaIdInfo & GqlMetaHolder,
    defaultMetadata?: MangaMetadata,
): MangaMetadata => getMetadata(metaHolder, defaultMetadata);

export const useGetMangaMetadata = (
    metaHolder: MangaIdInfo & GqlMetaHolder,
    defaultMetadata?: MangaMetadata,
): MangaMetadata => {
    const metadata = getMetadata(metaHolder, defaultMetadata, useEffect);
    return useMemo(() => metadata, [metaHolder, defaultMetadata]);
};

export const updateMangaMetadata = async <MetadataKey extends MangaMetadataKeys = MangaMetadataKeys>(
    manga: MangaIdInfo & GqlMetaHolder,
    metadataKey: MetadataKey,
    value: MangaMetadata[MetadataKey],
): Promise<void> =>
    requestMangaMetadataUpdate(manga, {
        update: [[metadataKey, convertAppMetadataToGqlMetadata({ [metadataKey]: value })[metadataKey]]],
    });

export const batchUpdateMangaMetadata = async (
    updates: MetadataBulkParams<'mangas', MangaIdInfo, MangaMetadata>[],
): Promise<void> =>
    requestBatchMangaMetadataUpdate(
        updates.map(({ mangas, update, delete: keysToDelete }) => ({
            mangas,
            options: {
                update: update?.map(({ key, value }) => [key, convertAppMetadataToGqlMetadata({ [key]: value })[key]]),
                delete: keysToDelete,
            },
        })),
    );

export const createUpdateMangaMetadata =
    <Settings extends MangaMetadataKeys>(
        manga: MangaIdInfo & GqlMetaHolder,
        handleError: (error: any) => void = defaultPromiseErrorHandler('createUpdateMangaMetadata'),
    ): ((...args: OmitFirst<Parameters<typeof updateMangaMetadata<Settings>>>) => Promise<void>) =>
    (metadataKey, value) =>
        updateMangaMetadata(manga, metadataKey, value).catch(handleError);

export const setMangasAbandoned = async (
    mangas: (MangaIdInfo & GqlMetaHolder)[],
    isAbandoned: boolean,
): Promise<void> => {
    if (!mangas.length) {
        return;
    }

    if (isAbandoned) {
        await batchUpdateMangaMetadata([
            {
                mangas,
                update: [{ key: 'isAbandoned', value: true }],
            },
        ]);
        return;
    }

    await batchUpdateMangaMetadata([
        {
            mangas,
            delete: ['isAbandoned'],
        },
    ]);
};

export const getMangaMetaFromCache = (mangaId: number): MangaMetaInfo['meta'] => {
    const cached = requestManager.graphQLClient.client.cache.readFragment<{ id: number; meta?: MangaMetaInfo['meta'] }>(
        {
            id: requestManager.graphQLClient.client.cache.identify({
                __typename: 'MangaType',
                id: mangaId,
            }),
            fragment: MANGA_META_LOOKUP,
            fragmentName: 'MANGA_META_LOOKUP',
        },
    );

    return cached?.meta;
};
