/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import BookmarkIcon from '@mui/icons-material/Bookmark';
import CallMergeIcon from '@mui/icons-material/CallMerge';
import CallSplitIcon from '@mui/icons-material/CallSplit';
import DeleteIcon from '@mui/icons-material/Delete';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import LinkIcon from '@mui/icons-material/Link';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import VerticalAlignBottomIcon from '@mui/icons-material/VerticalAlignBottom';
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import PopupState, { bindMenu, bindTrigger } from 'material-ui-popup-state';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { Menu } from '@/base/components/menu/Menu.tsx';
import { MenuItem } from '@/base/components/menu/MenuItem.tsx';
import { applyStyles } from '@/base/utils/ApplyStyles.ts';
import { Chapters } from '@/features/chapter/services/Chapters.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import type { ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';
import { buildReadingListReaderUrl } from '@/features/readingLists/reader/readingListPlayback.ts';

export interface ReadingListQueueRowProps {
    listId: string;
    entry: ResolvedReadingListItem;
    sortableId?: string;
    orderNumber: number;
    isCursor: boolean;
    isDuplicate: boolean;
    isDragDisabled: boolean;
    isDragging?: boolean;
    isOverlay?: boolean;
    isSelectionMode?: boolean;
    isSelected?: boolean;
    nested?: boolean;
    canSplitBefore?: boolean;
    canMergeWithPrevious?: boolean;
    onToggleSelect?: (itemId: string, shiftKey: boolean) => void;
    onSplitBefore?: (itemId: string) => void;
    onMergeWithPrevious?: (itemId: string) => void;
    onToggleCompleted: (itemId: string, completedInList: boolean) => void;
    onSetCursor: (itemId: string) => void;
    onRelink: (entry: ResolvedReadingListItem) => void;
    onMoveToTop: (itemId: string) => void;
    onMoveToBottom: (itemId: string) => void;
    onRemove: (itemId: string) => void;
}

const getStatusColor = (status: ResolvedReadingListItem['status']): 'success' | 'warning' | 'error' => {
    if (status === 'resolved') {
        return 'success';
    }

    if (status === 'ambiguous') {
        return 'warning';
    }

    return 'error';
};

const ReadingListQueueRowContent = ({
    listId,
    entry,
    orderNumber,
    isCursor,
    isDuplicate,
    isDragDisabled,
    isOverlay = false,
    isSelectionMode = false,
    isSelected = false,
    nested = false,
    canSplitBefore = false,
    canMergeWithPrevious = false,
    dragHandleProps,
    onToggleSelect,
    onSplitBefore,
    onMergeWithPrevious,
    onToggleCompleted,
    onSetCursor,
    onRelink,
    onMoveToTop,
    onMoveToBottom,
    onRemove,
}: ReadingListQueueRowProps & {
    dragHandleProps?: Record<string, unknown>;
}) => {
    const { t } = useLingui();
    const { item, status, manga, chapter, candidates } = entry;

    const rawThumbnailUrl = manga?.thumbnailUrl ?? item.thumbnailUrl;
    const thumbnailUrl = rawThumbnailUrl
        ? Mangas.getThumbnailUrl({
              thumbnailUrl: rawThumbnailUrl,
              sourceId: manga?.sourceId,
          })
        : undefined;

    const displayTitle = manga?.title ?? item.seriesTitle;
    const issueLabel = item.issueNumber ? `#${item.issueNumber}` : null;
    const chapterSubtitle = chapter?.name ?? item.chapterName;
    const scanlator = chapter?.scanlator ?? item.scanlator;
    const isResolved = status === 'resolved' && manga !== null && chapter !== null;

    const statusLabel = (() => {
        if (status === 'resolved') {
            return t`Resolved`;
        }

        if (status === 'ambiguous') {
            const count = candidates.length;
            return t`Ambiguous (${count})`;
        }

        return t`Missing`;
    })();

    return (
        <Card
            variant={isOverlay ? 'elevation' : 'outlined'}
            elevation={isOverlay ? 6 : undefined}
            onClick={
                isSelectionMode && onToggleSelect
                    ? (e) => {
                          e.preventDefault();
                          onToggleSelect(item.id, e.shiftKey);
                      }
                    : undefined
            }
            sx={{
                mx: nested ? 0 : 1,
                my: 0.5,
                ...applyStyles(isSelectionMode, {
                    cursor: 'pointer',
                }),
                ...applyStyles(isSelected, {
                    bgcolor: 'action.selected',
                    borderColor: 'primary.main',
                }),
                ...applyStyles(isCursor, {
                    borderColor: 'primary.main',
                    borderWidth: 2,
                }),
                ...applyStyles(item.completedInList, {
                    opacity: 0.72,
                }),
            }}
        >
            <Stack
                sx={{
                    px: 1,
                    py: nested ? 0.75 : 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 1,
                }}
            >
                {isSelectionMode && onToggleSelect && (
                    <Checkbox
                        size="small"
                        color="primary"
                        checked={isSelected}
                        onClick={(e) => {
                            e.stopPropagation();
                            onToggleSelect(item.id, e.shiftKey);
                        }}
                        slotProps={{
                            input: {
                                'aria-label': t`Select item`,
                            },
                        }}
                    />
                )}

                <IconButton
                    size="small"
                    disabled={isDragDisabled}
                    aria-label={t`Drag to reorder`}
                    onClick={isSelectionMode ? (e) => e.stopPropagation() : undefined}
                    sx={{
                        cursor: isDragDisabled ? 'default' : 'grab',
                        touchAction: 'none',
                    }}
                    {...dragHandleProps}
                >
                    <DragIndicatorIcon fontSize="small" />
                </IconButton>

                <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ minWidth: 32, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                >
                    {`#${orderNumber}`}
                </Typography>

                <Checkbox
                    size="small"
                    checked={item.completedInList}
                    onClick={isSelectionMode ? (e) => e.stopPropagation() : undefined}
                    onChange={(e) => onToggleCompleted(item.id, e.target.checked)}
                    slotProps={{
                        input: {
                            'aria-label': t`Mark completed in reading list`,
                        },
                    }}
                />

                <Avatar
                    variant="rounded"
                    src={thumbnailUrl}
                    alt={displayTitle}
                    sx={{ width: 38, height: 52, flexShrink: 0, bgcolor: 'action.hover' }}
                >
                    <MenuBookIcon fontSize="small" />
                </Avatar>

                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                        <Typography
                            variant="subtitle2"
                            noWrap
                            sx={{
                                maxWidth: '100%',
                                textDecoration: item.completedInList ? 'line-through' : undefined,
                            }}
                        >
                            {issueLabel ? `${displayTitle} ${issueLabel}` : displayTitle}
                        </Typography>
                        {isCursor && <Chip size="small" color="primary" label={t`Current`} />}
                        <Chip size="small" variant="outlined" color={getStatusColor(status)} label={statusLabel} />
                        {isDuplicate && <Chip size="small" variant="outlined" label={t`Duplicate`} />}
                        {isResolved && !manga.inLibrary && (
                            <CustomTooltip
                                title={t`Linked to a copy not in your library — use Relink to switch sources`}
                            >
                                <Chip size="small" variant="outlined" color="warning" label={t`Not in library`} />
                            </CustomTooltip>
                        )}
                        {chapter?.isRead && !item.completedInList && (
                            <Chip size="small" variant="outlined" label={t`Read globally`} />
                        )}
                    </Stack>

                    {(chapterSubtitle || scanlator) && (
                        <Typography variant="body2" color="text.secondary" noWrap>
                            {chapterSubtitle ?? ''}
                            {chapterSubtitle && scanlator ? ' — ' : ''}
                            {scanlator ?? ''}
                        </Typography>
                    )}

                    {item.notes && (
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                            {item.notes}
                        </Typography>
                    )}
                </Box>

                {canSplitBefore && onSplitBefore && !isOverlay && (
                    <CustomTooltip title={t`Split block before this issue`}>
                        <IconButton
                            size="small"
                            aria-label={t`Split block before this issue`}
                            onClick={(e) => {
                                e.stopPropagation();
                                onSplitBefore(item.id);
                            }}
                        >
                            <CallSplitIcon fontSize="small" />
                        </IconButton>
                    </CustomTooltip>
                )}

                {isResolved ? (
                    <CustomTooltip title={t`Open in reader`}>
                        <IconButton
                            component={Link}
                            to={buildReadingListReaderUrl(manga.id, chapter.sourceOrder, listId, item.id)}
                            state={Chapters.getReaderOpenChapterLocationState(chapter, true)}
                            onClick={() => onSetCursor(item.id)}
                            color="primary"
                            aria-label={t`Open in reader`}
                        >
                            <PlayArrowIcon />
                        </IconButton>
                    </CustomTooltip>
                ) : (
                    <Button
                        size="small"
                        variant="outlined"
                        color="warning"
                        startIcon={<LinkIcon />}
                        onClick={() => onRelink(entry)}
                    >
                        {t`Relink`}
                    </Button>
                )}

                {!isOverlay && (
                    <PopupState variant="popover" popupId={`reading-list-row-menu-${item.id}`}>
                        {(popupState) => (
                            <>
                                <IconButton aria-label={t`Item options`} {...bindTrigger(popupState)}>
                                    <MoreVertIcon fontSize="small" />
                                </IconButton>
                                {popupState.isOpen && (
                                    <Menu {...bindMenu(popupState)}>
                                        {(onClose) => (
                                            <>
                                                {canSplitBefore && onSplitBefore && (
                                                    <MenuItem
                                                        Icon={CallSplitIcon}
                                                        title={t`Split block here`}
                                                        onClick={() => {
                                                            onSplitBefore(item.id);
                                                            onClose();
                                                        }}
                                                    />
                                                )}
                                                {canMergeWithPrevious && onMergeWithPrevious && (
                                                    <MenuItem
                                                        Icon={CallMergeIcon}
                                                        title={t`Merge with block above`}
                                                        onClick={() => {
                                                            onMergeWithPrevious(item.id);
                                                            onClose();
                                                        }}
                                                    />
                                                )}
                                                <MenuItem
                                                    Icon={BookmarkIcon}
                                                    title={t`Set as current cursor`}
                                                    onClick={() => {
                                                        onSetCursor(item.id);
                                                        onClose();
                                                    }}
                                                />
                                                <MenuItem
                                                    Icon={LinkIcon}
                                                    title={t`Relink chapter…`}
                                                    onClick={() => {
                                                        onRelink(entry);
                                                        onClose();
                                                    }}
                                                />
                                                <MenuItem
                                                    Icon={VerticalAlignTopIcon}
                                                    title={t`Move to top`}
                                                    disabled={isDragDisabled}
                                                    onClick={() => {
                                                        onMoveToTop(item.id);
                                                        onClose();
                                                    }}
                                                />
                                                <MenuItem
                                                    Icon={VerticalAlignBottomIcon}
                                                    title={t`Move to bottom`}
                                                    disabled={isDragDisabled}
                                                    onClick={() => {
                                                        onMoveToBottom(item.id);
                                                        onClose();
                                                    }}
                                                />
                                                <MenuItem
                                                    Icon={DeleteIcon}
                                                    title={t`Remove from list`}
                                                    onClick={() => {
                                                        onRemove(item.id);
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
        </Card>
    );
};

export const ReadingListQueueRow = memo((props: ReadingListQueueRowProps) => {
    const { entry, sortableId, isDragDisabled, isDragging = false, isOverlay = false } = props;
    const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
        id: sortableId ?? entry.item.id,
        disabled: isDragDisabled || isOverlay,
    });

    if (isOverlay) {
        return <ReadingListQueueRowContent {...props} isOverlay />;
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
            <ReadingListQueueRowContent
                {...props}
                dragHandleProps={isDragDisabled ? undefined : { ...attributes, ...listeners }}
            />
        </Box>
    );
});
