/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { GET_CATEGORIES_LIBRARY } from '@/lib/graphql/category/CategoryQuery.ts';
import type { GetCategoriesLibraryQuery, GetCategoriesLibraryQueryVariables } from '@/lib/graphql/generated/graphql.ts';
import type {
    DeleteCategoryMetasItemInput,
    SetCategoryMetasItemInput,
} from '@/lib/graphql/generated/graphql-base.types.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { ServerMetaEntry, ServerMetaRecord } from '@/features/serverMeta/serverMetaCodec.ts';
import {
    computeDeleteTargetsForBase,
    computeStaleMetaKeys,
    encodeChunkedMeta,
    metaNodesToRecord,
} from '@/features/serverMeta/serverMetaCodec.ts';

export interface CategoryMetaSnapshot {
    categoryId: number;
    categoryName: string;
    meta: ServerMetaRecord;
}

export interface GlobalMetaBatchOperations {
    sets?: readonly { baseKey: string; value: string }[];
    deletes?: readonly string[];
}

export interface CategoryMetaWriteOperation {
    categoryId: number;
    baseKey: string;
    value: string | null;
    existingMeta?: Readonly<ServerMetaRecord>;
}

export interface ServerMetaClient {
    getGlobalMetaMap: (options?: { networkOnly?: boolean }) => Promise<ServerMetaRecord>;
    batchUpdateGlobalMeta: (
        operations: GlobalMetaBatchOperations,
        existingMeta?: Readonly<ServerMetaRecord>,
    ) => Promise<void>;
    getCategoriesMeta: (options?: { networkOnly?: boolean }) => Promise<CategoryMetaSnapshot[]>;
    batchUpdateCategoryMetas: (operations: readonly CategoryMetaWriteOperation[]) => Promise<void>;
}

const dedupeStrings = (values: readonly string[]): string[] => [...new Set(values)];

export const createSuwayomiServerMetaClient = (): ServerMetaClient => ({
    async getGlobalMetaMap(options = {}) {
        const { data } = await requestManager.getGlobalMeta({
            fetchPolicy: options.networkOnly ? 'network-only' : 'cache-first',
        }).response;

        return metaNodesToRecord(data?.metas.nodes);
    },

    async batchUpdateGlobalMeta(operations, existingMeta) {
        const updateEntries: ServerMetaEntry[] = [];
        const postDeleteKeys: string[] = [];
        const postDeletePrefixes: string[] = [];

        (operations.sets ?? []).forEach(({ baseKey, value }) => {
            const entries = encodeChunkedMeta(baseKey, value);
            updateEntries.push(...entries);
            postDeleteKeys.push(...computeStaleMetaKeys(existingMeta, baseKey, entries));
        });

        (operations.deletes ?? []).forEach((baseKey) => {
            const targets = computeDeleteTargetsForBase(existingMeta, baseKey);
            postDeleteKeys.push(...targets.keys);
            postDeletePrefixes.push(...targets.prefixes);
        });

        const uniqueDeleteKeys = dedupeStrings(postDeleteKeys);
        const uniqueDeletePrefixes = dedupeStrings(postDeletePrefixes);

        if (!updateEntries.length && !uniqueDeleteKeys.length && !uniqueDeletePrefixes.length) {
            return;
        }

        await requestManager.updateGlobalMeta({
            updateInput: {
                metas: updateEntries,
            },
            postUpdateDeleteInput: {
                keys: uniqueDeleteKeys,
                prefixes: uniqueDeletePrefixes.length ? uniqueDeletePrefixes : undefined,
            },
        }).response;
    },

    async getCategoriesMeta(options = {}) {
        const { data } = await requestManager.getCategories<
            GetCategoriesLibraryQuery,
            GetCategoriesLibraryQueryVariables
        >(GET_CATEGORIES_LIBRARY, {
            fetchPolicy: options.networkOnly ? 'network-only' : 'cache-first',
        }).response;

        return (data?.categories.nodes ?? []).map((category) => ({
            categoryId: category.id,
            categoryName: category.name,
            meta: metaNodesToRecord(category.meta),
        }));
    },

    async batchUpdateCategoryMetas(operations) {
        if (!operations.length) {
            return;
        }

        const updateItems: SetCategoryMetasItemInput[] = [];
        const postDeleteItems: DeleteCategoryMetasItemInput[] = [];

        operations.forEach(({ categoryId, baseKey, value, existingMeta }) => {
            if (value === null) {
                const targets = computeDeleteTargetsForBase(existingMeta, baseKey);
                postDeleteItems.push({
                    categoryIds: [categoryId],
                    keys: targets.keys,
                    prefixes: targets.prefixes,
                });
                return;
            }

            const entries = encodeChunkedMeta(baseKey, value);
            updateItems.push({
                categoryIds: [categoryId],
                metas: entries,
            });

            const staleKeys = computeStaleMetaKeys(existingMeta, baseKey, entries);
            if (staleKeys.length) {
                postDeleteItems.push({
                    categoryIds: [categoryId],
                    keys: staleKeys,
                });
            }
        });

        if (!updateItems.length && !postDeleteItems.length) {
            return;
        }

        await requestManager.updateCategoryMeta({
            updateInput: {
                items: updateItems,
            },
            postUpdateDeleteInput: {
                items: postDeleteItems,
            },
        }).response;
    },
});
