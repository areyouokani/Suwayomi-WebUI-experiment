/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CollectionsBookmarkIcon from '@mui/icons-material/CollectionsBookmark';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import DeleteIcon from '@mui/icons-material/Delete';
import DownloadIcon from '@mui/icons-material/Download';
import DriveFileMoveIcon from '@mui/icons-material/DriveFileMove';
import EditIcon from '@mui/icons-material/Edit';
import FolderIcon from '@mui/icons-material/Folder';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PopupState, { bindMenu, bindTrigger } from 'material-ui-popup-state';
import { memo } from 'react';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { GridLayout } from '@/base/Base.types.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { Menu } from '@/base/components/menu/Menu.tsx';
import { MenuItem } from '@/base/components/menu/MenuItem.tsx';
import { TypographyMaxLines } from '@/base/components/texts/TypographyMaxLines.tsx';
import type { FolderRecord, FolderStats, FolderThumbnailStyle } from '@/features/folders/Folders.types.ts';
import { FolderThumbnailPreview } from '@/features/folders/components/FolderThumbnailPreview.tsx';
import { DEFAULT_FOLDER_THUMBNAIL_STYLE } from '@/features/folders/utils/folderThumbnailStyle.ts';
import { MANGA_COVER_ASPECT_RATIO } from '@/features/manga/Manga.constants.ts';

const EMPTY_FOLDER_STATS: FolderStats = {
    directSeriesCount: 0,
    recursiveSeriesCount: 0,
    directSubfolderCount: 0,
    recursiveUnreadCount: 0,
    recursiveTotalChapters: 0,
    latestDateAddedAt: 0,
    latestLastReadAt: 0,
    latestFetchedChapterAt: 0,
    latestUploadedChapterAt: 0,
    mosaicThumbnails: [],
    dormantDirectCount: 0,
    dormantRecursiveCount: 0,
};

interface FolderCardProps {
    folder: FolderRecord;
    stats?: FolderStats;
    gridLayout: GridLayout;
    thumbnailStyle?: FolderThumbnailStyle;
    showUnreadBadge?: boolean;
    onOpen: (folder: FolderRecord) => void;
    onCreateSubfolder: (parentFolder: FolderRecord) => void;
    onEdit: (folder: FolderRecord) => void;
    onMove: (folder: FolderRecord) => void;
    onExport: (folder: FolderRecord) => void;
    onDelete: (folder: FolderRecord) => void;
}

const FolderSplitBadge = ({
    unreadCount,
    showUnreadBadge,
    seriesCount,
    accentColor,
    metaSummary,
    hasAccentBar,
}: {
    unreadCount: number;
    showUnreadBadge: boolean;
    seriesCount: number;
    accentColor: string | null;
    metaSummary: string;
    hasAccentBar: boolean;
}) => {
    const showUnread = showUnreadBadge && unreadCount > 0;

    return (
        <CustomTooltip title={metaSummary} placement="top">
            <Box
                aria-label={metaSummary}
                sx={{
                    position: 'absolute',
                    top: hasAccentBar ? 10 : 8,
                    left: 8,
                    zIndex: 5,
                    display: 'inline-flex',
                    alignItems: 'stretch',
                    borderRadius: 1,
                    overflow: 'hidden',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.35)',
                    fontSize: '0.8125rem',
                    fontWeight: 500,
                    lineHeight: 1.4,
                }}
            >
                <Box
                    component="span"
                    sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        bgcolor: 'rgba(18, 18, 22, 0.88)',
                        color: accentColor ?? 'rgba(255, 255, 255, 0.92)',
                        px: 0.55,
                        py: 0.15,
                        borderRight: showUnread ? undefined : '1px solid rgba(255, 255, 255, 0.14)',
                    }}
                >
                    <FolderIcon sx={{ fontSize: 14 }} />
                </Box>
                {showUnread && (
                    <Box
                        component="span"
                        sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            bgcolor: 'primary.main',
                            color: 'primary.contrastText',
                            px: 0.65,
                            py: 0.15,
                        }}
                    >
                        {unreadCount}
                    </Box>
                )}
                <Box
                    component="span"
                    sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        bgcolor: 'rgba(18, 18, 22, 0.74)',
                        color: '#fff',
                        px: 0.6,
                        py: 0.15,
                    }}
                >
                    {seriesCount}
                </Box>
            </Box>
        </CustomTooltip>
    );
};

export const FolderCard = memo(
    ({
        folder,
        stats = EMPTY_FOLDER_STATS,
        gridLayout,
        thumbnailStyle = DEFAULT_FOLDER_THUMBNAIL_STYLE,
        showUnreadBadge = true,
        onOpen,
        onCreateSubfolder,
        onEdit,
        onMove,
        onExport,
        onDelete,
    }: FolderCardProps) => {
        const { t } = useLingui();

        const seriesLabel = plural(stats.recursiveSeriesCount, {
            one: '# series',
            other: '# series',
        });
        const subfolderLabel =
            stats.directSubfolderCount > 0
                ? plural(stats.directSubfolderCount, {
                      one: '# folder',
                      other: '# folders',
                  })
                : null;
        const metaSummary = subfolderLabel ? `${seriesLabel} • ${subfolderLabel}` : seriesLabel;

        const renderMenu = (onClose: () => void) => (
            <>
                <MenuItem
                    Icon={FolderOpenIcon}
                    title={t`Open folder`}
                    onClick={() => {
                        onOpen(folder);
                        onClose();
                    }}
                />
                <MenuItem
                    Icon={CreateNewFolderIcon}
                    title={t`New subfolder`}
                    onClick={() => {
                        onCreateSubfolder(folder);
                        onClose();
                    }}
                />
                <MenuItem
                    Icon={EditIcon}
                    title={t`Edit folder`}
                    onClick={() => {
                        onEdit(folder);
                        onClose();
                    }}
                />
                <MenuItem
                    Icon={DriveFileMoveIcon}
                    title={t`Move folder…`}
                    onClick={() => {
                        onMove(folder);
                        onClose();
                    }}
                />
                <MenuItem
                    Icon={DownloadIcon}
                    title={t`Export JSON`}
                    onClick={() => {
                        onExport(folder);
                        onClose();
                    }}
                />
                <MenuItem
                    Icon={DeleteIcon}
                    title={t`Delete folder`}
                    onClick={() => {
                        onDelete(folder);
                        onClose();
                    }}
                />
            </>
        );

        if (gridLayout === GridLayout.List) {
            return (
                <Card
                    variant="outlined"
                    sx={{
                        position: 'relative',
                        zIndex: 0,
                        isolation: 'isolate',
                        display: 'flex',
                        alignItems: 'center',
                        borderLeft: folder.color ? `4px solid ${folder.color}` : undefined,
                    }}
                >
                    <CardActionArea onClick={() => onOpen(folder)} sx={{ flexGrow: 1, minWidth: 0 }}>
                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1.5, p: 1 }}>
                            <Box
                                sx={{
                                    width: 48,
                                    height: 68,
                                    borderRadius: 1,
                                    overflow: 'hidden',
                                    flexShrink: 0,
                                }}
                            >
                                <FolderThumbnailPreview
                                    thumbnails={stats.mosaicThumbnails}
                                    accentColor={folder.color}
                                    style={thumbnailStyle}
                                    compact
                                />
                            </Box>
                            <Stack sx={{ minWidth: 0, flexGrow: 1, gap: 0.25 }}>
                                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75 }}>
                                    <FolderIcon
                                        fontSize="small"
                                        sx={{ color: folder.color ?? 'primary.main', flexShrink: 0 }}
                                    />
                                    <Typography variant="subtitle1" component="h6" noWrap>
                                        {folder.name}
                                    </Typography>
                                </Stack>
                                {folder.description && (
                                    <Typography variant="body2" color="text.secondary" noWrap>
                                        {folder.description}
                                    </Typography>
                                )}
                            </Stack>
                            <Stack
                                aria-label={metaSummary}
                                sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, flexShrink: 0 }}
                            >
                                <Box
                                    sx={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 0.5,
                                        px: 0.85,
                                        py: 0.25,
                                        borderRadius: 1,
                                        border: 1,
                                        borderColor: 'divider',
                                        color: 'text.secondary',
                                        fontSize: '0.75rem',
                                        lineHeight: 1.4,
                                    }}
                                >
                                    <CollectionsBookmarkIcon sx={{ fontSize: 14 }} />
                                    <span>{seriesLabel}</span>
                                </Box>
                                {subfolderLabel && (
                                    <Box
                                        sx={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 0.5,
                                            px: 0.85,
                                            py: 0.25,
                                            borderRadius: 1,
                                            border: 1,
                                            borderColor: 'divider',
                                            color: 'text.secondary',
                                            fontSize: '0.75rem',
                                            lineHeight: 1.4,
                                        }}
                                    >
                                        <FolderIcon sx={{ fontSize: 14 }} />
                                        <span>{subfolderLabel}</span>
                                    </Box>
                                )}
                                {showUnreadBadge && stats.recursiveUnreadCount > 0 && (
                                    <Box
                                        sx={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            px: 0.75,
                                            py: 0.25,
                                            borderRadius: 1,
                                            bgcolor: 'primary.main',
                                            color: 'primary.contrastText',
                                            fontSize: '0.8125rem',
                                            fontWeight: 500,
                                            lineHeight: 1.4,
                                        }}
                                    >
                                        {stats.recursiveUnreadCount}
                                    </Box>
                                )}
                            </Stack>
                        </Stack>
                    </CardActionArea>

                    <Box sx={{ pr: 0.5 }}>
                        <PopupState variant="popover" popupId={`folder-list-menu-${folder.id}`}>
                            {(popupState) => (
                                <>
                                    <IconButton aria-label={t`Folder options`} {...bindTrigger(popupState)}>
                                        <MoreVertIcon />
                                    </IconButton>
                                    {popupState.isOpen && <Menu {...bindMenu(popupState)}>{renderMenu}</Menu>}
                                </>
                            )}
                        </PopupState>
                    </Box>
                </Card>
            );
        }

        const isCompact = gridLayout === GridLayout.Compact;
        const isStackedPreview = stats.mosaicThumbnails.length >= 2 && thumbnailStyle !== 'grid';

        return (
            <Box
                sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    m: 0.25,
                    position: 'relative',
                    zIndex: 0,
                    isolation: 'isolate',
                    '@media (hover: hover) and (pointer: fine)': {
                        '&:hover .folder-option-button, &:focus-within .folder-option-button': {
                            opacity: 1,
                            pointerEvents: 'auto',
                        },
                    },
                }}
            >
                <Card
                    variant={isStackedPreview ? 'outlined' : undefined}
                    elevation={isStackedPreview ? 0 : undefined}
                    sx={{
                        aspectRatio: MANGA_COVER_ASPECT_RATIO,
                        display: 'flex',
                        position: 'relative',
                        overflow: 'hidden',
                        bgcolor: isStackedPreview ? 'transparent' : undefined,
                        backgroundImage: isStackedPreview ? 'none' : undefined,
                        borderColor: isStackedPreview ? 'divider' : undefined,
                    }}
                >
                    {folder.color && (
                        <Box
                            sx={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                right: 0,
                                height: 4,
                                bgcolor: folder.color,
                                zIndex: 5,
                                pointerEvents: 'none',
                            }}
                        />
                    )}

                    <CardActionArea
                        onClick={() => onOpen(folder)}
                        sx={{ position: 'relative', width: '100%', height: '100%' }}
                    >
                        <FolderThumbnailPreview
                            thumbnails={stats.mosaicThumbnails}
                            accentColor={folder.color}
                            style={thumbnailStyle}
                        />

                        <FolderSplitBadge
                            unreadCount={stats.recursiveUnreadCount}
                            showUnreadBadge={showUnreadBadge}
                            seriesCount={stats.recursiveSeriesCount}
                            accentColor={folder.color}
                            metaSummary={metaSummary}
                            hasAccentBar={Boolean(folder.color)}
                        />

                        {isCompact && (
                            <>
                                <Box
                                    sx={{
                                        position: 'absolute',
                                        bottom: 0,
                                        left: 0,
                                        right: 0,
                                        height: '30%',
                                        background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 100%)',
                                        pointerEvents: 'none',
                                        zIndex: 4,
                                    }}
                                />
                                <Box
                                    sx={{
                                        position: 'absolute',
                                        bottom: 0,
                                        left: 0,
                                        right: 0,
                                        height: '20%',
                                        background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 100%)',
                                        pointerEvents: 'none',
                                        zIndex: 4,
                                    }}
                                />
                                <Stack
                                    direction="row"
                                    sx={{
                                        justifyContent: 'space-between',
                                        alignItems: 'end',
                                        position: 'absolute',
                                        bottom: 0,
                                        width: '100%',
                                        p: 1,
                                        zIndex: 5,
                                    }}
                                >
                                    <CustomTooltip title={folder.name} placement="top">
                                        <TypographyMaxLines
                                            component="h6"
                                            sx={{
                                                color: 'white',
                                                textShadow: '0px 0px 3px #000000',
                                            }}
                                        >
                                            {folder.name}
                                        </TypographyMaxLines>
                                    </CustomTooltip>
                                </Stack>
                            </>
                        )}
                    </CardActionArea>

                    <PopupState variant="popover" popupId={`folder-grid-menu-${folder.id}`}>
                        {(popupState) => (
                            <>
                                <Box
                                    className="folder-option-button"
                                    sx={{
                                        position: 'absolute',
                                        top: folder.color ? 10 : 8,
                                        right: 8,
                                        zIndex: 6,
                                        display: 'flex',
                                        flexDirection: 'row',
                                        opacity: popupState.isOpen ? 1 : 0.9,
                                        transition: 'opacity 0.15s ease',
                                        '@media (hover: hover) and (pointer: fine)': {
                                            opacity: popupState.isOpen ? 1 : 0,
                                            pointerEvents: popupState.isOpen ? 'auto' : 'none',
                                        },
                                    }}
                                >
                                    <CustomTooltip title={t`Folder options`}>
                                        <Button
                                            size="small"
                                            variant="contained"
                                            aria-label={t`Folder options`}
                                            {...bindTrigger(popupState)}
                                            sx={{
                                                minWidth: 'unset',
                                                px: 0,
                                                py: '2.5px',
                                            }}
                                        >
                                            <MoreVertIcon />
                                        </Button>
                                    </CustomTooltip>
                                </Box>
                                {popupState.isOpen && <Menu {...bindMenu(popupState)}>{renderMenu}</Menu>}
                            </>
                        )}
                    </PopupState>
                </Card>

                {!isCompact && (
                    <Stack sx={{ pb: 1 }}>
                        <CustomTooltip title={folder.name} placement="top">
                            <TypographyMaxLines
                                component="h6"
                                sx={{
                                    color: 'text.primary',
                                    height: '3rem',
                                    pt: 0.5,
                                }}
                            >
                                {folder.name}
                            </TypographyMaxLines>
                        </CustomTooltip>
                    </Stack>
                )}
            </Box>
        );
    },
);
