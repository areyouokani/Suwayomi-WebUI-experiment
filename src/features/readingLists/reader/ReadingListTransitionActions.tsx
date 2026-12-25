/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import FormatListNumberedIcon from '@mui/icons-material/FormatListNumbered';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import SkipPreviousIcon from '@mui/icons-material/SkipPrevious';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useCallback, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { ReaderResumeMode, ReaderTransitionPageMode } from '@/features/reader/Reader.types.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { ReactRouter } from '@/lib/react-router/ReactRouter.ts';
import {
    buildReadingListReaderUrl,
    computeReadingListPlaybackContext,
    parseReadingListReaderParams,
} from '@/features/readingLists/reader/readingListPlayback.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';

interface ReadingListTransitionActionsProps {
    type: Exclude<ReaderTransitionPageMode, ReaderTransitionPageMode.NONE | ReaderTransitionPageMode.BOTH>;
}

export const ReadingListTransitionActions = ({ type }: ReadingListTransitionActionsProps) => {
    const { t } = useLingui();
    const { search } = useLocation();
    const params = useMemo(() => parseReadingListReaderParams(search), [search]);

    const listId = params?.listId ?? '';
    const itemId = params?.itemId ?? '';

    const list = useReadingListsStore((state) => (listId ? (state.lists.find((l) => l.id === listId) ?? null) : null));
    const resolvedItems = useReadingListsStore((state) =>
        listId ? (state.resolvedByListId[listId] ?? STABLE_EMPTY_ARRAY) : STABLE_EMPTY_ARRAY,
    );
    const setCursor = useReadingListsStore((state) => state.setCursor);
    const markItemCompletedAndAdvance = useReadingListsStore((state) => state.markItemCompletedAndAdvance);

    const playback = useMemo(
        () => (itemId ? computeReadingListPlaybackContext(resolvedItems, itemId) : null),
        [resolvedItems, itemId],
    );

    const handleNext = useCallback(
        async (event: React.MouseEvent) => {
            event.stopPropagation();
            if (!listId || !playback?.activeEntry) {
                return;
            }

            if (!playback.activeEntry.item.completedInList) {
                try {
                    await markItemCompletedAndAdvance(listId, playback.activeEntry.item.id);
                } catch (err) {
                    Notifications.error(t`Failed to advance reading list cursor`, getErrorMessage(err));
                }
            }

            const next = playback.nextEntry;
            if (!next || next.status !== 'resolved' || !next.manga || !next.chapter) {
                ReactRouter.navigate(AppRoutes.readingLists.children.detail.path(listId));
                return;
            }

            ReactRouter.navigate(
                buildReadingListReaderUrl(next.manga.id, next.chapter.sourceOrder, listId, next.item.id),
                {
                    replace: true,
                    state: AppRoutes.reader.state({
                        resumeMode: ReaderResumeMode.START,
                        updateInitialChapter: true,
                    }),
                },
            );
        },
        [listId, playback, markItemCompletedAndAdvance, t],
    );

    const handlePrevious = useCallback(
        async (event: React.MouseEvent) => {
            event.stopPropagation();
            const prev = playback?.previousResolvedEntry;
            if (!listId || !prev?.manga || !prev.chapter) {
                return;
            }

            setCursor(listId, prev.item.id).catch(
                defaultPromiseErrorHandler('ReadingListTransitionActions::setCursor'),
            );

            ReactRouter.navigate(
                buildReadingListReaderUrl(prev.manga.id, prev.chapter.sourceOrder, listId, prev.item.id),
                {
                    replace: true,
                    state: AppRoutes.reader.state({
                        resumeMode: ReaderResumeMode.START,
                        updateInitialChapter: true,
                    }),
                },
            );
        },
        [listId, playback, setCursor],
    );

    if (!params || !list || !playback?.activeEntry) {
        return null;
    }

    const isNext = type === ReaderTransitionPageMode.NEXT;
    const targetEntry = isNext ? playback.nextEntry : playback.previousResolvedEntry;

    return (
        <Stack
            sx={{
                gap: 1,
                mt: 2,
                pt: 2,
                borderTop: 1,
                borderColor: 'divider',
            }}
            onClick={(e) => e.stopPropagation()}
        >
            <Typography variant="subtitle2">
                {`${list.name} (#${playback.activeIndex + 1} / ${playback.totalCount})`}
            </Typography>
            <Stack sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: 1 }}>
                {isNext && targetEntry && (
                    <Button
                        variant="contained"
                        color="secondary"
                        endIcon={<SkipNextIcon />}
                        onClick={(e) => void handleNext(e)}
                    >
                        {targetEntry.status === 'resolved'
                            ? t`Next in list: ${targetEntry.item.seriesTitle}${targetEntry.item.issueNumber ? ` #${targetEntry.item.issueNumber}` : ''}`
                            : t`Next item needs relink`}
                    </Button>
                )}
                {!isNext && targetEntry && (
                    <Button
                        variant="contained"
                        color="secondary"
                        startIcon={<SkipPreviousIcon />}
                        onClick={(e) => void handlePrevious(e)}
                    >
                        {t`Previous in list: ${targetEntry.item.seriesTitle}${targetEntry.item.issueNumber ? ` #${targetEntry.item.issueNumber}` : ''}`}
                    </Button>
                )}
                <Button
                    variant="outlined"
                    startIcon={<FormatListNumberedIcon />}
                    component={Link}
                    to={AppRoutes.readingLists.children.detail.path(list.id)}
                    onClick={(e) => e.stopPropagation()}
                >
                    {t`Return to reading list`}
                </Button>
            </Stack>
        </Stack>
    );
};
