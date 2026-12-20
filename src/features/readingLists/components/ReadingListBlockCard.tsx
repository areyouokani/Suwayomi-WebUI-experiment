/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import CallMergeIcon from '@mui/icons-material/CallMerge';
import CallSplitIcon from '@mui/icons-material/CallSplit';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import DeleteIcon from '@mui/icons-material/Delete';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import LinkIcon from '@mui/icons-material/Link';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import SelectAllIcon from '@mui/icons-material/SelectAll';
import VerticalAlignBottomIcon from '@mui/icons-material/VerticalAlignBottom';
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import PopupState, { bindMenu, bindTrigger } from 'material-ui-popup-state';
import { memo, useMemo } from 'react';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { Menu } from '@/base/components/menu/Menu.tsx';
import { MenuItem } from '@/base/components/menu/MenuItem.tsx';
import { applyStyles } from '@/base/utils/ApplyStyles.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import type { ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';
import { ReadingListQueueRow } from '@/features/readingLists/components/ReadingListQueueRow.tsx';
import type { ReadingListSeriesBlock } from '@/features/readingLists/utils/readingListBlocks.ts';

export const BLOCK_SORTABLE_PREFIX = 'block:';
export const ITEM_SORTABLE_PREFIX = 'item:';

export const toBlockSortableId = (blockId: string): string => `${BLOCK_SORTABLE_PREFIX}${blockId}`;
export const toItemSortableId = (itemId: string): string => `${ITEM_SORTABLE_PREFIX}${itemId}`;

export interface ReadingListBlockCardProps {
    listId: string;
    block: ReadingListSeriesBlock;
    blockIndex: number;
    totalBlocks: number;
    cursorItemId: string | null;
    orderIndexByItemId: ReadonlyMap<string, number>;
    duplicateChapterIds: ReadonlySet<number>;
    isExpanded: boolean;
    isDragDisabled: boolean;
    isDragging?: boolean;
    activeDragItemId?: string | null;
    isOverlay?: boolean;
    isSelectionMode: boolean;
    selectedItemIds: ReadonlySet<string>;
    onToggleExpand: (blockId: string) => void;
    onToggleSelectBlock: (block: ReadingListSeriesBlock) => void;
    onSelectAllInBlock: (block: ReadingListSeriesBlock) => void;
    onToggleSelectItem: (itemId: string, shiftKey: boolean) => void;
    onSplitBeforeItem: (itemId: string) => void;
    onOpenSplitBlock: (block: ReadingListSeriesBlock) => void;
    onMergeWithPrevious: (blockId: string) => void;
    onMoveBlock: (fromIndex: number, toIndex: number) => void;
    onBulkRelinkBlock: (block: ReadingListSeriesBlock, unresolvedOnly: boolean) => void;
    onSetBlockCompleted: (block: ReadingListSeriesBlock, completed: boolean) => void;
    onRemoveBlock: (block: ReadingListSeriesBlock) => void;
    onToggleCompleted: (itemId: string, completedInList: boolean) => void;
    onSetCursor: (itemId: string) => void;
    onRelinkItem: (entry: ResolvedReadingListItem) => void;
    onMoveItemToTop: (itemId: string) => void;
    onMoveItemToBottom: (itemId: string) => void;
    onRemoveItem: (itemId: string) => void;
}

const ReadingListBlockHeader = ({
    block,
    blockIndex,
    totalBlocks,
    isExpanded,
    isDragDisabled,
    isOverlay = false,
    isSelectionMode,
    selectedItemIds,
    dragHandleProps,
    onToggleExpand,
    onToggleSelectBlock,
    onSelectAllInBlock,
    onOpenSplitBlock,
    onMergeWithPrevious,
    onMoveBlock,
    onBulkRelinkBlock,
    onSetBlockCompleted,
    onRemoveBlock,
}: Pick<
    ReadingListBlockCardProps,
    | 'block'
    | 'blockIndex'
    | 'totalBlocks'
    | 'isExpanded'
    | 'isDragDisabled'
    | 'isOverlay'
    | 'isSelectionMode'
    | 'selectedItemIds'
    | 'onToggleExpand'
    | 'onToggleSelectBlock'
    | 'onSelectAllInBlock'
    | 'onOpenSplitBlock'
    | 'onMergeWithPrevious'
    | 'onMoveBlock'
    | 'onBulkRelinkBlock'
    | 'onSetBlockCompleted'
    | 'onRemoveBlock'
> & {
    dragHandleProps?: Record<string, unknown>;
}) => {
    const { t } = useLingui();

    const thumbnailUrl = block.thumbnailUrl
        ? Mangas.getThumbnailUrl({
              thumbnailUrl: block.thumbnailUrl,
              sourceId: block.sourceId ?? undefined,
          })
        : undefined;

    const unresolvedCount = block.ambiguousCount + block.missingCount;
    const allCompleted = block.entries.length > 0 && block.completedCount === block.entries.length;
    const selectedCount = block.itemIds.reduce((count, id) => count + (selectedItemIds.has(id) ? 1 : 0), 0);
    const allSelected = block.itemIds.length > 0 && selectedCount === block.itemIds.length;
    const someSelected = selectedCount > 0 && !allSelected;

    const orderRangeLabel =
        block.startOrderNumber === block.endOrderNumber
            ? `#${block.startOrderNumber}`
            : `#${block.startOrderNumber}–#${block.endOrderNumber}`;

    return (
        <Stack
            sx={{
                px: 1,
                py: 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 1,
            }}
        >
            {isSelectionMode && (
                <Checkbox
                    size="small"
                    color="primary"
                    checked={allSelected}
                    indeterminate={someSelected}
                    onClick={(e) => {
                        e.stopPropagation();
                        onToggleSelectBlock(block);
                    }}
                    slotProps={{
                        input: {
                            'aria-label': t`Select all items in ${block.seriesTitle}`,
                        },
                    }}
                />
            )}

            <IconButton
                size="small"
                disabled={isDragDisabled}
                aria-label={t`Drag block to reorder`}
                sx={{
                    cursor: isDragDisabled ? 'default' : 'grab',
                    touchAction: 'none',
                }}
                {...dragHandleProps}
            >
                <DragIndicatorIcon fontSize="small" />
            </IconButton>

            <IconButton
                size="small"
                aria-label={isExpanded ? t`Collapse ${block.seriesTitle}` : t`Expand ${block.seriesTitle}`}
                aria-expanded={isExpanded}
                onClick={() => onToggleExpand(block.id)}
            >
                {isExpanded ? <KeyboardArrowDownIcon fontSize="small" /> : <KeyboardArrowRightIcon fontSize="small" />}
            </IconButton>

            <Typography
                variant="caption"
                color="text.secondary"
                sx={{ minWidth: 52, textAlign: 'right', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}
            >
                {orderRangeLabel}
            </Typography>

            <Avatar
                variant="rounded"
                src={thumbnailUrl}
                alt={block.seriesTitle}
                onClick={() => onToggleExpand(block.id)}
                sx={{ width: 38, height: 52, flexShrink: 0, bgcolor: 'action.hover', cursor: 'pointer' }}
            >
                <MenuBookIcon fontSize="small" />
            </Avatar>

            <Box
                onClick={() => onToggleExpand(block.id)}
                sx={{ flexGrow: 1, minWidth: 0, cursor: 'pointer', py: 0.25 }}
            >
                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                    <Typography
                        variant="subtitle2"
                        noWrap
                        sx={{
                            fontWeight: 600,
                            maxWidth: '100%',
                            textDecoration: allCompleted ? 'line-through' : undefined,
                        }}
                    >
                        {block.seriesTitle}
                    </Typography>

                    {block.issueRangeLabel && <Chip size="small" variant="outlined" label={block.issueRangeLabel} />}

                    <Chip
                        size="small"
                        label={plural(block.entries.length, {
                            one: '# item',
                            other: '# items',
                        })}
                    />

                    {block.containsCursor && <Chip size="small" color="primary" label={t`Current`} />}

                    {block.ambiguousCount > 0 && (
                        <Chip
                            size="small"
                            color="warning"
                            variant="outlined"
                            label={t`${block.ambiguousCount} ambiguous`}
                        />
                    )}

                    {block.missingCount > 0 && (
                        <Chip size="small" color="error" variant="outlined" label={t`${block.missingCount} missing`} />
                    )}

                    {block.notInLibraryCount > 0 && (
                        <CustomTooltip
                            title={t`Linked to a series not in your library — use Relink series… to switch sources`}
                        >
                            <Chip
                                size="small"
                                color="warning"
                                variant="outlined"
                                label={
                                    block.notInLibraryCount === block.entries.length
                                        ? t`Not in library`
                                        : t`${block.notInLibraryCount} not in library`
                                }
                            />
                        </CustomTooltip>
                    )}
                </Stack>

                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', mt: 0.25 }}>
                    {t`${block.completedCount} / ${block.entries.length} completed`}
                    {block.sourceName ? ` · ${block.sourceName}` : ''}
                </Typography>
            </Box>

            {unresolvedCount > 0 && !isOverlay && (
                <Button
                    size="small"
                    variant="outlined"
                    color="warning"
                    startIcon={<AutoFixHighIcon fontSize="small" />}
                    onClick={() => onBulkRelinkBlock(block, true)}
                    sx={{ flexShrink: 0 }}
                >
                    {t`Relink (${unresolvedCount})`}
                </Button>
            )}

            {!isOverlay && (
                <PopupState variant="popover" popupId={`reading-list-block-menu-${block.id}`}>
                    {(popupState) => (
                        <>
                            <IconButton aria-label={t`Block options`} {...bindTrigger(popupState)}>
                                <MoreVertIcon fontSize="small" />
                            </IconButton>
                            {popupState.isOpen && (
                                <Menu {...bindMenu(popupState)}>
                                    {(onClose) => (
                                        <>
                                            <MenuItem
                                                Icon={LinkIcon}
                                                title={t`Relink series…`}
                                                onClick={() => {
                                                    onBulkRelinkBlock(block, false);
                                                    onClose();
                                                }}
                                            />
                                            <MenuItem
                                                Icon={CallSplitIcon}
                                                title={t`Split block…`}
                                                onClick={() => {
                                                    onOpenSplitBlock(block);
                                                    onClose();
                                                }}
                                            />
                                            {block.canMergeWithPrevious && (
                                                <MenuItem
                                                    Icon={CallMergeIcon}
                                                    title={t`Merge with block above`}
                                                    onClick={() => {
                                                        onMergeWithPrevious(block.id);
                                                        onClose();
                                                    }}
                                                />
                                            )}
                                            <MenuItem
                                                Icon={allCompleted ? CheckBoxOutlineBlankIcon : CheckBoxIcon}
                                                title={
                                                    allCompleted ? t`Mark block uncompleted` : t`Mark block completed`
                                                }
                                                onClick={() => {
                                                    onSetBlockCompleted(block, !allCompleted);
                                                    onClose();
                                                }}
                                            />
                                            <MenuItem
                                                Icon={SelectAllIcon}
                                                title={t`Select all in block`}
                                                onClick={() => {
                                                    onSelectAllInBlock(block);
                                                    onClose();
                                                }}
                                            />
                                            <Divider />
                                            <MenuItem
                                                Icon={ArrowUpwardIcon}
                                                title={t`Move block up`}
                                                disabled={isDragDisabled || blockIndex === 0}
                                                onClick={() => {
                                                    onMoveBlock(blockIndex, blockIndex - 1);
                                                    onClose();
                                                }}
                                            />
                                            <MenuItem
                                                Icon={ArrowDownwardIcon}
                                                title={t`Move block down`}
                                                disabled={isDragDisabled || blockIndex >= totalBlocks - 1}
                                                onClick={() => {
                                                    onMoveBlock(blockIndex, blockIndex + 1);
                                                    onClose();
                                                }}
                                            />
                                            <MenuItem
                                                Icon={VerticalAlignTopIcon}
                                                title={t`Move block to top`}
                                                disabled={isDragDisabled || blockIndex === 0}
                                                onClick={() => {
                                                    onMoveBlock(blockIndex, 0);
                                                    onClose();
                                                }}
                                            />
                                            <MenuItem
                                                Icon={VerticalAlignBottomIcon}
                                                title={t`Move block to bottom`}
                                                disabled={isDragDisabled || blockIndex >= totalBlocks - 1}
                                                onClick={() => {
                                                    onMoveBlock(blockIndex, totalBlocks - 1);
                                                    onClose();
                                                }}
                                            />
                                            <Divider />
                                            <MenuItem
                                                Icon={DeleteIcon}
                                                title={t`Remove block`}
                                                onClick={() => {
                                                    onRemoveBlock(block);
                                                    onClose();
                                                }}
                                            />
                                        </>
                                    )}
                                </Menu>
                            )}
                        </>
                    )}
                </PopupState>
            )}
        </Stack>
    );
};

export const ReadingListBlockCard = memo((props: ReadingListBlockCardProps) => {
    const {
        listId,
        block,
        cursorItemId,
        orderIndexByItemId,
        duplicateChapterIds,
        isExpanded,
        isDragDisabled,
        isDragging = false,
        activeDragItemId = null,
        isOverlay = false,
        isSelectionMode,
        selectedItemIds,
        onToggleSelectItem,
        onSplitBeforeItem,
        onToggleCompleted,
        onSetCursor,
        onRelinkItem,
        onMoveItemToTop,
        onMoveItemToBottom,
        onRemoveItem,
    } = props;

    const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
        id: toBlockSortableId(block.id),
        disabled: isDragDisabled || isOverlay,
    });

    const allCompleted = block.entries.length > 0 && block.completedCount === block.entries.length;
    const itemSortableIds = useMemo(
        () => block.entries.map((entry) => toItemSortableId(entry.item.id)),
        [block.entries],
    );

    const cardContent = (
        <Card
            variant={isOverlay ? 'elevation' : 'outlined'}
            elevation={isOverlay ? 6 : undefined}
            sx={{
                mx: 1,
                my: 0.75,
                ...applyStyles(block.containsCursor, {
                    borderColor: 'primary.main',
                    borderWidth: 2,
                }),
                ...applyStyles(allCompleted && !isExpanded, {
                    opacity: 0.75,
                }),
            }}
        >
            <ReadingListBlockHeader
                {...props}
                dragHandleProps={isDragDisabled || isOverlay ? undefined : { ...attributes, ...listeners }}
            />

            {isExpanded && !isOverlay && (
                <>
                    <Divider />
                    <Box sx={{ px: 1.5, py: 0.75, bgcolor: 'action.hover' }}>
                        <SortableContext items={itemSortableIds} strategy={verticalListSortingStrategy}>
                            {block.entries.map((entry, idx) => {
                                const effectiveChapterId = entry.chapter?.id ?? entry.item.chapterId;
                                const isDuplicate =
                                    effectiveChapterId !== null && duplicateChapterIds.has(effectiveChapterId);
                                return (
                                    <ReadingListQueueRow
                                        key={entry.item.id}
                                        listId={listId}
                                        entry={entry}
                                        sortableId={toItemSortableId(entry.item.id)}
                                        orderNumber={orderIndexByItemId.get(entry.item.id) ?? idx + 1}
                                        isCursor={cursorItemId === entry.item.id}
                                        isDuplicate={isDuplicate}
                                        isDragDisabled={isDragDisabled}
                                        isDragging={activeDragItemId === entry.item.id}
                                        isSelectionMode={isSelectionMode}
                                        isSelected={selectedItemIds.has(entry.item.id)}
                                        nested
                                        canSplitBefore={idx > 0}
                                        onToggleSelect={onToggleSelectItem}
                                        onSplitBefore={onSplitBeforeItem}
                                        onToggleCompleted={onToggleCompleted}
                                        onSetCursor={onSetCursor}
                                        onRelink={onRelinkItem}
                                        onMoveToTop={onMoveItemToTop}
                                        onMoveToBottom={onMoveItemToBottom}
                                        onRemove={onRemoveItem}
                                    />
                                );
                            })}
                        </SortableContext>
                    </Box>
                </>
            )}
        </Card>
    );

    if (isOverlay) {
        return cardContent;
    }

    return (
        <Box
            ref={setNodeRef}
            sx={{
                transform: CSS.Translate.toString(transform),
                transition,
                ...applyStyles(isDragging, { opacity: 0.25 }),
            }}
        >
            {cardContent}
        </Box>
    );
});
