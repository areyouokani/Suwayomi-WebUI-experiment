/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useDroppable } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import DriveFileMoveIcon from '@mui/icons-material/DriveFileMove';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import type { ComponentProps } from 'react';
import { useLingui } from '@lingui/react/macro';
import { FolderCard } from '@/features/folders/components/FolderCard.tsx';

export const FOLDER_NEST_DROPPABLE_PREFIX = 'nest:';

interface SortableFolderCardProps extends Omit<ComponentProps<typeof FolderCard>, 'dragHandleProps' | 'isDragging'> {
    isDragDisabled: boolean;
    activeDragFolderId: string | null;
}

export const SortableFolderCard = ({
    folder,
    isDragDisabled,
    activeDragFolderId,
    ...cardProps
}: SortableFolderCardProps) => {
    const { t } = useLingui();

    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id: folder.id,
        disabled: isDragDisabled,
    });

    const showNestZone = activeDragFolderId !== null && activeDragFolderId !== folder.id && !isDragDisabled;
    const { setNodeRef: setNestRef, isOver: isOverNest } = useDroppable({
        id: `${FOLDER_NEST_DROPPABLE_PREFIX}${folder.id}`,
        disabled: !showNestZone,
    });

    return (
        <Box
            ref={setNodeRef}
            sx={{
                position: 'relative',
                transform: CSS.Transform.toString(transform),
                transition,
                opacity: isDragging ? 0.45 : 1,
                outline: isOverNest ? '2px dashed' : undefined,
                outlineColor: isOverNest ? 'primary.main' : undefined,
                borderRadius: 1,
            }}
        >
            <FolderCard
                {...cardProps}
                folder={folder}
                isDragging={isDragging}
                dragHandleProps={
                    isDragDisabled
                        ? undefined
                        : {
                              ...attributes,
                              ...listeners,
                          }
                }
            />

            {showNestZone && (
                <Box
                    ref={setNestRef}
                    sx={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        pointerEvents: 'none',
                        zIndex: 4,
                    }}
                >
                    <Chip
                        size="small"
                        icon={<DriveFileMoveIcon fontSize="small" />}
                        label={isOverNest ? t`Release to nest inside` : t`Drop to nest`}
                        color={isOverNest ? 'primary' : 'default'}
                        sx={{
                            bgcolor: isOverNest ? 'primary.main' : 'rgba(0, 0, 0, 0.72)',
                            color: '#fff',
                            '& .MuiChip-icon': { color: '#fff' },
                            boxShadow: 2,
                        }}
                    />
                </Box>
            )}
        </Box>
    );
};
