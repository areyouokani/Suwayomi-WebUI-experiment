/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { StringParam, useQueryParam } from 'use-query-params';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import FilterListIcon from '@mui/icons-material/FilterList';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import FavoriteIcon from '@mui/icons-material/Favorite';
import { d } from 'koration';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { AppbarSearch } from '@/base/components/AppbarSearch.tsx';
import { useDebounce } from '@/base/hooks/useDebounce.ts';
import { SearchParam } from '@/base/Base.types.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { EmptyView } from '@/base/components/feedback/EmptyView.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { Sources } from '@/features/source/services/Sources.ts';
import { useMetadataServerSettings } from '@/features/settings/services/ServerSettingsMetadata.ts';
import { useAppTitleAndAction } from '@/features/navigation-bar/hooks/useAppTitleAndAction.ts';
import { translateExtensionLanguage } from '@/features/extension/Extensions.utils.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import { ListCardAvatar } from '@/base/components/lists/cards/ListCardAvatar.tsx';
import { TypographyMaxLines } from '@/base/components/texts/TypographyMaxLines.tsx';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import type {
    SourceDisplayNameInfo,
    SourceIdInfo,
    SourceLanguageInfo,
    SourceNameInfo,
} from '@/features/source/Source.types.ts';
import type { BulkAddMatch } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';
import { BulkAddEntries } from '@/features/bulkAdd/utils/bulkAddEntries.ts';

const TRIGGER_SEARCH_THRESHOLD = d(600).milliseconds.inWholeMilliseconds;

const ManualSearchSourceSection = memo(
    ({
        source,
        searchString,
        emptyQuery,
        onlyWithResults,
        entryQuery,
        selectedIds,
        hasMultiSelection,
        onSelectManga,
        onToggleManga,
    }: {
        source: SourceIdInfo & SourceDisplayNameInfo & SourceNameInfo & SourceLanguageInfo;
        searchString: string | null | undefined;
        emptyQuery: boolean;
        onlyWithResults: boolean;
        entryQuery: string;
        selectedIds: ReadonlySet<number>;
        hasMultiSelection: boolean;
        onSelectManga: (match: BulkAddMatch) => void;
        onToggleManga: (match: BulkAddMatch) => void;
    }) => {
        const { t } = useLingui();
        const { id, name, displayName, lang } = source;

        const currentSearchString = useRef(searchString);
        const currentAbortRequest = useRef<(reason: unknown) => void>(() => {});

        if (currentSearchString.current !== searchString) {
            currentSearchString.current = searchString;
            currentAbortRequest.current(new Error(`BulkAddManualSearch(${id}): query changed`));
        }

        const [loadPage, pages] = requestManager.useSourceSearch(id, searchString ?? '', undefined, 1, {
            skipRequest: !searchString,
            addAbortSignal: true,
        });

        const lastPage = pages[pages.length - 1];
        currentAbortRequest.current = lastPage?.abortRequest ?? (() => {});

        useEffect(() => () => currentAbortRequest.current?.(new Error(`BulkAddManualSearch(${id}): unmounted`)), [id]);

        const mangas = useMemo(() => {
            const seen = new Set<number>();
            const items: NonNullable<NonNullable<(typeof pages)[number]['data']>['fetchSourceManga']>['mangas'] = [];
            pages.forEach((page) => {
                (page.data?.fetchSourceManga?.mangas ?? []).forEach((manga) => {
                    if (!seen.has(manga.id)) {
                        seen.add(manga.id);
                        items.push(manga);
                    }
                });
            });
            return items;
        }, [pages]);

        const isLoading = !!lastPage?.isLoading;
        const error = lastPage?.error;
        const hasNextPage = !!lastPage?.data?.fetchSourceManga?.hasNextPage;
        const noMangasFound = !error && !isLoading && mangas.length === 0;

        if ((!isLoading && !searchString) || emptyQuery) {
            return null;
        }

        if (onlyWithResults && (noMangasFound || error)) {
            return null;
        }

        const toMatch = (manga: (typeof mangas)[number]): BulkAddMatch => ({
            id: manga.id,
            title: manga.title,
            thumbnailUrl: manga.thumbnailUrl,
            thumbnailUrlLastFetched: manga.thumbnailUrlLastFetched,
            sourceId: manga.sourceId,
            sourceTitle: displayName,
            artist: null,
            author: null,
            latestChapterNumber: undefined,
            inLibrary: manga.inLibrary,
            matchReason: 'manual',
        });

        const handleCardClick = (manga: (typeof mangas)[number]) => {
            if (hasMultiSelection) {
                onToggleManga(toMatch(manga));
                return;
            }

            Confirmation.show({
                title: t`Bulk add manual search`,
                message: t`Select "${manga.title}" for "${entryQuery}"?`,
                actions: {
                    confirm: { title: t`Select` },
                    extra: {
                        show: true,
                        title: t`Show entry`,
                        link: AppRoutes.manga.path(manga.id),
                    },
                    autoFocus: 'confirm',
                },
            })
                .then(() => {
                    onSelectManga(toMatch(manga));
                })
                .catch(() => {
                    // Cancelled by user
                });
        };

        return (
            <Box sx={{ pb: 3 }}>
                <Card sx={{ mb: 1.5, px: 2, py: 1 }}>
                    <Typography variant="h6" component="h2">
                        {name}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                        {translateExtensionLanguage(lang)}
                    </Typography>
                </Card>

                {error && (
                    <EmptyView
                        sx={{ alignItems: 'start', height: undefined }}
                        noFaces
                        message={t`Could not search source`}
                        messageExtra={getErrorMessage(error)}
                        retry={() =>
                            loadPage(pages.length).catch(
                                defaultPromiseErrorHandler(`BulkAddManualSearch(${id})::retry`),
                            )
                        }
                    />
                )}

                {!error && noMangasFound && (
                    <EmptyView sx={{ alignItems: 'start', height: undefined }} noFaces message={t`No manga found`} />
                )}

                {!error && isLoading && mangas.length === 0 && <LoadingPlaceholder />}

                {mangas.length > 0 && (
                    <>
                        <Box
                            sx={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                                gap: 1.5,
                            }}
                        >
                            {mangas.map((manga) => (
                                <Card
                                    key={manga.id}
                                    sx={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        position: 'relative',
                                        overflow: 'hidden',
                                    }}
                                >
                                    <CardActionArea
                                        onClick={() => handleCardClick(manga)}
                                        sx={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'stretch',
                                            flexGrow: 1,
                                        }}
                                    >
                                        <Box sx={{ position: 'relative', width: '100%' }}>
                                            <ListCardAvatar
                                                iconUrl={Mangas.getThumbnailUrl(manga)}
                                                alt={manga.title}
                                                slots={{
                                                    avatarProps: {
                                                        sx: {
                                                            width: '100%',
                                                            height: 'auto',
                                                            aspectRatio: '3 / 4',
                                                            borderRadius: 0,
                                                            filter: manga.inLibrary ? 'brightness(0.45)' : undefined,
                                                        },
                                                    },
                                                }}
                                            />
                                            {manga.inLibrary && (
                                                <Chip
                                                    size="small"
                                                    icon={<FavoriteIcon fontSize="small" />}
                                                    label={t`In library`}
                                                    color="primary"
                                                    sx={{
                                                        position: 'absolute',
                                                        top: 6,
                                                        left: 42,
                                                    }}
                                                />
                                            )}
                                        </Box>
                                        <Box sx={{ p: 1, flexGrow: 1 }}>
                                            <TypographyMaxLines variant="body2" lines={2} title={manga.title}>
                                                {manga.title}
                                            </TypographyMaxLines>
                                        </Box>
                                    </CardActionArea>
                                    <Checkbox
                                        size="small"
                                        checked={selectedIds.has(manga.id)}
                                        slotProps={{
                                            input: { 'aria-label': t`Select ${manga.title}` },
                                        }}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onToggleManga(toMatch(manga));
                                        }}
                                        sx={{
                                            position: 'absolute',
                                            top: 4,
                                            left: 4,
                                            backgroundColor: 'background.paper',
                                            opacity: 0.9,
                                            p: 0.5,
                                            '&:hover': {
                                                opacity: 1,
                                                backgroundColor: 'background.paper',
                                            },
                                        }}
                                    />
                                    <CustomTooltip title={t`Show entry`}>
                                        <IconButton
                                            size="small"
                                            component={RouterLink}
                                            to={AppRoutes.manga.path(manga.id)}
                                            sx={{
                                                position: 'absolute',
                                                top: 4,
                                                right: 4,
                                                backgroundColor: 'background.paper',
                                                opacity: 0.85,
                                                '&:hover': {
                                                    opacity: 1,
                                                    backgroundColor: 'background.paper',
                                                },
                                            }}
                                        >
                                            <OpenInNewIcon fontSize="small" />
                                        </IconButton>
                                    </CustomTooltip>
                                </Card>
                            ))}
                        </Box>

                        {hasNextPage && (
                            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                                <Button
                                    variant="outlined"
                                    disabled={isLoading}
                                    onClick={() =>
                                        loadPage(pages.length + 1).catch(
                                            defaultPromiseErrorHandler(`BulkAddManualSearch(${id})::loadMore`),
                                        )
                                    }
                                >
                                    {isLoading ? t`Loading…` : t`Load more`}
                                </Button>
                            </Box>
                        )}
                    </>
                )}
            </Box>
        );
    },
);

export const BulkAddManualSearch = () => {
    const { t } = useLingui();
    const navigate = useNavigate();
    const { entryId } = useParams<{ entryId: string }>();

    const entries = BulkAddManager.useEntries();
    const selectedSourceIds = BulkAddManager.useSourceIds();
    const entry = entryId ? entries[entryId] : undefined;

    const [query] = useQueryParam(SearchParam.QUERY, StringParam);
    const searchString = useDebounce(query, TRIGGER_SEARCH_THRESHOLD);

    const [searchAllSources, setSearchAllSources] = useState(false);
    const [onlyWithResults, setOnlyWithResults] = useState(false);
    const [selectedMap, setSelectedMap] = useState<Record<number, BulkAddMatch>>(() => {
        if (!entry) {
            return {};
        }
        const initial: Record<number, BulkAddMatch> = {};
        BulkAddEntries.getSelectedMatches(entry).forEach((m) => {
            initial[m.id] = m;
        });
        return initial;
    });

    const selectedMatchesList = useMemo(() => Object.values(selectedMap), [selectedMap]);
    const selectedIdsSet = useMemo(() => new Set(selectedMatchesList.map((m) => m.id)), [selectedMatchesList]);

    const {
        settings: { browseLanguages, showNsfw },
    } = useMetadataServerSettings();

    const { data, loading, error, refetch } = requestManager.useGetSourceList();
    const allSources = data?.sources.nodes ?? STABLE_EMPTY_ARRAY;

    const visibleSources = useMemo(() => {
        if (!searchAllSources && selectedSourceIds.length > 0) {
            const byId = new Map(allSources.map((source) => [source.id, source]));
            return selectedSourceIds
                .map((id) => byId.get(id))
                .filter((source): source is (typeof allSources)[number] => !!source);
        }

        return Sources.filter(allSources, {
            isNsfw: showNsfw ? undefined : false,
            languages: browseLanguages,
            keepLocalSource: true,
            enabled: true,
        }).toSorted((a, b) => a.displayName.localeCompare(b.displayName));
    }, [allSources, selectedSourceIds, searchAllSources, showNsfw, browseLanguages]);

    useAppTitleAndAction(
        entry ? t`Manual search: "${entry.query}"` : t`Manual search`,
        <AppbarSearch searchHistoryKey="bulkAddManualSearch" isClosable={false} />,
        [entry?.query],
    );

    if (!entry || !entryId) {
        return (
            <EmptyViewAbsoluteCentered message={t`Entry not found`} retry={() => navigate(AppRoutes.bulkAdd.path)} />
        );
    }

    if (loading) {
        return <LoadingPlaceholder />;
    }

    if (error) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load sources`}
                messageExtra={getErrorMessage(error)}
                retry={() => refetch().catch(defaultPromiseErrorHandler('BulkAddManualSearch::refetch'))}
            />
        );
    }

    const handleSelectManga = (match: BulkAddMatch) => {
        BulkAddManager.selectManualMatch(entryId, match);
        navigate(AppRoutes.bulkAdd.path);
    };

    const handleToggleManga = (match: BulkAddMatch) => {
        setSelectedMap((prev) => {
            if (prev[match.id]) {
                const next = { ...prev };
                delete next[match.id];
                return next;
            }
            return { ...prev, [match.id]: match };
        });
    };

    const handleConfirmSelected = () => {
        BulkAddManager.selectManualMatches(entryId, selectedMatchesList);
        navigate(AppRoutes.bulkAdd.path);
    };

    return (
        <Box sx={{ p: 2 }}>
            <Stack direction="row" sx={{ gap: 1, mb: 2, flexWrap: 'wrap', alignItems: 'center' }}>
                <Button
                    variant="outlined"
                    startIcon={<ArrowBackIcon />}
                    onClick={() => navigate(AppRoutes.bulkAdd.path)}
                >
                    {t`Back to results`}
                </Button>
                <Button
                    variant={!searchAllSources ? 'contained' : 'outlined'}
                    onClick={() => setSearchAllSources(false)}
                >
                    {t`Selected sources`}
                </Button>
                <Button
                    startIcon={<DoneAllIcon />}
                    variant={searchAllSources ? 'contained' : 'outlined'}
                    onClick={() => setSearchAllSources(true)}
                >
                    {t`All sources`}
                </Button>
                <Button
                    startIcon={<FilterListIcon />}
                    variant={onlyWithResults ? 'contained' : 'outlined'}
                    onClick={() => setOnlyWithResults((prev) => !prev)}
                >
                    {t`Has results`}
                </Button>
                {selectedMatchesList.length > 0 && (
                    <>
                        <Button variant="contained" color="success" onClick={handleConfirmSelected}>
                            {t`Use selected (${selectedMatchesList.length})`}
                        </Button>
                        <Button variant="text" onClick={() => setSelectedMap({})}>
                            {t`Clear`}
                        </Button>
                    </>
                )}
            </Stack>

            {visibleSources.map((source) => (
                <ManualSearchSourceSection
                    key={source.id}
                    source={source}
                    searchString={searchString}
                    emptyQuery={!query}
                    onlyWithResults={onlyWithResults}
                    entryQuery={entry.query}
                    selectedIds={selectedIdsSet}
                    hasMultiSelection={selectedMatchesList.length > 0}
                    onSelectManga={handleSelectManga}
                    onToggleManga={handleToggleManga}
                />
            ))}
        </Box>
    );
};
