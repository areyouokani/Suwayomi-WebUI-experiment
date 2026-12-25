/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import difference from 'lodash/fp/difference';
import mapValues from 'lodash/fp/mapValues';
import uniqBy from 'lodash/fp/uniqBy';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { StyledGroupedVirtuoso } from '@/base/components/virtuoso/StyledGroupedVirtuoso.tsx';
import { StyledGroupHeader } from '@/base/components/virtuoso/StyledGroupHeader.tsx';
import { StyledGroupItemWrapper } from '@/base/components/virtuoso/StyledGroupItemWrapper.tsx';
import { epochToDate, getDateString } from '@/base/utils/DateHelper.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { Chapters } from '@/features/chapter/services/Chapters.ts';
import { ChapterHistoryCard } from '@/features/history/components/ChapterHistoryCard.tsx';
import { useHistorySuppressionStore } from '@/features/history/stores/useHistorySuppressionStore.ts';
import {
    filterVisibleHistoryEntries,
    hasReachedClearedHistoryCutoff,
    toEpochSeconds,
} from '@/features/history/utils/historySuppression.ts';
import { useAppTitleAndAction } from '@/features/navigation-bar/hooks/useAppTitleAndAction.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import type { ChapterHistoryListFieldsFragment } from '@/lib/graphql/generated/graphql.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { VirtuosoUtil } from '@/lib/virtuoso/Virtuoso.util.tsx';

export const History: React.FC = () => {
    const { t } = useLingui();

    const suppression = useHistorySuppressionStore((state) => state.suppression);
    const hasLoadedSuppression = useHistorySuppressionStore((state) => state.hasLoaded);
    const loadSuppression = useHistorySuppressionStore((state) => state.load);
    const hideChapters = useHistorySuppressionStore((state) => state.hideChapters);
    const hideManga = useHistorySuppressionStore((state) => state.hideManga);
    const clearAllHistory = useHistorySuppressionStore((state) => state.clearAll);

    const [isClearDialogOpen, setIsClearDialogOpen] = useState(false);
    const [isClearing, setIsClearing] = useState(false);

    useEffect(() => {
        loadSuppression(true).catch(defaultPromiseErrorHandler('History::loadSuppression'));
    }, [loadSuppression]);

    const {
        data: chapterHistoryData,
        loading: isLoading,
        error,
        fetchMore,
        refetch,
    } = requestManager.useGetRecentlyReadChapters(undefined, {
        fetchPolicy: 'cache-and-network',
    });
    const hasNextPage = !!chapterHistoryData?.chapters.pageInfo.hasNextPage;

    const allReadEntries = chapterHistoryData?.chapters.nodes ?? STABLE_EMPTY_ARRAY;
    const visibleReadEntries = useMemo(
        () => filterVisibleHistoryEntries(allReadEntries, suppression),
        [allReadEntries, suppression],
    );
    const readEntries = useMemo(() => uniqBy('mangaId', visibleReadEntries), [visibleReadEntries]);

    const reachedClearedCutoff = useMemo(
        () => hasReachedClearedHistoryCutoff(allReadEntries, suppression.clearedBefore),
        [allReadEntries, suppression.clearedBefore],
    );
    const canLoadMore = hasNextPage && !reachedClearedCutoff;

    const [prevReadEntriesLength, setPrevReadEntriesLength] = useState(0);

    const [lastReadEntriesByGroup, otherEntriesByMangaByGroup] = useMemo(() => {
        const groupedEntries = Chapters.groupByDate(visibleReadEntries, 'lastReadAt');

        const mangaIdByGroup = mapValues(
            (groupEntries) => uniqBy('mangaId', groupEntries).map((entry) => entry.mangaId),
            groupedEntries,
        );

        const entriesByMangaByGroup = mapValues(
            (entries) => Object.groupBy(entries!, (entry) => entry.mangaId),
            groupedEntries,
        );

        const lastReadEntryByMangaByGroup = mapValues(
            (entriesByManga) => mapValues((mangaEntries) => [mangaEntries![0]], entriesByManga),
            entriesByMangaByGroup,
        );

        const lastReadEntryByGroup = mapValues(
            (lastReadEntryByManga) =>
                Object.values(lastReadEntryByManga)
                    .flat()
                    .toSorted((a, b) => {
                        const groupMangaIds = mangaIdByGroup[getDateString(epochToDate(Number(a.lastReadAt)))];

                        return groupMangaIds.indexOf(a.mangaId) - groupMangaIds.indexOf(b.mangaId);
                    }),
            lastReadEntryByMangaByGroup,
        );

        const remainingEntriesByMangaByGroup = mapValues(
            (entriesByManga) =>
                mapValues(
                    (mangaEntries) =>
                        difference(
                            mangaEntries!,
                            lastReadEntryByMangaByGroup[
                                getDateString(epochToDate(Number(mangaEntries![0].lastReadAt)))
                            ]![mangaEntries![0].mangaId],
                        ),
                    entriesByManga,
                ),
            entriesByMangaByGroup,
        );

        return [Object.entries(lastReadEntryByGroup), remainingEntriesByMangaByGroup];
    }, [visibleReadEntries]);

    const filteredOutAllItemsOfFetchedPage =
        allReadEntries.length > 0 && readEntries.length === prevReadEntriesLength && canLoadMore;

    const lastReadEntriesGroupCounts = useMemo(
        () => lastReadEntriesByGroup.flatMap((entriesByGroup) => entriesByGroup[VirtuosoUtil.ITEMS].length),
        [lastReadEntriesByGroup],
    );
    const lastReadEntries = useMemo(
        () => lastReadEntriesByGroup.flatMap((entriesByGroup) => entriesByGroup[VirtuosoUtil.ITEMS]),
        [lastReadEntriesByGroup],
    );

    const computeLastReadEntryItemKey = VirtuosoUtil.useCreateGroupedComputeItemKey(
        lastReadEntriesGroupCounts,
        useCallback((index) => lastReadEntriesByGroup[index][VirtuosoUtil.GROUP], [lastReadEntriesByGroup]),
        useCallback((index) => lastReadEntries[index].id, [lastReadEntries]),
    );

    const loadMore = useCallback(() => {
        if (!canLoadMore) {
            return;
        }

        fetchMore({ variables: { offset: allReadEntries.length } }).then(() =>
            setPrevReadEntriesLength(readEntries.length),
        );
    }, [canLoadMore, allReadEntries.length, readEntries.length, fetchMore]);

    useEffect(() => {
        if (filteredOutAllItemsOfFetchedPage && canLoadMore && !isLoading) {
            loadMore();
        }
    }, [filteredOutAllItemsOfFetchedPage, isLoading, canLoadMore, loadMore]);

    const handleRemoveEntries = useCallback(
        (entries: readonly ChapterHistoryListFieldsFragment[]) => {
            if (!entries.length) {
                return;
            }
            hideChapters(entries)
                .then(() => {
                    Notifications.info(
                        plural(entries.length, {
                            one: 'Removed entry from history',
                            other: 'Removed # entries from history',
                        }),
                    );
                })
                .catch((err) => {
                    Notifications.error(t`Failed to remove from history`, getErrorMessage(err));
                });
        },
        [hideChapters, t],
    );

    const handleRemoveSeries = useCallback(
        (mangaId: number, mangaTitle: string) => {
            const nowSec = Math.floor(Date.now() / 1000);
            const mangaEntries = allReadEntries.filter((entry) => entry.mangaId === mangaId);
            const maxReadAt = mangaEntries.reduce(
                (max, entry) => Math.max(max, toEpochSeconds(entry.lastReadAt)),
                nowSec,
            );
            const chapterIds = mangaEntries.map((entry) => entry.id);

            hideManga(mangaId, maxReadAt, chapterIds)
                .then(() => {
                    Notifications.info(t`Removed "${mangaTitle}" from history`);
                })
                .catch((err) => {
                    Notifications.error(t`Failed to remove from history`, getErrorMessage(err));
                });
        },
        [allReadEntries, hideManga, t],
    );

    const handleConfirmClearAll = useCallback(async () => {
        setIsClearing(true);
        try {
            await clearAllHistory(allReadEntries);
            setIsClearDialogOpen(false);
            Notifications.info(t`Reading history cleared`);
        } catch (err) {
            Notifications.error(t`Failed to clear history`, getErrorMessage(err));
        } finally {
            setIsClearing(false);
        }
    }, [allReadEntries, clearAllHistory, t]);

    const canClearHistory = visibleReadEntries.length > 0 && !isClearing;

    useAppTitleAndAction(
        t`History`,
        <CustomTooltip title={t`Clear history`} disabled={!canClearHistory}>
            <span>
                <IconButton
                    color="inherit"
                    aria-label={t`Clear history`}
                    disabled={!canClearHistory}
                    onClick={() => setIsClearDialogOpen(true)}
                >
                    <DeleteSweepIcon />
                </IconButton>
            </span>
        </CustomTooltip>,
        [t, canClearHistory],
    );

    if (error) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load data`}
                messageExtra={getErrorMessage(error)}
                retry={() => refetch().catch(defaultPromiseErrorHandler('History::refetch'))}
            />
        );
    }

    if (!hasLoadedSuppression) {
        return <LoadingPlaceholder />;
    }

    if (!isLoading && readEntries.length === 0) {
        return <EmptyViewAbsoluteCentered message={t`You have not read any series yet.`} />;
    }

    return (
        <>
            <StyledGroupedVirtuoso
                persistKey="history"
                components={{
                    Footer: () => (isLoading ? <LoadingPlaceholder usePadding /> : null),
                }}
                endReached={loadMore}
                groupCounts={lastReadEntriesGroupCounts}
                groupContent={(index) => (
                    <StyledGroupHeader isFirstItem={index === 0}>
                        <Typography variant="h5" component="h2">
                            {lastReadEntriesByGroup[index][VirtuosoUtil.GROUP]}
                        </Typography>
                    </StyledGroupHeader>
                )}
                computeItemKey={computeLastReadEntryItemKey}
                itemContent={(index) => (
                    <StyledGroupItemWrapper>
                        <ChapterHistoryCard
                            chapter={lastReadEntries[index]}
                            otherChapters={
                                otherEntriesByMangaByGroup[
                                    getDateString(epochToDate(Number(lastReadEntries[index].lastReadAt)))
                                ][lastReadEntries[index].mangaId]
                            }
                            onRemoveEntries={handleRemoveEntries}
                            onRemoveSeries={handleRemoveSeries}
                        />
                    </StyledGroupItemWrapper>
                )}
            />

            <Dialog
                open={isClearDialogOpen}
                onClose={() => !isClearing && setIsClearDialogOpen(false)}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle>{t`Clear reading history?`}</DialogTitle>
                <DialogContent>
                    <Typography variant="body2">
                        {t`This will remove all entries from your reading history. Your read chapters, bookmarks, and downloads will not be affected.`}
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button disabled={isClearing} onClick={() => setIsClearDialogOpen(false)}>
                        {t`Cancel`}
                    </Button>
                    <Button color="error" variant="contained" disabled={isClearing} onClick={handleConfirmClearAll}>
                        {t`Clear history`}
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    );
};
