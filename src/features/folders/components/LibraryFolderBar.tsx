/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useDroppable } from '@dnd-kit/core';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import DownloadIcon from '@mui/icons-material/Download';
import FolderOffIcon from '@mui/icons-material/FolderOff';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import UploadIcon from '@mui/icons-material/Upload';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import type { FolderRecord } from '@/features/folders/Folders.types.ts';

export const FOLDER_BREADCRUMB_DROPPABLE_PREFIX = 'breadcrumb:';

const DroppableBreadcrumbTarget = ({
    droppableId,
    enabled,
    label,
    onClick,
}: {
    droppableId: string;
    enabled: boolean;
    label: string;
    onClick: () => void;
}) => {
    const { setNodeRef, isOver } = useDroppable({
        id: droppableId,
        disabled: !enabled,
    });

    return (
        <Link
            ref={setNodeRef}
            component="button"
            type="button"
            underline="hover"
            color={isOver ? 'primary' : 'inherit'}
            variant="body2"
            onClick={onClick}
            sx={{
                px: enabled ? 0.75 : 0,
                py: enabled ? 0.25 : 0,
                borderRadius: 1,
                bgcolor: isOver ? 'action.selected' : undefined,
                outline: enabled ? '1px dashed' : undefined,
                outlineColor: isOver ? 'primary.main' : 'divider',
            }}
        >
            {label}
        </Link>
    );
};

interface LibraryFolderBarProps {
    categoryName: string;
    ancestors: readonly FolderRecord[];
    activeFolderId: string | null;
    categoryHasFolders: boolean;
    hasAnyFolders: boolean;
    includeSubfolders: boolean;
    flatView: boolean;
    dormantCount: number;
    isDraggingFolder?: boolean;
    onNavigateFolder: (folderId: string | null) => void;
    onToggleIncludeSubfolders: () => void;
    onToggleFlatView: () => void;
    onCreateFolder: () => void;
    onImportJson: () => void;
    onExportJson: () => void;
    onOpenPruneDormant?: () => void;
}

export const LibraryFolderBar = ({
    categoryName,
    ancestors,
    activeFolderId,
    categoryHasFolders,
    hasAnyFolders,
    includeSubfolders,
    flatView,
    dormantCount,
    isDraggingFolder = false,
    onNavigateFolder,
    onToggleIncludeSubfolders,
    onToggleFlatView,
    onCreateFolder,
    onImportJson,
    onExportJson,
    onOpenPruneDormant,
}: LibraryFolderBarProps) => {
    const { t } = useLingui();

    const parentFolderId = ancestors.length >= 2 ? ancestors[ancestors.length - 2].id : null;

    return (
        <Paper
            square
            variant="outlined"
            sx={{
                px: 2,
                py: 1,
                borderLeft: 0,
                borderRight: 0,
                borderTop: 0,
            }}
        >
            <Stack
                sx={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1,
                }}
            >
                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                    {activeFolderId && !flatView && (
                        <CustomTooltip title={t`Up one folder`}>
                            <IconButton
                                size="small"
                                aria-label={t`Up one folder`}
                                onClick={() => onNavigateFolder(parentFolderId)}
                            >
                                <ArrowUpwardIcon fontSize="small" />
                            </IconButton>
                        </CustomTooltip>
                    )}

                    <Breadcrumbs
                        separator={<NavigateNextIcon fontSize="small" />}
                        aria-label={t`Folder breadcrumb`}
                        sx={{ '& .MuiBreadcrumbs-ol': { flexWrap: 'wrap' } }}
                    >
                        {ancestors.length === 0 || flatView ? (
                            <Typography variant="body2" color="text.primary" sx={{ fontWeight: 500 }}>
                                {categoryName}
                            </Typography>
                        ) : (
                            <DroppableBreadcrumbTarget
                                droppableId={`${FOLDER_BREADCRUMB_DROPPABLE_PREFIX}root`}
                                enabled={isDraggingFolder}
                                label={categoryName}
                                onClick={() => onNavigateFolder(null)}
                            />
                        )}

                        {!flatView &&
                            ancestors.map((folder, index) => {
                                const isLast = index === ancestors.length - 1;
                                if (isLast) {
                                    return (
                                        <Typography
                                            key={folder.id}
                                            variant="body2"
                                            color="text.primary"
                                            sx={{ fontWeight: 600 }}
                                        >
                                            {folder.name}
                                        </Typography>
                                    );
                                }

                                return (
                                    <DroppableBreadcrumbTarget
                                        key={folder.id}
                                        droppableId={`${FOLDER_BREADCRUMB_DROPPABLE_PREFIX}${folder.id}`}
                                        enabled={isDraggingFolder}
                                        label={folder.name}
                                        onClick={() => onNavigateFolder(folder.id)}
                                    />
                                );
                            })}
                    </Breadcrumbs>

                    {dormantCount > 0 && (
                        <CustomTooltip
                            title={t`Series previously assigned to folders in this category that are no longer in the category (click to review or prune)`}
                        >
                            <Chip
                                size="small"
                                variant="outlined"
                                onClick={onOpenPruneDormant}
                                label={plural(dormantCount, {
                                    one: '# dormant',
                                    other: '# dormant',
                                })}
                            />
                        </CustomTooltip>
                    )}
                </Stack>

                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                    {activeFolderId && !flatView && (
                        <Chip
                            size="small"
                            icon={<AccountTreeIcon fontSize="small" />}
                            label={t`Include subfolders`}
                            color={includeSubfolders ? 'primary' : 'default'}
                            variant={includeSubfolders ? 'filled' : 'outlined'}
                            onClick={onToggleIncludeSubfolders}
                        />
                    )}

                    {categoryHasFolders && (
                        <Chip
                            size="small"
                            icon={<FolderOffIcon fontSize="small" />}
                            label={t`Flat view`}
                            color={flatView ? 'primary' : 'default'}
                            variant={flatView ? 'filled' : 'outlined'}
                            onClick={onToggleFlatView}
                        />
                    )}

                    <Button
                        size="small"
                        variant="outlined"
                        startIcon={<CreateNewFolderIcon fontSize="small" />}
                        onClick={onCreateFolder}
                    >
                        {t`New folder`}
                    </Button>

                    <CustomTooltip title={t`Import folders JSON`}>
                        <IconButton size="small" aria-label={t`Import folders JSON`} onClick={onImportJson}>
                            <UploadIcon fontSize="small" />
                        </IconButton>
                    </CustomTooltip>

                    {hasAnyFolders && (
                        <CustomTooltip title={t`Export folders JSON`}>
                            <IconButton size="small" aria-label={t`Export folders JSON`} onClick={onExportJson}>
                                <DownloadIcon fontSize="small" />
                            </IconButton>
                        </CustomTooltip>
                    )}
                </Stack>
            </Stack>
        </Paper>
    );
};
