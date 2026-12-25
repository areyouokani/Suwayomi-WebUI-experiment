/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import AccountTreeIcon from '@mui/icons-material/AccountTree';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import AutoAwesomeMotionIcon from '@mui/icons-material/AutoAwesomeMotion';
import CheckIcon from '@mui/icons-material/Check';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import DownloadIcon from '@mui/icons-material/Download';
import FolderOffIcon from '@mui/icons-material/FolderOff';
import GridViewIcon from '@mui/icons-material/GridView';
import LayersIcon from '@mui/icons-material/Layers';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import ReorderIcon from '@mui/icons-material/Reorder';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import UploadIcon from '@mui/icons-material/Upload';
import Box from '@mui/material/Box';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PopupState, { bindMenu, bindTrigger } from 'material-ui-popup-state';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { CustomIconButton } from '@/base/components/buttons/CustomIconButton.tsx';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { Menu } from '@/base/components/menu/Menu.tsx';
import { MenuItem } from '@/base/components/menu/MenuItem.tsx';
import type { FolderRecord, FolderThumbnailStyle } from '@/features/folders/Folders.types.ts';

interface LibraryFolderBarProps {
    categoryName: string;
    ancestors: readonly FolderRecord[];
    activeFolderId: string | null;
    categoryHasFolders: boolean;
    hasAnyFolders: boolean;
    includeSubfolders: boolean;
    flatView: boolean;
    isManualSort: boolean;
    canReorderSeries: boolean;
    thumbnailStyle: FolderThumbnailStyle;
    dormantCount: number;
    onNavigateFolder: (folderId: string | null) => void;
    onToggleIncludeSubfolders: () => void;
    onToggleFlatView: () => void;
    onToggleManualSort: () => void;
    onOpenReorderSeries: () => void;
    onChangeThumbnailStyle: (style: FolderThumbnailStyle) => void;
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
    isManualSort,
    canReorderSeries,
    thumbnailStyle,
    dormantCount,
    onNavigateFolder,
    onToggleIncludeSubfolders,
    onToggleFlatView,
    onToggleManualSort,
    onOpenReorderSeries,
    onChangeThumbnailStyle,
    onCreateFolder,
    onImportJson,
    onExportJson,
    onOpenPruneDormant,
}: LibraryFolderBarProps) => {
    const { t } = useLingui();

    const parentFolderId = ancestors.length >= 2 ? ancestors[ancestors.length - 2].id : null;
    const canGoUp = Boolean(activeFolderId && !flatView);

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
                    <CustomTooltip title={t`Up one folder`} disabled={!canGoUp}>
                        <Box component="span" sx={{ display: 'inline-flex', flexShrink: 0 }}>
                            <CustomIconButton
                                size="small"
                                variant="outlined"
                                color="inherit"
                                disabled={!canGoUp}
                                aria-label={t`Up one folder`}
                                onClick={() => onNavigateFolder(parentFolderId)}
                                sx={{ px: 0.75, minHeight: 30, borderColor: 'divider' }}
                            >
                                <ArrowUpwardIcon fontSize="small" />
                            </CustomIconButton>
                        </Box>
                    </CustomTooltip>

                    <Breadcrumbs
                        separator={<NavigateNextIcon fontSize="small" />}
                        aria-label={t`Folder breadcrumb`}
                        sx={{ '& .MuiBreadcrumbs-ol': { flexWrap: 'wrap', alignItems: 'center' } }}
                    >
                        {ancestors.length === 0 || flatView ? (
                            <Typography variant="body2" color="text.primary" sx={{ fontWeight: 500 }}>
                                {categoryName}
                            </Typography>
                        ) : (
                            <Link
                                component="button"
                                type="button"
                                underline="hover"
                                color="text.secondary"
                                variant="body2"
                                onClick={() => onNavigateFolder(null)}
                                sx={{ fontWeight: 500, verticalAlign: 'baseline' }}
                            >
                                {categoryName}
                            </Link>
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
                                    <Link
                                        key={folder.id}
                                        component="button"
                                        type="button"
                                        underline="hover"
                                        color="text.secondary"
                                        variant="body2"
                                        onClick={() => onNavigateFolder(folder.id)}
                                        sx={{ fontWeight: 500, verticalAlign: 'baseline' }}
                                    >
                                        {folder.name}
                                    </Link>
                                );
                            })}
                    </Breadcrumbs>

                    {dormantCount > 0 && (
                        <CustomTooltip
                            title={t`Series previously assigned to folders in this category that are no longer in the category (click to review or prune)`}
                        >
                            <Button
                                size="small"
                                variant="outlined"
                                color="warning"
                                onClick={onOpenPruneDormant}
                                sx={{ minHeight: 30 }}
                            >
                                {plural(dormantCount, {
                                    one: '# dormant',
                                    other: '# dormant',
                                })}
                            </Button>
                        </CustomTooltip>
                    )}
                </Stack>

                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                    {activeFolderId && !flatView && !includeSubfolders && (
                        <>
                            <Button
                                size="small"
                                variant={isManualSort ? 'contained' : 'outlined'}
                                color={isManualSort ? 'primary' : 'inherit'}
                                aria-pressed={isManualSort}
                                startIcon={<SwapVertIcon fontSize="small" />}
                                onClick={onToggleManualSort}
                                sx={{
                                    minHeight: 30,
                                    borderColor: isManualSort ? undefined : 'divider',
                                }}
                            >
                                {t`Manual order`}
                            </Button>
                            {canReorderSeries && (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="inherit"
                                    startIcon={<ReorderIcon fontSize="small" />}
                                    onClick={onOpenReorderSeries}
                                    sx={{ minHeight: 30, borderColor: 'divider' }}
                                >
                                    {t`Reorder`}
                                </Button>
                            )}
                        </>
                    )}

                    {activeFolderId && !flatView && (
                        <Button
                            size="small"
                            variant={includeSubfolders ? 'contained' : 'outlined'}
                            color={includeSubfolders ? 'primary' : 'inherit'}
                            aria-pressed={includeSubfolders}
                            startIcon={<AccountTreeIcon fontSize="small" />}
                            onClick={onToggleIncludeSubfolders}
                            sx={{
                                minHeight: 30,
                                borderColor: includeSubfolders ? undefined : 'divider',
                            }}
                        >
                            {t`Include subfolders`}
                        </Button>
                    )}

                    {categoryHasFolders && (
                        <Button
                            size="small"
                            variant={flatView ? 'contained' : 'outlined'}
                            color={flatView ? 'primary' : 'inherit'}
                            aria-pressed={flatView}
                            startIcon={<FolderOffIcon fontSize="small" />}
                            onClick={onToggleFlatView}
                            sx={{
                                minHeight: 30,
                                borderColor: flatView ? undefined : 'divider',
                            }}
                        >
                            {t`Flat view`}
                        </Button>
                    )}

                    <Button
                        size="small"
                        variant="outlined"
                        startIcon={<CreateNewFolderIcon fontSize="small" />}
                        onClick={onCreateFolder}
                        sx={{ minHeight: 30 }}
                    >
                        {t`New folder`}
                    </Button>

                    {hasAnyFolders && (
                        <PopupState variant="popover" popupId="folder-thumbnail-style-menu">
                            {(popupState) => (
                                <>
                                    <CustomTooltip title={t`Folder cover style`}>
                                        <CustomIconButton
                                            size="small"
                                            variant="outlined"
                                            color="inherit"
                                            aria-label={t`Folder cover style`}
                                            sx={{ px: 0.75, minHeight: 30, borderColor: 'divider' }}
                                            {...bindTrigger(popupState)}
                                        >
                                            <AutoAwesomeMotionIcon fontSize="small" />
                                        </CustomIconButton>
                                    </CustomTooltip>
                                    {popupState.isOpen && (
                                        <Menu {...bindMenu(popupState)}>
                                            {(onClose) => (
                                                <>
                                                    <MenuItem
                                                        Icon={
                                                            thumbnailStyle === 'comic_stack'
                                                                ? CheckIcon
                                                                : AutoAwesomeMotionIcon
                                                        }
                                                        selected={thumbnailStyle === 'comic_stack'}
                                                        title={t`Comic stack`}
                                                        onClick={() => {
                                                            onChangeThumbnailStyle('comic_stack');
                                                            onClose();
                                                        }}
                                                    />
                                                    <MenuItem
                                                        Icon={thumbnailStyle === 'deck_stack' ? CheckIcon : LayersIcon}
                                                        selected={thumbnailStyle === 'deck_stack'}
                                                        title={t`Card deck`}
                                                        onClick={() => {
                                                            onChangeThumbnailStyle('deck_stack');
                                                            onClose();
                                                        }}
                                                    />
                                                    <MenuItem
                                                        Icon={thumbnailStyle === 'grid' ? CheckIcon : GridViewIcon}
                                                        selected={thumbnailStyle === 'grid'}
                                                        title={t`Cover grid`}
                                                        onClick={() => {
                                                            onChangeThumbnailStyle('grid');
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

                    <CustomTooltip title={t`Import folders JSON`}>
                        <CustomIconButton
                            size="small"
                            variant="outlined"
                            color="inherit"
                            aria-label={t`Import folders JSON`}
                            onClick={onImportJson}
                            sx={{ px: 0.75, minHeight: 30, borderColor: 'divider' }}
                        >
                            <UploadIcon fontSize="small" />
                        </CustomIconButton>
                    </CustomTooltip>

                    {hasAnyFolders && (
                        <CustomTooltip title={t`Export folders JSON`}>
                            <CustomIconButton
                                size="small"
                                variant="outlined"
                                color="inherit"
                                aria-label={t`Export folders JSON`}
                                onClick={onExportJson}
                                sx={{ px: 0.75, minHeight: 30, borderColor: 'divider' }}
                            >
                                <DownloadIcon fontSize="small" />
                            </CustomIconButton>
                        </CustomTooltip>
                    )}
                </Stack>
            </Stack>
        </Paper>
    );
};
