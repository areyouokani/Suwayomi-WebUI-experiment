/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import SortByAlphaIcon from '@mui/icons-material/SortByAlpha';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { DragEndEvent } from '@dnd-kit/core';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useEffect, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import type { FolderLiveMangaInfo, FolderRecord } from '@/features/folders/Folders.types.ts';

interface ReorderFolderSeriesDialogProps {
    open: boolean;
    folder: FolderRecord | null;
    series: readonly FolderLiveMangaInfo[];
    onClose: () => void;
    onSave: (orderedMangaIds: number[]) => Promise<void>;
}

const SortableSeriesRow = ({
    manga,
    index,
    total,
    disabled,
    onMoveUp,
    onMoveDown,
}: {
    manga: FolderLiveMangaInfo;
    index: number;
    total: number;
    disabled: boolean;
    onMoveUp: () => void;
    onMoveDown: () => void;
}) => {
    const { t } = useLingui();
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id: manga.id,
        disabled,
    });

    return (
        <Stack
            ref={setNodeRef}
            direction="row"
            sx={{
                alignItems: 'center',
                gap: 1,
                px: 1,
                py: 0.75,
                border: 1,
                borderColor: 'divider',
                borderRadius: 1,
                bgcolor: 'background.paper',
                transform: CSS.Translate.toString(transform),
                transition,
                opacity: isDragging ? 0.6 : 1,
            }}
        >
            <IconButton
                size="small"
                aria-label={t`Drag to reorder ${manga.title}`}
                disabled={disabled}
                sx={{ cursor: disabled ? 'default' : 'grab', touchAction: 'none' }}
                {...attributes}
                {...listeners}
            >
                <DragIndicatorIcon fontSize="small" />
            </IconButton>
            <Typography variant="caption" color="text.secondary" sx={{ minWidth: 28 }}>
                #{index + 1}
            </Typography>
            <Avatar
                src={manga.thumbnailUrl ?? undefined}
                alt={manga.title}
                variant="rounded"
                sx={{ width: 28, height: 40, flexShrink: 0 }}
            />
            <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
                {manga.title}
            </Typography>
            <CustomTooltip title={t`Move up`} disabled={disabled || index === 0}>
                <span>
                    <IconButton
                        size="small"
                        aria-label={t`Move ${manga.title} up`}
                        disabled={disabled || index === 0}
                        onClick={onMoveUp}
                    >
                        <ArrowUpwardIcon fontSize="small" />
                    </IconButton>
                </span>
            </CustomTooltip>
            <CustomTooltip title={t`Move down`} disabled={disabled || index === total - 1}>
                <span>
                    <IconButton
                        size="small"
                        aria-label={t`Move ${manga.title} down`}
                        disabled={disabled || index === total - 1}
                        onClick={onMoveDown}
                    >
                        <ArrowDownwardIcon fontSize="small" />
                    </IconButton>
                </span>
            </CustomTooltip>
        </Stack>
    );
};

export const ReorderFolderSeriesDialog = ({
    open,
    folder,
    series,
    onClose,
    onSave,
}: ReorderFolderSeriesDialogProps) => {
    const { t } = useLingui();
    const [orderedSeries, setOrderedSeries] = useState<FolderLiveMangaInfo[]>([]);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (open) {
            setOrderedSeries([...series]);
            setIsSaving(false);
        }
    }, [open, series]);

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    if (!folder) {
        return null;
    }

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;
        if (!over || active.id === over.id) {
            return;
        }
        setOrderedSeries((prev) => {
            const oldIndex = prev.findIndex((item) => item.id === Number(active.id));
            const newIndex = prev.findIndex((item) => item.id === Number(over.id));
            if (oldIndex === -1 || newIndex === -1) {
                return prev;
            }
            return arrayMove(prev, oldIndex, newIndex);
        });
    };

    const handleMove = (fromIndex: number, toIndex: number) => {
        setOrderedSeries((prev) => {
            if (toIndex < 0 || toIndex >= prev.length) {
                return prev;
            }
            return arrayMove(prev, fromIndex, toIndex);
        });
    };

    const handleSortAlphabetically = () => {
        setOrderedSeries((prev) => [...prev].sort((a, b) => a.title.localeCompare(b.title)));
    };

    const handleSave = async () => {
        if (isSaving) {
            return;
        }
        setIsSaving(true);
        try {
            await onSave(orderedSeries.map((item) => item.id));
            onClose();
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={open} onClose={isSaving ? undefined : onClose} fullWidth maxWidth="sm">
            <DialogTitle>{t`Reorder series in "${folder.name}"`}</DialogTitle>
            <DialogContent dividers>
                <Stack sx={{ gap: 1 }}>
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                        <Typography variant="caption" color="text.secondary">
                            {t`Saving enables manual order for this folder across all devices.`}
                        </Typography>
                        <Button
                            size="small"
                            variant="text"
                            startIcon={<SortByAlphaIcon fontSize="small" />}
                            disabled={isSaving || orderedSeries.length < 2}
                            onClick={handleSortAlphabetically}
                        >
                            {t`Sort A–Z`}
                        </Button>
                    </Stack>

                    <Box sx={{ maxHeight: 420, overflowY: 'auto', pr: 0.5 }}>
                        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                            <SortableContext
                                items={orderedSeries.map((item) => item.id)}
                                strategy={verticalListSortingStrategy}
                            >
                                <Stack sx={{ gap: 0.75 }}>
                                    {orderedSeries.map((manga, index) => (
                                        <SortableSeriesRow
                                            key={manga.id}
                                            manga={manga}
                                            index={index}
                                            total={orderedSeries.length}
                                            disabled={isSaving}
                                            onMoveUp={() => handleMove(index, index - 1)}
                                            onMoveDown={() => handleMove(index, index + 1)}
                                        />
                                    ))}
                                </Stack>
                            </SortableContext>
                        </DndContext>
                    </Box>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} disabled={isSaving}>
                    {t`Cancel`}
                </Button>
                <Button variant="contained" onClick={() => void handleSave()} disabled={isSaving}>
                    {isSaving ? t`Saving…` : t`Save order`}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
