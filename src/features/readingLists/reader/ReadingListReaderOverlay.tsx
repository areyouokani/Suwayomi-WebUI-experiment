/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import FormatListNumberedIcon from '@mui/icons-material/FormatListNumbered';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import SkipPreviousIcon from '@mui/icons-material/SkipPrevious';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { ReaderResumeMode } from '@/features/reader/Reader.types.ts';
import {
    useReaderChaptersStore,
    useReaderOverlayStore,
    useReaderPagesStore,
} from '@/features/reader/stores/ReaderStore.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { ReactRouter } from '@/lib/react-router/ReactRouter.ts';
import type { ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';
import {
    buildReadingListReaderUrl,
    computeReadingListPlaybackContext,
    parseReadingListReaderParams,
    shouldAutoCompleteReadingListItem,
} from '@/features/readingLists/reader/readingListPlayback.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';

const navigateToReadingListEntry = (listId: string, entry: ResolvedReadingListItem): void => {
    if (!entry.manga || !entry.chapter) {
        return;
    }

    ReactRouter.navigate(buildReadingListReaderUrl(entry.manga.id, entry.chapter.sourceOrder, listId, entry.item.id), {
        replace: true,
        state: AppRoutes.reader.state({
            resumeMode: ReaderResumeMode.START,
            updateInitialChapter: true,
        }),
    });
};

export const ReadingListReaderOverlay = () => {
    const { t } = useLingui();
    const { search } = useLocation();
    const params = useMemo(() => parseReadingListReaderParams(search), [search]);

    const listId = params?.listId ?? '';
    const itemId = params?.itemId ?? '';

    const list = useReadingListsStore((state) => (listId ? (state.lists.find((l) => l.id === listId) ?? null) : null));
    const resolvedItems = useReadingListsStore((state) =>
        listId ? (state.resolvedByListId[listId] ?? STABLE_EMPTY_ARRAY) : STABLE_EMPTY_ARRAY,
    );
    const loadListDetail = useReadingListsStore((state) => state.loadListDetail);
    const setCursor = useReadingListsStore((state) => state.setCursor);
    const markItemCompletedAndAdvance = useReadingListsStore((state) => state.markItemCompletedAndAdvance);

    const currentChapter = useReaderChaptersStore('currentChapter');
    const isCurrentChapterReady = useReaderChaptersStore('isCurrentChapterReady');
    const currentPageIndex = useReaderPagesStore('currentPageIndex');
    const totalPages = useReaderPagesStore('totalPages');
    const isOverlayVisible = useReaderOverlayStore('isVisible');

    const markedItemIdRef = useRef<string | null>(null);

    useEffect(() => {
        if (!listId) {
            return;
        }

        if (!list || resolvedItems.length === 0) {
            loadListDetail(listId).catch(defaultPromiseErrorHandler('ReadingListReaderOverlay::loadListDetail'));
        }
    }, [listId, list, resolvedItems.length, loadListDetail]);

    useEffect(() => {
        markedItemIdRef.current = null;
    }, [itemId]);

    const playback = useMemo(
        () => (itemId ? computeReadingListPlaybackContext(resolvedItems, itemId) : null),
        [resolvedItems, itemId],
    );

    const activeEntry = playback?.activeEntry ?? null;

    useEffect(() => {
        if (!listId || !activeEntry) {
            return;
        }

        const shouldMark = shouldAutoCompleteReadingListItem({
            activeEntry,
            currentChapterId: currentChapter?.id,
            currentChapterPageCount: currentChapter?.pageCount,
            isCurrentChapterReady,
            currentPageIndex,
            totalPages,
            alreadyMarkedItemId: markedItemIdRef.current,
        });

        if (!shouldMark) {
            return;
        }

        markedItemIdRef.current = activeEntry.item.id;
        markItemCompletedAndAdvance(listId, activeEntry.item.id).catch((err) => {
            markedItemIdRef.current = null;
            Notifications.error(t`Failed to update reading list progress`, getErrorMessage(err));
        });
    }, [
        listId,
        activeEntry,
        currentChapter?.id,
        currentChapter?.pageCount,
        isCurrentChapterReady,
        currentPageIndex,
        totalPages,
        markItemCompletedAndAdvance,
        t,
    ]);

    const handleGoPrevious = useCallback(async () => {
        if (!listId || !playback) {
            return;
        }

        const target = playback.previousResolvedEntry;
        if (!target) {
            return;
        }

        try {
            await setCursor(listId, target.item.id);
        } catch (err) {
            defaultPromiseErrorHandler('ReadingListReaderOverlay::setCursorPrev')(err);
        }

        navigateToReadingListEntry(listId, target);
    }, [listId, playback, setCursor]);

    const handleGoNext = useCallback(async () => {
        if (!listId || !playback || !activeEntry) {
            return;
        }

        if (!activeEntry.item.completedInList && markedItemIdRef.current !== activeEntry.item.id) {
            markedItemIdRef.current = activeEntry.item.id;
            try {
                await markItemCompletedAndAdvance(listId, activeEntry.item.id);
            } catch (err) {
                markedItemIdRef.current = null;
                Notifications.error(t`Failed to advance reading list cursor`, getErrorMessage(err));
            }
        }

        const immediateNext = playback.nextEntry;
        if (!immediateNext) {
            Notifications.info(t`Reached the end of the reading list`);
            ReactRouter.navigate(AppRoutes.readingLists.children.detail.path(listId));
            return;
        }

        if (immediateNext.status !== 'resolved' || !immediateNext.manga || !immediateNext.chapter) {
            Notifications.warn(t`Next reading list item needs relinking`);
            ReactRouter.navigate(AppRoutes.readingLists.children.detail.path(listId));
            return;
        }

        navigateToReadingListEntry(listId, immediateNext);
    }, [listId, playback, activeEntry, markItemCompletedAndAdvance, t]);

    if (!params || !list || !playback || !activeEntry) {
        return null;
    }

    const isOnLastPage = totalPages > 0 && currentPageIndex >= totalPages - 1;
    if (!isOverlayVisible && !isOnLastPage) {
        return null;
    }

    const { nextEntry } = playback;
    const isNextUnresolved = nextEntry !== null && nextEntry.status !== 'resolved';

    return (
        <Box
            sx={{
                position: 'fixed',
                top: 12,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: (theme) => theme.zIndex.modal + 1,
                pointerEvents: 'auto',
                maxWidth: 'calc(100dvw - 24px)',
            }}
            onClick={(e) => e.stopPropagation()}
        >
            <Paper elevation={6} sx={{ px: 1.5, py: 0.75, borderRadius: 2 }}>
                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                    <CustomTooltip title={t`Return to reading list`}>
                        <IconButton
                            size="small"
                            component={Link}
                            to={AppRoutes.readingLists.children.detail.path(list.id)}
                            aria-label={t`Return to reading list`}
                        >
                            <FormatListNumberedIcon fontSize="small" />
                        </IconButton>
                    </CustomTooltip>

                    <Box sx={{ minWidth: 0, maxWidth: 260 }}>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                            {`${list.name} • #${playback.activeIndex + 1} / ${playback.totalCount}`}
                        </Typography>
                        <Typography variant="body2" noWrap>
                            {activeEntry.item.issueNumber
                                ? `${activeEntry.item.seriesTitle} #${activeEntry.item.issueNumber}`
                                : activeEntry.item.seriesTitle}
                        </Typography>
                    </Box>

                    {activeEntry.item.completedInList && (
                        <Chip size="small" color="success" icon={<CheckCircleIcon />} label={t`Completed in list`} />
                    )}

                    <CustomTooltip title={t`Previous in reading list`} disabled={!playback.previousResolvedEntry}>
                        <span>
                            <IconButton
                                size="small"
                                disabled={!playback.previousResolvedEntry}
                                onClick={() => void handleGoPrevious()}
                                aria-label={t`Previous in reading list`}
                            >
                                <SkipPreviousIcon fontSize="small" />
                            </IconButton>
                        </span>
                    </CustomTooltip>

                    <Button
                        size="small"
                        variant="contained"
                        endIcon={<SkipNextIcon />}
                        onClick={() => void handleGoNext()}
                    >
                        {(() => {
                            if (!nextEntry) {
                                return t`Finish list`;
                            }
                            if (isNextUnresolved) {
                                return t`Relink next`;
                            }
                            return t`Next in list`;
                        })()}
                    </Button>
                </Stack>
            </Paper>
        </Box>
    );
};
