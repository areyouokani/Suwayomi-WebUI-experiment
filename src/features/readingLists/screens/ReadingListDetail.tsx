/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import DownloadIcon from '@mui/icons-material/Download';
import EditIcon from '@mui/icons-material/Edit';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import UploadIcon from '@mui/icons-material/Upload';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { DragEndEvent } from '@dnd-kit/core';
import { closestCenter, DndContext } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useWindowEvent } from '@mantine/hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { Chapters } from '@/features/chapter/services/Chapters.ts';
import { useAppTitleAndAction } from '@/features/navigation-bar/hooks/useAppTitleAndAction.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { DndKitUtil } from '@/lib/dnd-kit/DndKitUtil.ts';
import { DndOverlayItem } from '@/lib/dnd-kit/DndOverlayItem.tsx';
import { VirtuosoPersisted } from '@/lib/virtuoso/Component/VirtuosoPersisted.tsx';
import type { ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';
import { CreateOrEditReadingListDialog } from '@/features/readingLists/components/CreateOrEditReadingListDialog.tsx';
import { ImportReviewDrawer } from '@/features/readingLists/components/ImportReviewDrawer.tsx';
import { PasteReadingOrderDialog } from '@/features/readingLists/components/PasteReadingOrderDialog.tsx';
import { ReadingListQueueRow } from '@/features/readingLists/components/ReadingListQueueRow.tsx';
import { RelinkItemDialog } from '@/features/readingLists/components/RelinkItemDialog.tsx';
import {
    buildReadingListReaderUrl,
    pickResumeReadingListEntry,
} from '@/features/readingLists/reader/readingListPlayback.ts';
import { downloadReadingListSidecar } from '@/features/readingLists/services/readingListService.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';
import type {
    ReadingListCompletionFilter,
    ReadingListFilterOptions,
    ReadingListStatusFilter,
} from '@/features/readingLists/utils/readingListFilters.ts';
import {
    DEFAULT_READING_LIST_FILTER_OPTIONS,
    computeReadingListStats,
    filterResolvedReadingListItems,
    isReadingListFilterActive,
} from '@/features/readingLists/utils/readingListFilters.ts';

export const ReadingListDetail = () => {
    const { t } = useLingui();
    const { listId = '' } = useParams<{ listId: string }>();

    const list = useReadingListsStore((state) => state.lists.find((item) => item.id === listId) ?? null);
    const resolvedItems = useReadingListsStore((state) => state.resolvedByListId[listId] ?? STABLE_EMPTY_ARRAY);
    const isLoadingDetail = useReadingListsStore((state) => state.isLoadingDetail);
    const isResolving = useReadingListsStore((state) => state.isResolving);
    const loadListDetail = useReadingListsStore((state) => state.loadListDetail);
    const refreshResolution = useReadingListsStore((state) => state.refreshResolution);
    const updateList = useReadingListsStore((state) => state.updateList);
    const moveItem = useReadingListsStore((state) => state.moveItem);
    const toggleItemCompleted = useReadingListsStore((state) => state.toggleItemCompleted);
    const setCursor = useReadingListsStore((state) => state.setCursor);
    const removeItem = useReadingListsStore((state) => state.removeItem);
    const exportSidecar = useReadingListsStore((state) => state.exportSidecar);

    const [filters, setFilters] = useState<ReadingListFilterOptions>(DEFAULT_READING_LIST_FILTER_OPTIONS);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [isImportDrawerOpen, setIsImportDrawerOpen] = useState(false);
    const [isPasteDialogOpen, setIsPasteDialogOpen] = useState(false);
    const [relinkingEntry, setRelinkingEntry] = useState<ResolvedReadingListItem | null>(null);
    const [activeDragItem, setActiveDragItem] = useState<ResolvedReadingListItem | null>(null);

    const dndSensors = DndKitUtil.useSensorsForDevice();

    // Virtuoso's ResizeObserver can fire benign loop notifications that abort DnD unless suppressed
    useWindowEvent('error', (e) => {
        if (
            e.message === 'ResizeObserver loop completed with undelivered notifications.' ||
            e.message === 'ResizeObserver loop limit exceeded'
        ) {
            e.stopImmediatePropagation();
        }
    });

    useEffect(() => {
        if (!listId) {
            return;
        }

        loadListDetail(listId).catch(defaultPromiseErrorHandler('ReadingListDetail::loadListDetail'));
    }, [listId, loadListDetail]);

    const stats = useMemo(() => computeReadingListStats(resolvedItems), [resolvedItems]);
    const filterActive = useMemo(() => isReadingListFilterActive(filters), [filters]);
    const visibleItems = useMemo(
        () => filterResolvedReadingListItems(resolvedItems, filters),
        [resolvedItems, filters],
    );
    const visibleItemIds = useMemo(() => visibleItems.map((entry) => entry.item.id), [visibleItems]);

    const orderIndexByItemId = useMemo(
        () => new Map(resolvedItems.map((entry, idx) => [entry.item.id, idx + 1])),
        [resolvedItems],
    );

    const resumeEntry = useMemo(
        () => pickResumeReadingListEntry(resolvedItems, list?.cursorItemId ?? null),
        [resolvedItems, list?.cursorItemId],
    );

    const handleExport = useCallback(async () => {
        if (!list) {
            return;
        }

        try {
            const sidecar = await exportSidecar([list.id]);
            downloadReadingListSidecar(sidecar, list.name);
            Notifications.success(t`Reading list exported`);
        } catch (err) {
            Notifications.error(t`Failed to export reading list`, getErrorMessage(err));
        }
    }, [exportSidecar, list, t]);

    const handleRefresh = useCallback(() => {
        if (!listId) {
            return;
        }

        refreshResolution(listId).catch(defaultPromiseErrorHandler('ReadingListDetail::refreshResolution'));
    }, [listId, refreshResolution]);

    useAppTitleAndAction(
        list?.name ?? t`Reading List`,
        <Stack sx={{ flexDirection: 'row', alignItems: 'center' }}>
            {isResolving && <CircularProgress size={18} color="inherit" sx={{ mr: 1 }} />}
            <CustomTooltip title={t`Refresh chapter resolution`}>
                <IconButton
                    color="inherit"
                    aria-label={t`Refresh chapter resolution`}
                    onClick={handleRefresh}
                    disabled={isResolving}
                >
                    <RefreshIcon />
                </IconButton>
            </CustomTooltip>
            <CustomTooltip title={t`Paste reading order`}>
                <IconButton
                    color="inherit"
                    aria-label={t`Paste reading order`}
                    onClick={() => setIsPasteDialogOpen(true)}
                >
                    <ContentPasteIcon />
                </IconButton>
            </CustomTooltip>
            <CustomTooltip title={t`Import JSON sidecar`}>
                <IconButton
                    color="inherit"
                    aria-label={t`Import JSON sidecar`}
                    onClick={() => setIsImportDrawerOpen(true)}
                >
                    <UploadIcon />
                </IconButton>
            </CustomTooltip>
            <CustomTooltip title={t`Export JSON`} disabled={!list}>
                <span>
                    <IconButton color="inherit" aria-label={t`Export JSON`} disabled={!list} onClick={handleExport}>
                        <DownloadIcon />
                    </IconButton>
                </span>
            </CustomTooltip>
            <CustomTooltip title={t`Edit list`} disabled={!list}>
                <span>
                    <IconButton
                        color="inherit"
                        aria-label={t`Edit list`}
                        disabled={!list}
                        onClick={() => setIsEditDialogOpen(true)}
                    >
                        <EditIcon />
                    </IconButton>
                </span>
            </CustomTooltip>
        </Stack>,
        [t, list, isResolving, handleRefresh, handleExport],
    );

    const handleDragEnd = useCallback(
        (event: DragEndEvent) => {
            const { active, over } = event;
            setActiveDragItem(null);

            if (!over || active.id === over.id || filterActive || !listId) {
                return;
            }

            const newIndex = resolvedItems.findIndex((entry) => entry.item.id === over.id);
            if (newIndex === -1) {
                return;
            }

            moveItem(listId, String(active.id), newIndex).catch((err) => {
                Notifications.error(t`Failed to reorder reading list`, getErrorMessage(err));
            });
        },
        [filterActive, listId, moveItem, resolvedItems, t],
    );

    const handleToggleCompleted = useCallback(
        (itemId: string, completedInList: boolean) => {
            if (!listId) {
                return;
            }

            toggleItemCompleted(listId, itemId, completedInList).catch((err) => {
                Notifications.error(t`Failed to update item progress`, getErrorMessage(err));
            });
        },
        [listId, t, toggleItemCompleted],
    );

    const handleSetCursor = useCallback(
        (itemId: string) => {
            if (!listId) {
                return;
            }

            setCursor(listId, itemId).catch((err) => {
                Notifications.error(t`Failed to set reading cursor`, getErrorMessage(err));
            });
        },
        [listId, setCursor, t],
    );

    const handleMoveToTop = useCallback(
        (itemId: string) => {
            if (!listId) {
                return;
            }

            moveItem(listId, itemId, 0).catch((err) => {
                Notifications.error(t`Failed to reorder reading list`, getErrorMessage(err));
            });
        },
        [listId, moveItem, t],
    );

    const handleMoveToBottom = useCallback(
        (itemId: string) => {
            if (!listId || resolvedItems.length === 0) {
                return;
            }

            moveItem(listId, itemId, resolvedItems.length - 1).catch((err) => {
                Notifications.error(t`Failed to reorder reading list`, getErrorMessage(err));
            });
        },
        [listId, moveItem, resolvedItems.length, t],
    );

    const handleRemoveItem = useCallback(
        (itemId: string) => {
            if (!listId) {
                return;
            }

            removeItem(listId, itemId).catch((err) => {
                Notifications.error(t`Failed to remove item`, getErrorMessage(err));
            });
        },
        [listId, removeItem, t],
    );

    if (isLoadingDetail && !list) {
        return <LoadingPlaceholder />;
    }

    if (!list) {
        return <EmptyViewAbsoluteCentered message={t`Reading list not found`} />;
    }

    const progress = stats.total > 0 ? (stats.completed / stats.total) * 100 : 0;

    return (
        <Box sx={{ pb: 4 }}>
            <Paper
                square
                variant="outlined"
                sx={{
                    p: 2,
                    mb: 1,
                    borderLeft: 0,
                    borderRight: 0,
                    borderTop: 0,
                }}
            >
                <Stack sx={{ gap: 1.5 }}>
                    {list.description && (
                        <Typography variant="body2" color="text.secondary">
                            {list.description}
                        </Typography>
                    )}

                    <Stack sx={{ gap: 0.75 }}>
                        <Stack
                            sx={{
                                flexDirection: 'row',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 1,
                            }}
                        >
                            <Typography variant="body2" color="text.secondary">
                                {plural(stats.total, {
                                    one: `${stats.completed} / # item completed`,
                                    other: `${stats.completed} / # items completed`,
                                })}
                            </Typography>
                            <Stack sx={{ flexDirection: 'row', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
                                {resumeEntry?.manga && resumeEntry.chapter && (
                                    <Button
                                        size="small"
                                        variant="contained"
                                        startIcon={<PlayArrowIcon />}
                                        component={Link}
                                        to={buildReadingListReaderUrl(
                                            resumeEntry.manga.id,
                                            resumeEntry.chapter.sourceOrder,
                                            list.id,
                                            resumeEntry.item.id,
                                        )}
                                        state={Chapters.getReaderOpenChapterLocationState(resumeEntry.chapter, true)}
                                        onClick={() => handleSetCursor(resumeEntry.item.id)}
                                    >
                                        {t`Continue reading`}
                                    </Button>
                                )}
                                <Chip
                                    size="small"
                                    color="success"
                                    variant={filters.status === 'resolved' ? 'filled' : 'outlined'}
                                    label={t`Resolved: ${stats.resolved}`}
                                    onClick={() =>
                                        setFilters((prev) => ({
                                            ...prev,
                                            status: prev.status === 'resolved' ? 'all' : 'resolved',
                                        }))
                                    }
                                />
                                <Chip
                                    size="small"
                                    color="warning"
                                    variant={filters.status === 'ambiguous' ? 'filled' : 'outlined'}
                                    label={t`Ambiguous: ${stats.ambiguous}`}
                                    onClick={() =>
                                        setFilters((prev) => ({
                                            ...prev,
                                            status: prev.status === 'ambiguous' ? 'all' : 'ambiguous',
                                        }))
                                    }
                                />
                                <Chip
                                    size="small"
                                    color="error"
                                    variant={filters.status === 'missing' ? 'filled' : 'outlined'}
                                    label={t`Missing: ${stats.missing}`}
                                    onClick={() =>
                                        setFilters((prev) => ({
                                            ...prev,
                                            status: prev.status === 'missing' ? 'all' : 'missing',
                                        }))
                                    }
                                />
                            </Stack>
                        </Stack>
                        <LinearProgress variant="determinate" value={progress} />
                    </Stack>

                    <Stack sx={{ flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5, alignItems: { sm: 'center' } }}>
                        <TextField
                            size="small"
                            fullWidth
                            value={filters.query}
                            onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
                            placeholder={t`Filter by series, issue, chapter, or notes…`}
                            slotProps={{
                                input: {
                                    startAdornment: (
                                        <InputAdornment position="start">
                                            <SearchIcon fontSize="small" />
                                        </InputAdornment>
                                    ),
                                },
                            }}
                        />

                        <Select
                            size="small"
                            value={filters.status}
                            aria-label={t`Status filter`}
                            sx={{ minWidth: 150 }}
                            onChange={(e) =>
                                setFilters((prev) => ({
                                    ...prev,
                                    status: e.target.value as ReadingListStatusFilter,
                                }))
                            }
                        >
                            <MenuItem value="all">{t`All statuses`}</MenuItem>
                            <MenuItem value="resolved">{t`Resolved`}</MenuItem>
                            <MenuItem value="unresolved">{t`Needs relink`}</MenuItem>
                            <MenuItem value="ambiguous">{t`Ambiguous`}</MenuItem>
                            <MenuItem value="missing">{t`Missing`}</MenuItem>
                        </Select>

                        <Select
                            size="small"
                            value={filters.completion}
                            aria-label={t`Completion filter`}
                            sx={{ minWidth: 160 }}
                            onChange={(e) =>
                                setFilters((prev) => ({
                                    ...prev,
                                    completion: e.target.value as ReadingListCompletionFilter,
                                }))
                            }
                        >
                            <MenuItem value="all">{t`All progress`}</MenuItem>
                            <MenuItem value="remaining">{t`Remaining in list`}</MenuItem>
                            <MenuItem value="completed">{t`Completed in list`}</MenuItem>
                        </Select>
                    </Stack>

                    {filterActive && (
                        <Alert
                            severity="info"
                            action={
                                <Chip
                                    size="small"
                                    label={t`Clear filters`}
                                    onClick={() => setFilters(DEFAULT_READING_LIST_FILTER_OPTIONS)}
                                />
                            }
                        >
                            {t`Drag-and-drop reordering is disabled while filters are active.`}
                        </Alert>
                    )}
                </Stack>
            </Paper>

            {resolvedItems.length === 0 && (
                <EmptyViewAbsoluteCentered
                    message={t`This reading list is empty`}
                    messageExtra={t`Import a JSON sidecar or add chapters from your library.`}
                    noFaces
                />
            )}

            {resolvedItems.length > 0 && visibleItems.length === 0 && (
                <EmptyViewAbsoluteCentered message={t`No items match the active filters`} noFaces />
            )}

            {visibleItems.length > 0 && (
                <DndContext
                    sensors={dndSensors}
                    collisionDetection={closestCenter}
                    onDragStart={(event) => {
                        const found = visibleItems.find((entry) => entry.item.id === event.active.id) ?? null;
                        setActiveDragItem(found);
                    }}
                    onDragEnd={handleDragEnd}
                    onDragCancel={() => setActiveDragItem(null)}
                    onDragAbort={() => setActiveDragItem(null)}
                >
                    <SortableContext items={visibleItemIds} strategy={verticalListSortingStrategy}>
                        <VirtuosoPersisted
                            persistKey={`reading-list-detail-${listId}`}
                            useWindowScroll
                            totalCount={visibleItems.length}
                            overscan={window.innerHeight * 0.5}
                            computeItemKey={(index) => visibleItems[index].item.id}
                            itemContent={(index) => {
                                const entry = visibleItems[index];
                                const effectiveChapterId = entry.chapter?.id ?? entry.item.chapterId;
                                const isDuplicate =
                                    effectiveChapterId !== null && stats.duplicateChapterIds.has(effectiveChapterId);

                                return (
                                    <ReadingListQueueRow
                                        listId={list.id}
                                        entry={entry}
                                        orderNumber={orderIndexByItemId.get(entry.item.id) ?? index + 1}
                                        isCursor={list.cursorItemId === entry.item.id}
                                        isDuplicate={isDuplicate}
                                        isDragDisabled={filterActive}
                                        isDragging={activeDragItem?.item.id === entry.item.id}
                                        onToggleCompleted={handleToggleCompleted}
                                        onSetCursor={handleSetCursor}
                                        onRelink={setRelinkingEntry}
                                        onMoveToTop={handleMoveToTop}
                                        onMoveToBottom={handleMoveToBottom}
                                        onRemove={handleRemoveItem}
                                    />
                                );
                            }}
                        />
                    </SortableContext>

                    <DndOverlayItem isActive={activeDragItem !== null}>
                        {activeDragItem && (
                            <ReadingListQueueRow
                                listId={list.id}
                                entry={activeDragItem}
                                orderNumber={orderIndexByItemId.get(activeDragItem.item.id) ?? 1}
                                isCursor={list.cursorItemId === activeDragItem.item.id}
                                isDuplicate={
                                    (activeDragItem.chapter?.id ?? activeDragItem.item.chapterId) !== null &&
                                    stats.duplicateChapterIds.has(
                                        (activeDragItem.chapter?.id ?? activeDragItem.item.chapterId)!,
                                    )
                                }
                                isDragDisabled={false}
                                isOverlay
                                onToggleCompleted={handleToggleCompleted}
                                onSetCursor={handleSetCursor}
                                onRelink={setRelinkingEntry}
                                onMoveToTop={handleMoveToTop}
                                onMoveToBottom={handleMoveToBottom}
                                onRemove={handleRemoveItem}
                            />
                        )}
                    </DndOverlayItem>
                </DndContext>
            )}

            <CreateOrEditReadingListDialog
                open={isEditDialogOpen}
                list={list}
                onClose={() => setIsEditDialogOpen(false)}
                onSubmit={async (values) => {
                    await updateList(list.id, values);
                    Notifications.success(t`Reading list updated`);
                }}
            />

            <ImportReviewDrawer
                open={isImportDrawerOpen}
                onClose={() => setIsImportDrawerOpen(false)}
                onImported={() => {
                    if (listId) {
                        loadListDetail(listId).catch(
                            defaultPromiseErrorHandler('ReadingListDetail::reloadAfterImport'),
                        );
                    }
                }}
            />

            <RelinkItemDialog
                open={relinkingEntry !== null}
                listId={list.id}
                entry={relinkingEntry}
                onClose={() => setRelinkingEntry(null)}
            />

            <PasteReadingOrderDialog
                open={isPasteDialogOpen}
                defaultListId={list.id}
                onClose={() => setIsPasteDialogOpen(false)}
                onImported={(importedId) => {
                    if (importedId === list.id) {
                        loadListDetail(list.id).catch(
                            defaultPromiseErrorHandler('ReadingListDetail::reloadAfterPaste'),
                        );
                    }
                }}
            />
        </Box>
    );
};
