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
import RefreshIcon from '@mui/icons-material/Refresh';
import UploadIcon from '@mui/icons-material/Upload';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { DragEndEvent } from '@dnd-kit/core';
import { closestCenter, DndContext } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useWindowEvent } from '@mantine/hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { useLocalStorage } from '@/base/hooks/useStorage.tsx';
import { useAppTitleAndAction } from '@/features/navigation-bar/hooks/useAppTitleAndAction.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { DndKitUtil } from '@/lib/dnd-kit/DndKitUtil.ts';
import { DndOverlayItem } from '@/lib/dnd-kit/DndOverlayItem.tsx';
import { VirtuosoPersisted } from '@/lib/virtuoso/Component/VirtuosoPersisted.tsx';
import type { ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';
import { BulkRelinkDialog } from '@/features/readingLists/components/BulkRelinkDialog.tsx';
import { CreateOrEditReadingListDialog } from '@/features/readingLists/components/CreateOrEditReadingListDialog.tsx';
import { ImportReviewDrawer } from '@/features/readingLists/components/ImportReviewDrawer.tsx';
import { PasteReadingOrderDialog } from '@/features/readingLists/components/PasteReadingOrderDialog.tsx';
import {
    BLOCK_SORTABLE_PREFIX,
    ITEM_SORTABLE_PREFIX,
    ReadingListBlockCard,
    toBlockSortableId,
} from '@/features/readingLists/components/ReadingListBlockCard.tsx';
import { ReadingListDetailHeader } from '@/features/readingLists/components/ReadingListDetailHeader.tsx';
import { ReadingListQueueRow } from '@/features/readingLists/components/ReadingListQueueRow.tsx';
import { RelinkItemDialog } from '@/features/readingLists/components/RelinkItemDialog.tsx';
import { SplitBlockDialog } from '@/features/readingLists/components/SplitBlockDialog.tsx';
import { pickResumeReadingListEntry } from '@/features/readingLists/reader/readingListPlayback.ts';
import { downloadReadingListSidecar } from '@/features/readingLists/services/readingListService.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';
import type { ReadingListSeriesBlock, ReadingListViewMode } from '@/features/readingLists/utils/readingListBlocks.ts';
import {
    READING_LIST_VIEW_MODE_STORAGE_KEY,
    buildReadingListBlocks,
    computeBlockMoveTargetIndex,
    normalizeReadingListViewMode,
} from '@/features/readingLists/utils/readingListBlocks.ts';
import type { ReadingListFilterOptions } from '@/features/readingLists/utils/readingListFilters.ts';
import {
    DEFAULT_READING_LIST_FILTER_OPTIONS,
    computeReadingListStats,
    filterResolvedReadingListItems,
    isReadingListFilterActive,
} from '@/features/readingLists/utils/readingListFilters.ts';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';

interface BulkRelinkTargetState {
    entries: ResolvedReadingListItem[] | null;
    title?: string;
}

interface PendingRemoveConfirmation {
    itemIds: string[];
    label: string;
}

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
    const moveItemsBlock = useReadingListsStore((state) => state.moveItemsBlock);
    const toggleItemCompleted = useReadingListsStore((state) => state.toggleItemCompleted);
    const setItemsCompleted = useReadingListsStore((state) => state.setItemsCompleted);
    const setCursor = useReadingListsStore((state) => state.setCursor);
    const removeItem = useReadingListsStore((state) => state.removeItem);
    const removeItems = useReadingListsStore((state) => state.removeItems);
    const exportSidecar = useReadingListsStore((state) => state.exportSidecar);

    const [rawViewMode, setRawViewMode] = useLocalStorage<ReadingListViewMode>(
        READING_LIST_VIEW_MODE_STORAGE_KEY,
        'grouped',
    );
    const viewMode = useMemo(() => normalizeReadingListViewMode(rawViewMode), [rawViewMode]);

    const [filters, setFilters] = useState<ReadingListFilterOptions>(DEFAULT_READING_LIST_FILTER_OPTIONS);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [isImportDrawerOpen, setIsImportDrawerOpen] = useState(false);
    const [isPasteDialogOpen, setIsPasteDialogOpen] = useState(false);
    const [relinkingEntry, setRelinkingEntry] = useState<ResolvedReadingListItem | null>(null);
    const [bulkRelinkTarget, setBulkRelinkTarget] = useState<BulkRelinkTargetState | null>(null);
    const [splittingBlock, setSplittingBlock] = useState<ReadingListSeriesBlock | null>(null);
    const [pendingRemove, setPendingRemove] = useState<PendingRemoveConfirmation | null>(null);

    const [expandedBlockIds, setExpandedBlockIds] = useState<ReadonlySet<string>>(() => new Set());
    const [splitBeforeItemIds, setSplitBeforeItemIds] = useState<ReadonlySet<string>>(() => new Set());

    const [isSelectionMode, setIsSelectionMode] = useState(false);
    const [selectedItemIds, setSelectedItemIds] = useState<ReadonlySet<string>>(() => new Set());
    const [lastSelectedItemId, setLastSelectedItemId] = useState<string | null>(null);

    const [activeDragItem, setActiveDragItem] = useState<ResolvedReadingListItem | null>(null);
    const [activeDragBlock, setActiveDragBlock] = useState<ReadingListSeriesBlock | null>(null);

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

        setExpandedBlockIds(new Set());
        setSplitBeforeItemIds(new Set());
        setSelectedItemIds(new Set());
        setIsSelectionMode(false);
        setLastSelectedItemId(null);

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

    const blocks = useMemo(
        () =>
            buildReadingListBlocks(visibleItems, {
                orderIndexByItemId,
                cursorItemId: list?.cursorItemId ?? null,
                splitBeforeItemIds,
            }),
        [list?.cursorItemId, orderIndexByItemId, splitBeforeItemIds, visibleItems],
    );

    const blockSortableIds = useMemo(() => blocks.map((block) => toBlockSortableId(block.id)), [blocks]);
    const hasCollapsibleBlocks = useMemo(() => blocks.some((block) => block.entries.length > 1), [blocks]);

    const allBlocks = useMemo(
        () =>
            filterActive
                ? buildReadingListBlocks(resolvedItems, {
                      orderIndexByItemId,
                      cursorItemId: list?.cursorItemId ?? null,
                      splitBeforeItemIds,
                  })
                : blocks,
        [blocks, filterActive, list?.cursorItemId, orderIndexByItemId, resolvedItems, splitBeforeItemIds],
    );

    // Prune selection if underlying items were removed
    useEffect(() => {
        if (selectedItemIds.size === 0) {
            return;
        }
        const existingIdSet = new Set(resolvedItems.map((entry) => entry.item.id));
        const surviving = [...selectedItemIds].filter((id) => existingIdSet.has(id));
        if (surviving.length !== selectedItemIds.size) {
            setSelectedItemIds(new Set(surviving));
        }
    }, [resolvedItems, selectedItemIds]);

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

    const handleToggleExpandBlock = useCallback((blockId: string) => {
        setExpandedBlockIds((prev) => {
            const next = new Set(prev);
            if (next.has(blockId)) {
                next.delete(blockId);
            } else {
                next.add(blockId);
            }
            return next;
        });
    }, []);

    const handleExpandAll = useCallback(() => {
        setExpandedBlockIds(new Set(blocks.filter((b) => b.entries.length > 1).map((b) => b.id)));
    }, [blocks]);

    const handleCollapseAll = useCallback(() => {
        setExpandedBlockIds(new Set());
    }, []);

    const handleSplitBeforeItem = useCallback(
        (itemId: string) => {
            const containingBlock = blocks.find((b) => b.itemIds.includes(itemId));
            const wasExpanded = containingBlock ? expandedBlockIds.has(containingBlock.id) : false;

            setSplitBeforeItemIds((prev) => {
                const next = new Set(prev);
                next.add(itemId);
                return next;
            });
            if (wasExpanded) {
                setExpandedBlockIds((prev) => {
                    const next = new Set(prev);
                    next.add(itemId);
                    return next;
                });
            }
            Notifications.info(t`Block split — you can now move each section independently`);
        },
        [blocks, expandedBlockIds, t],
    );

    const handleMergeWithPrevious = useCallback((blockId: string) => {
        setSplitBeforeItemIds((prev) => {
            const next = new Set(prev);
            next.delete(blockId);
            return next;
        });
    }, []);

    const handleMoveBlock = useCallback(
        (fromIndex: number, toIndex: number) => {
            if (!listId || filterActive) {
                return;
            }
            const targetIndex = computeBlockMoveTargetIndex(blocks, fromIndex, toIndex);
            if (targetIndex === null) {
                return;
            }
            const movingBlock = blocks[fromIndex];
            moveItemsBlock(listId, movingBlock.itemIds, targetIndex).catch((err) => {
                Notifications.error(t`Failed to reorder reading list`, getErrorMessage(err));
            });
        },
        [blocks, filterActive, listId, moveItemsBlock, t],
    );

    const handleDragEnd = useCallback(
        (event: DragEndEvent) => {
            const { active, over } = event;
            setActiveDragItem(null);
            setActiveDragBlock(null);

            if (!over || active.id === over.id || filterActive || !listId) {
                return;
            }

            const activeKey = String(active.id);
            const overKey = String(over.id);

            if (viewMode === 'grouped') {
                if (activeKey.startsWith(BLOCK_SORTABLE_PREFIX)) {
                    const activeBlockId = activeKey.slice(BLOCK_SORTABLE_PREFIX.length);
                    const fromBlockIndex = blocks.findIndex((b) => b.id === activeBlockId);
                    if (fromBlockIndex === -1) {
                        return;
                    }

                    let toBlockIndex = -1;
                    if (overKey.startsWith(BLOCK_SORTABLE_PREFIX)) {
                        const overBlockId = overKey.slice(BLOCK_SORTABLE_PREFIX.length);
                        toBlockIndex = blocks.findIndex((b) => b.id === overBlockId);
                    } else if (overKey.startsWith(ITEM_SORTABLE_PREFIX)) {
                        const overItemId = overKey.slice(ITEM_SORTABLE_PREFIX.length);
                        toBlockIndex = blocks.findIndex((b) => b.itemIds.includes(overItemId));
                    }

                    if (toBlockIndex !== -1 && toBlockIndex !== fromBlockIndex) {
                        handleMoveBlock(fromBlockIndex, toBlockIndex);
                    }
                    return;
                }

                if (activeKey.startsWith(ITEM_SORTABLE_PREFIX)) {
                    const activeItemId = activeKey.slice(ITEM_SORTABLE_PREFIX.length);
                    let targetItemId: string | null = null;
                    if (overKey.startsWith(ITEM_SORTABLE_PREFIX)) {
                        targetItemId = overKey.slice(ITEM_SORTABLE_PREFIX.length);
                    } else if (overKey.startsWith(BLOCK_SORTABLE_PREFIX)) {
                        const overBlockId = overKey.slice(BLOCK_SORTABLE_PREFIX.length);
                        const targetBlock = blocks.find((b) => b.id === overBlockId);
                        targetItemId = targetBlock?.itemIds[0] ?? null;
                    }

                    if (!targetItemId || targetItemId === activeItemId) {
                        return;
                    }
                    const newIndex = resolvedItems.findIndex((entry) => entry.item.id === targetItemId);
                    if (newIndex !== -1) {
                        moveItem(listId, activeItemId, newIndex).catch((err) => {
                            Notifications.error(t`Failed to reorder reading list`, getErrorMessage(err));
                        });
                    }
                    return;
                }
            }

            // Flat view item drag
            const newIndex = resolvedItems.findIndex((entry) => entry.item.id === overKey);
            if (newIndex === -1) {
                return;
            }

            moveItem(listId, activeKey, newIndex).catch((err) => {
                Notifications.error(t`Failed to reorder reading list`, getErrorMessage(err));
            });
        },
        [blocks, filterActive, handleMoveBlock, listId, moveItem, resolvedItems, t, viewMode],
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

    const handleSetBlockCompleted = useCallback(
        (block: ReadingListSeriesBlock, completed: boolean) => {
            if (!listId) {
                return;
            }
            setItemsCompleted(listId, block.itemIds, completed).catch((err) => {
                Notifications.error(t`Failed to update item progress`, getErrorMessage(err));
            });
        },
        [listId, setItemsCompleted, t],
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

    const handleRequestRemoveBlock = useCallback(
        (block: ReadingListSeriesBlock) => {
            if (block.itemIds.length <= 1) {
                if (block.itemIds[0]) {
                    handleRemoveItem(block.itemIds[0]);
                }
                return;
            }
            setPendingRemove({
                itemIds: block.itemIds,
                label: `${block.seriesTitle}${block.issueRangeLabel ? ` (${block.issueRangeLabel})` : ''}`,
            });
        },
        [handleRemoveItem],
    );

    const handleConfirmPendingRemove = useCallback(async () => {
        if (!listId || !pendingRemove) {
            return;
        }
        const { itemIds } = pendingRemove;
        setPendingRemove(null);
        try {
            await removeItems(listId, itemIds);
            setSelectedItemIds((prev) => {
                const next = new Set(prev);
                itemIds.forEach((id) => next.delete(id));
                return next;
            });
            Notifications.success(
                plural(itemIds.length, {
                    one: 'Removed # item',
                    other: 'Removed # items',
                }),
            );
        } catch (err) {
            Notifications.error(t`Failed to remove items`, getErrorMessage(err));
        }
    }, [listId, pendingRemove, removeItems, t]);

    const handleToggleSelectItem = useCallback(
        (itemId: string, shiftKey: boolean) => {
            setSelectedItemIds((prev) => {
                const next = new Set(prev);
                if (shiftKey && lastSelectedItemId && lastSelectedItemId !== itemId) {
                    const startIdx = visibleItemIds.indexOf(lastSelectedItemId);
                    const endIdx = visibleItemIds.indexOf(itemId);
                    if (startIdx !== -1 && endIdx !== -1) {
                        const [from, to] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
                        for (let i = from; i <= to; i += 1) {
                            next.add(visibleItemIds[i]);
                        }
                        return next;
                    }
                }

                if (next.has(itemId)) {
                    next.delete(itemId);
                } else {
                    next.add(itemId);
                }
                return next;
            });
            setLastSelectedItemId(itemId);
        },
        [lastSelectedItemId, visibleItemIds],
    );

    const handleToggleSelectBlock = useCallback((block: ReadingListSeriesBlock) => {
        setSelectedItemIds((prev) => {
            const next = new Set(prev);
            const allSelected = block.itemIds.every((id) => next.has(id));
            if (allSelected) {
                block.itemIds.forEach((id) => next.delete(id));
            } else {
                block.itemIds.forEach((id) => next.add(id));
            }
            return next;
        });
    }, []);

    const handleSelectAllInBlock = useCallback((block: ReadingListSeriesBlock) => {
        setIsSelectionMode(true);
        setSelectedItemIds((prev) => {
            const next = new Set(prev);
            block.itemIds.forEach((id) => next.add(id));
            return next;
        });
    }, []);

    const handleExitSelectionMode = useCallback(() => {
        setIsSelectionMode(false);
        setSelectedItemIds(new Set());
        setLastSelectedItemId(null);
    }, []);

    const selectedItemIdsArray = useMemo(
        () => resolvedItems.map((entry) => entry.item.id).filter((id) => selectedItemIds.has(id)),
        [resolvedItems, selectedItemIds],
    );

    const selectedEntries = useMemo(
        () => resolvedItems.filter((entry) => selectedItemIds.has(entry.item.id)),
        [resolvedItems, selectedItemIds],
    );

    const handleMoveSelectedToIndex = useCallback(
        (targetIndexInRemaining: number) => {
            if (!listId || !selectedItemIdsArray.length) {
                return;
            }
            moveItemsBlock(listId, selectedItemIdsArray, targetIndexInRemaining).catch((err) => {
                Notifications.error(t`Failed to reorder reading list`, getErrorMessage(err));
            });
        },
        [listId, moveItemsBlock, selectedItemIdsArray, t],
    );

    const handleMoveSelectedBeforeBlock = useCallback(
        (targetBlock: ReadingListSeriesBlock) => {
            if (!listId || !selectedItemIdsArray.length) {
                return;
            }
            const remainingItems = resolvedItems.filter((entry) => !selectedItemIds.has(entry.item.id));
            const firstRemainingInBlock = targetBlock.itemIds.find((id) => !selectedItemIds.has(id));
            const targetIndex = firstRemainingInBlock
                ? remainingItems.findIndex((entry) => entry.item.id === firstRemainingInBlock)
                : remainingItems.length;
            moveItemsBlock(
                listId,
                selectedItemIdsArray,
                targetIndex === -1 ? remainingItems.length : targetIndex,
            ).catch((err) => {
                Notifications.error(t`Failed to reorder reading list`, getErrorMessage(err));
            });
        },
        [listId, moveItemsBlock, resolvedItems, selectedItemIds, selectedItemIdsArray, t],
    );

    const handleBulkRelinkBlock = useCallback((block: ReadingListSeriesBlock, unresolvedOnly: boolean) => {
        const entries = unresolvedOnly ? block.entries.filter((entry) => entry.status !== 'resolved') : block.entries;
        setBulkRelinkTarget({
            entries: entries.length > 0 ? entries : block.entries,
            title: block.seriesTitle,
        });
    }, []);

    if (isLoadingDetail && !list) {
        return <LoadingPlaceholder />;
    }

    if (!list) {
        return <EmptyViewAbsoluteCentered message={t`Reading list not found`} />;
    }

    return (
        <Box sx={{ pb: 4 }}>
            <ReadingListDetailHeader
                list={list}
                stats={stats}
                resumeEntry={resumeEntry}
                filters={filters}
                filterActive={filterActive}
                onChangeFilters={setFilters}
                hasItems={resolvedItems.length > 0}
                totalItemCount={resolvedItems.length}
                viewMode={viewMode}
                onChangeViewMode={setRawViewMode}
                hasCollapsibleBlocks={hasCollapsibleBlocks}
                onExpandAll={handleExpandAll}
                onCollapseAll={handleCollapseAll}
                isSelectionMode={isSelectionMode}
                selectedCount={selectedItemIds.size}
                visibleItemCount={visibleItemIds.length}
                allBlocks={allBlocks}
                onEnterSelectionMode={() => setIsSelectionMode(true)}
                onExitSelectionMode={handleExitSelectionMode}
                onSelectAllVisible={() => setSelectedItemIds(new Set(visibleItemIds))}
                onClearSelection={() => setSelectedItemIds(new Set())}
                onMoveSelectedToTop={() => handleMoveSelectedToIndex(0)}
                onMoveSelectedToBottom={() =>
                    handleMoveSelectedToIndex(Math.max(0, resolvedItems.length - selectedItemIdsArray.length))
                }
                onMoveSelectedBeforeBlock={handleMoveSelectedBeforeBlock}
                onSetSelectedCompleted={(completed) =>
                    setItemsCompleted(list.id, selectedItemIdsArray, completed).catch((err) => {
                        Notifications.error(t`Failed to update item progress`, getErrorMessage(err));
                    })
                }
                onBulkRelinkAllUnresolved={() => setBulkRelinkTarget({ entries: null })}
                onBulkRelinkSelected={() =>
                    setBulkRelinkTarget({
                        entries: selectedEntries,
                        title: t`Selected items`,
                    })
                }
                onRequestRemoveSelected={() =>
                    setPendingRemove({
                        itemIds: selectedItemIdsArray,
                        label: plural(selectedItemIdsArray.length, {
                            one: '# selected item',
                            other: '# selected items',
                        }),
                    })
                }
                onSetCursor={handleSetCursor}
            />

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

            {visibleItems.length > 0 && viewMode === 'grouped' && (
                <DndContext
                    sensors={dndSensors}
                    collisionDetection={closestCenter}
                    onDragStart={(event) => {
                        const activeKey = String(event.active.id);
                        if (activeKey.startsWith(BLOCK_SORTABLE_PREFIX)) {
                            const blockId = activeKey.slice(BLOCK_SORTABLE_PREFIX.length);
                            setActiveDragBlock(blocks.find((b) => b.id === blockId) ?? null);
                            setActiveDragItem(null);
                        } else if (activeKey.startsWith(ITEM_SORTABLE_PREFIX)) {
                            const itemId = activeKey.slice(ITEM_SORTABLE_PREFIX.length);
                            setActiveDragItem(visibleItems.find((e) => e.item.id === itemId) ?? null);
                            setActiveDragBlock(null);
                        }
                    }}
                    onDragEnd={handleDragEnd}
                    onDragCancel={() => {
                        setActiveDragItem(null);
                        setActiveDragBlock(null);
                    }}
                    onDragAbort={() => {
                        setActiveDragItem(null);
                        setActiveDragBlock(null);
                    }}
                >
                    <SortableContext items={blockSortableIds} strategy={verticalListSortingStrategy}>
                        <VirtuosoPersisted
                            persistKey={`reading-list-blocks-${listId}`}
                            useWindowScroll
                            totalCount={blocks.length}
                            overscan={window.innerHeight * 0.5}
                            computeItemKey={(index) => blocks[index].id}
                            itemContent={(index) => {
                                const block = blocks[index];
                                if (block.entries.length === 1) {
                                    const [entry] = block.entries;
                                    const effectiveChapterId = entry.chapter?.id ?? entry.item.chapterId;
                                    const isDuplicate =
                                        effectiveChapterId !== null &&
                                        stats.duplicateChapterIds.has(effectiveChapterId);
                                    return (
                                        <ReadingListQueueRow
                                            listId={list.id}
                                            entry={entry}
                                            sortableId={toBlockSortableId(block.id)}
                                            orderNumber={orderIndexByItemId.get(entry.item.id) ?? index + 1}
                                            isCursor={list.cursorItemId === entry.item.id}
                                            isDuplicate={isDuplicate}
                                            isDragDisabled={filterActive}
                                            isDragging={activeDragBlock?.id === block.id}
                                            isSelectionMode={isSelectionMode}
                                            isSelected={selectedItemIds.has(entry.item.id)}
                                            canMergeWithPrevious={block.canMergeWithPrevious}
                                            onToggleSelect={handleToggleSelectItem}
                                            onMergeWithPrevious={handleMergeWithPrevious}
                                            onToggleCompleted={handleToggleCompleted}
                                            onSetCursor={handleSetCursor}
                                            onRelink={setRelinkingEntry}
                                            onMoveToTop={handleMoveToTop}
                                            onMoveToBottom={handleMoveToBottom}
                                            onRemove={handleRemoveItem}
                                        />
                                    );
                                }

                                return (
                                    <ReadingListBlockCard
                                        listId={list.id}
                                        block={block}
                                        blockIndex={index}
                                        totalBlocks={blocks.length}
                                        cursorItemId={list.cursorItemId}
                                        orderIndexByItemId={orderIndexByItemId}
                                        duplicateChapterIds={stats.duplicateChapterIds}
                                        isExpanded={expandedBlockIds.has(block.id)}
                                        isDragDisabled={filterActive}
                                        isDragging={activeDragBlock?.id === block.id}
                                        activeDragItemId={activeDragItem?.item.id ?? null}
                                        isSelectionMode={isSelectionMode}
                                        selectedItemIds={selectedItemIds}
                                        onToggleExpand={handleToggleExpandBlock}
                                        onToggleSelectBlock={handleToggleSelectBlock}
                                        onSelectAllInBlock={handleSelectAllInBlock}
                                        onToggleSelectItem={handleToggleSelectItem}
                                        onSplitBeforeItem={handleSplitBeforeItem}
                                        onOpenSplitBlock={setSplittingBlock}
                                        onMergeWithPrevious={handleMergeWithPrevious}
                                        onMoveBlock={handleMoveBlock}
                                        onBulkRelinkBlock={handleBulkRelinkBlock}
                                        onSetBlockCompleted={handleSetBlockCompleted}
                                        onRemoveBlock={handleRequestRemoveBlock}
                                        onToggleCompleted={handleToggleCompleted}
                                        onSetCursor={handleSetCursor}
                                        onRelinkItem={setRelinkingEntry}
                                        onMoveItemToTop={handleMoveToTop}
                                        onMoveItemToBottom={handleMoveToBottom}
                                        onRemoveItem={handleRemoveItem}
                                    />
                                );
                            }}
                        />
                    </SortableContext>

                    <DndOverlayItem isActive={activeDragBlock !== null || activeDragItem !== null}>
                        {activeDragBlock && activeDragBlock.entries.length === 1 && (
                            <ReadingListQueueRow
                                listId={list.id}
                                entry={activeDragBlock.entries[0]}
                                orderNumber={orderIndexByItemId.get(activeDragBlock.entries[0].item.id) ?? 1}
                                isCursor={list.cursorItemId === activeDragBlock.entries[0].item.id}
                                isDuplicate={false}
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
                        {activeDragBlock && activeDragBlock.entries.length > 1 && (
                            <ReadingListBlockCard
                                listId={list.id}
                                block={activeDragBlock}
                                blockIndex={0}
                                totalBlocks={blocks.length}
                                cursorItemId={list.cursorItemId}
                                orderIndexByItemId={orderIndexByItemId}
                                duplicateChapterIds={stats.duplicateChapterIds}
                                isExpanded={false}
                                isDragDisabled={false}
                                isOverlay
                                isSelectionMode={false}
                                selectedItemIds={selectedItemIds}
                                onToggleExpand={handleToggleExpandBlock}
                                onToggleSelectBlock={handleToggleSelectBlock}
                                onSelectAllInBlock={handleSelectAllInBlock}
                                onToggleSelectItem={handleToggleSelectItem}
                                onSplitBeforeItem={handleSplitBeforeItem}
                                onOpenSplitBlock={setSplittingBlock}
                                onMergeWithPrevious={handleMergeWithPrevious}
                                onMoveBlock={handleMoveBlock}
                                onBulkRelinkBlock={handleBulkRelinkBlock}
                                onSetBlockCompleted={handleSetBlockCompleted}
                                onRemoveBlock={handleRequestRemoveBlock}
                                onToggleCompleted={handleToggleCompleted}
                                onSetCursor={handleSetCursor}
                                onRelinkItem={setRelinkingEntry}
                                onMoveItemToTop={handleMoveToTop}
                                onMoveItemToBottom={handleMoveToBottom}
                                onRemoveItem={handleRemoveItem}
                            />
                        )}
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

            {visibleItems.length > 0 && viewMode === 'flat' && (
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
                                        isSelectionMode={isSelectionMode}
                                        isSelected={selectedItemIds.has(entry.item.id)}
                                        onToggleSelect={handleToggleSelectItem}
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

            <BulkRelinkDialog
                open={bulkRelinkTarget !== null}
                listId={list.id}
                targetEntries={bulkRelinkTarget?.entries ?? null}
                targetTitle={bulkRelinkTarget?.title}
                onClose={() => setBulkRelinkTarget(null)}
            />

            <SplitBlockDialog
                open={splittingBlock !== null}
                block={splittingBlock}
                onSplitBefore={handleSplitBeforeItem}
                onClose={() => setSplittingBlock(null)}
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

            <Dialog open={pendingRemove !== null} onClose={() => setPendingRemove(null)} maxWidth="xs" fullWidth>
                <DialogTitle>{t`Remove items from list?`}</DialogTitle>
                <DialogContent>
                    <Typography variant="body2">
                        {pendingRemove
                            ? plural(pendingRemove.itemIds.length, {
                                  one: `Remove # item (${pendingRemove.label}) from "${list.name}"?`,
                                  other: `Remove # items (${pendingRemove.label}) from "${list.name}"?`,
                              })
                            : ''}
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setPendingRemove(null)}>{t`Cancel`}</Button>
                    <Button color="error" variant="contained" onClick={() => void handleConfirmPendingRemove()}>
                        {t`Remove`}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};
