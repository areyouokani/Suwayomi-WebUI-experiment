/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { GET_CHAPTERS_READER } from '@/lib/graphql/chapter/ChapterQuery.ts';
import type {
    GetChaptersReaderQuery,
    GetChaptersReaderQueryVariables,
    GetMangasBaseQuery,
    GetMangasBaseQueryVariables,
    GetSourcesListQuery,
    GetSourcesListQueryVariables,
} from '@/lib/graphql/generated/graphql.ts';
import { GET_MANGAS_BASE } from '@/lib/graphql/manga/MangaQuery.ts';
import { GET_SOURCES_LIST } from '@/lib/graphql/source/SourceQuery.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { ResolverChapterNode, ResolverMangaNode } from '@/features/readingLists/ReadingLists.types.ts';
import type { ReadingListGraphQLDataSource } from '@/features/readingLists/resolver/readingListResolver.ts';
import { DEFAULT_RESOLVER_BATCH_SIZE } from '@/features/readingLists/resolver/readingListResolver.ts';

const chunkArray = <T>(items: readonly T[], chunkSize: number): T[][] => {
    const safeChunkSize = Math.max(1, Math.floor(chunkSize));
    const chunks: T[][] = [];

    for (let i = 0; i < items.length; i += safeChunkSize) {
        chunks.push(items.slice(i, i + safeChunkSize));
    }

    return chunks;
};

const toResolverMangaNode = (
    node: GetMangasBaseQuery['mangas']['nodes'][number],
    sourceNameById: ReadonlyMap<string, string>,
): ResolverMangaNode => ({
    id: node.id,
    title: node.title,
    thumbnailUrl: node.thumbnailUrl,
    inLibrary: node.inLibrary,
    sourceId: node.sourceId,
    sourceName: sourceNameById.get(node.sourceId) ?? null,
});

const toResolverChapterNode = (node: GetChaptersReaderQuery['chapters']['nodes'][number]): ResolverChapterNode => ({
    id: node.id,
    mangaId: node.mangaId,
    name: node.name,
    chapterNumber: node.chapterNumber,
    sourceOrder: node.sourceOrder,
    scanlator: node.scanlator,
    isRead: node.isRead,
    isDownloaded: node.isDownloaded,
    isBookmarked: node.isBookmarked,
    pageCount: node.pageCount,
    lastPageRead: node.lastPageRead,
});

export const DEFAULT_ALL_MANGAS_CACHE_TTL_MS = 30_000;

export const createSuwayomiGraphQLDataSource = (
    chunkSize: number = DEFAULT_RESOLVER_BATCH_SIZE,
    options: { allMangasCacheTtlMs?: number; now?: () => number } = {},
): ReadingListGraphQLDataSource => {
    const allMangasCacheTtlMs = options.allMangasCacheTtlMs ?? DEFAULT_ALL_MANGAS_CACHE_TTL_MS;
    const now = options.now ?? (() => Date.now());
    let sourceNameMapPromise: Promise<Map<string, string>> | null = null;
    let cachedAllMangas: ResolverMangaNode[] | null = null;
    let cachedAllMangasAt = 0;
    let allMangasInFlight: Promise<ResolverMangaNode[]> | null = null;

    const getSourceNameMap = (): Promise<Map<string, string>> => {
        if (!sourceNameMapPromise) {
            sourceNameMapPromise = requestManager.graphQLClient.client
                .query<GetSourcesListQuery, GetSourcesListQueryVariables>({
                    query: GET_SOURCES_LIST,
                    fetchPolicy: 'cache-first',
                })
                .then((res) => {
                    const map = new Map<string, string>();
                    (res.data?.sources.nodes ?? []).forEach((source) => {
                        map.set(source.id, source.displayName || source.name);
                    });
                    return map;
                })
                .catch(() => {
                    sourceNameMapPromise = null;
                    return new Map<string, string>();
                });
        }

        return sourceNameMapPromise;
    };

    return {
        async getChaptersByIds(ids: number[]): Promise<ResolverChapterNode[]> {
            if (!ids.length) {
                return [];
            }

            const chunks = chunkArray([...new Set(ids)], chunkSize);
            const responses = await Promise.all(
                chunks.map(
                    (chunk) =>
                        requestManager.getChapters<GetChaptersReaderQuery, GetChaptersReaderQueryVariables>(
                            GET_CHAPTERS_READER,
                            { filter: { id: { in: chunk } } },
                            { fetchPolicy: 'network-only' },
                        ).response,
                ),
            );

            return responses.flatMap((res) => (res.data?.chapters.nodes ?? []).map(toResolverChapterNode));
        },

        async getMangasByIds(ids: number[]): Promise<ResolverMangaNode[]> {
            if (!ids.length) {
                return [];
            }

            const [sourceNameById, responses] = await Promise.all([
                getSourceNameMap(),
                Promise.all(
                    chunkArray([...new Set(ids)], chunkSize).map(
                        (chunk) =>
                            requestManager.getMangas<GetMangasBaseQuery, GetMangasBaseQueryVariables>(
                                GET_MANGAS_BASE,
                                { filter: { id: { in: chunk } } },
                                { fetchPolicy: 'network-only' },
                            ).response,
                    ),
                ),
            ]);

            return responses.flatMap((res) =>
                (res.data?.mangas.nodes ?? []).map((node) => toResolverMangaNode(node, sourceNameById)),
            );
        },

        async getAllMangas(): Promise<ResolverMangaNode[]> {
            if (cachedAllMangas !== null && now() - cachedAllMangasAt < allMangasCacheTtlMs) {
                return cachedAllMangas;
            }

            if (allMangasInFlight) {
                return allMangasInFlight;
            }

            const request = Promise.all([
                getSourceNameMap(),
                requestManager.getMangas<GetMangasBaseQuery, GetMangasBaseQueryVariables>(
                    GET_MANGAS_BASE,
                    {},
                    { fetchPolicy: 'network-only' },
                ).response,
            ])
                .then(([sourceNameById, res]) => {
                    const mangas = (res.data?.mangas.nodes ?? []).map((node) =>
                        toResolverMangaNode(node, sourceNameById),
                    );
                    cachedAllMangas = mangas;
                    cachedAllMangasAt = now();
                    return mangas;
                })
                .finally(() => {
                    if (allMangasInFlight === request) {
                        allMangasInFlight = null;
                    }
                });

            allMangasInFlight = request;
            return request;
        },

        invalidateCatalogCache(): void {
            cachedAllMangas = null;
            cachedAllMangasAt = 0;
            allMangasInFlight = null;
            sourceNameMapPromise = null;
        },

        async getChaptersByMangaIds(mangaIds: number[]): Promise<ResolverChapterNode[]> {
            if (!mangaIds.length) {
                return [];
            }

            const chunks = chunkArray([...new Set(mangaIds)], chunkSize);
            const responses = await Promise.all(
                chunks.map(
                    (chunk) =>
                        requestManager.getChapters<GetChaptersReaderQuery, GetChaptersReaderQueryVariables>(
                            GET_CHAPTERS_READER,
                            { filter: { mangaId: { in: chunk } } },
                            { fetchPolicy: 'network-only' },
                        ).response,
                ),
            );

            return responses.flatMap((res) => (res.data?.chapters.nodes ?? []).map(toResolverChapterNode));
        },
    };
};
