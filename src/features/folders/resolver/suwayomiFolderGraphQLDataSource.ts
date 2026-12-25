/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { GET_CATEGORIES_BASE, GET_CATEGORY_MANGAS } from '@/lib/graphql/category/CategoryQuery.ts';
import type {
    GetCategoriesBaseQuery,
    GetCategoriesBaseQueryVariables,
    GetCategoryMangasQuery,
    GetCategoryMangasQueryVariables,
    GetMangasBaseQuery,
    GetMangasBaseQueryVariables,
} from '@/lib/graphql/generated/graphql.ts';
import { GET_MANGAS_BASE } from '@/lib/graphql/manga/MangaQuery.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { FolderLiveCategoryInfo, FolderLiveMangaInfo } from '@/features/folders/Folders.types.ts';
import type { FolderImportResolverDataSource } from '@/features/folders/resolver/folderSidecarResolver.ts';

export const createSuwayomiFolderGraphQLDataSource = (): FolderImportResolverDataSource => ({
    async getCategories(): Promise<FolderLiveCategoryInfo[]> {
        const result = await requestManager.getCategories<GetCategoriesBaseQuery, GetCategoriesBaseQueryVariables>(
            GET_CATEGORIES_BASE,
        ).response;

        return (result.data?.categories.nodes ?? []).map((cat) => ({
            id: cat.id,
            name: cat.name,
        }));
    },

    async getCategoryMangaIds(categoryId: number): Promise<number[]> {
        if (categoryId === 0) {
            const result = await requestManager.graphQLClient.client.query<
                GetCategoryMangasQuery,
                GetCategoryMangasQueryVariables
            >({
                query: GET_CATEGORY_MANGAS,
                variables: { id: 0 },
                fetchPolicy: 'network-only',
            });

            return (result.data?.category.mangas.nodes ?? []).map((manga) => manga.id);
        }

        const result = await requestManager.getMangas<GetMangasBaseQuery, GetMangasBaseQueryVariables>(
            GET_MANGAS_BASE,
            {
                condition: {
                    inLibrary: true,
                    categoryIds: [categoryId],
                },
            },
        ).response;

        return (result.data?.mangas.nodes ?? []).map((manga) => manga.id);
    },

    async getLibraryMangas(): Promise<FolderLiveMangaInfo[]> {
        const result = await requestManager.getMangas<GetMangasBaseQuery, GetMangasBaseQueryVariables>(
            GET_MANGAS_BASE,
            {
                condition: {
                    inLibrary: true,
                },
            },
        ).response;

        return (result.data?.mangas.nodes ?? []).map((manga) => ({
            id: manga.id,
            title: manga.title,
            thumbnailUrl: manga.thumbnailUrl ?? null,
            sourceId: manga.sourceId ?? null,
        }));
    },
});
