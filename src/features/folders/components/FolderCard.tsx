/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import DeleteIcon from '@mui/icons-material/Delete';
import DownloadIcon from '@mui/icons-material/Download';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import DriveFileMoveIcon from '@mui/icons-material/DriveFileMove';
import EditIcon from '@mui/icons-material/Edit';
import FolderIcon from '@mui/icons-material/Folder';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Chip from '@mui/material/Chip';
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
import type { FolderRecord, FolderStats } from '@/features/folders/Folders.types.ts';
import { MANGA_COVER_ASPECT_RATIO } from '@/features/manga/Manga.constants.ts';

const EMPTY_FOLDER_STATS: FolderStats = {
    directSeriesCount: 0,
    recursiveSeriesCount: 0,
    directSubfolderCount: 0,
    recursiveUnreadCount: 0,
    mosaicThumbnails: [],
    dormantDirectCount: 0,
    dormantRecursiveCount: 0,
};

interface FolderCardProps {
    folder: FolderRecord;
    stats?: FolderStats;
    gridLayout: GridLayout;
    showUnreadBadge?: boolean;
    isDragging?: boolean;
    dragHandleProps?: Record<string, unknown>;
    onOpen: (folder: FolderRecord) => void;
    onCreateSubfolder: (parentFolder: FolderRecord) => void;
    onEdit: (folder: FolderRecord) => void;
    onMove?: (folder: FolderRecord) => void;
    onExport: (folder: FolderRecord) => void;
    onDelete: (folder: FolderRecord) => void;
}

const FolderThumbnailMosaic = ({
    thumbnails,
    accentColor,
    compact = false,
}: {
    thumbnails: readonly string[];
    accentColor: string | null;
    compact?: boolean;
}) => {
    if (thumbnails.length === 0) {
        return (
            <Box
                sx={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: 'action.hover',
                    color: accentColor ?? 'text.secondary',
                }}
            >
                <FolderIcon sx={{ fontSize: compact ? 32 : 56, opacity: 0.75 }} />
            </Box>
        );
    }

    if (thumbnails.length === 1) {
        return (
            <Box
                component="img"
                src={thumbnails[0]}
                alt=""
                loading="lazy"
                sx={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                }}
            />
        );
    }

    const cells = [0, 1, 2, 3];
    return (
        <Box
            sx={{
                width: '100%',
                height: '100%',
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gridTemplateRows: 'repeat(2, 1fr)',
                gap: '2px',
                bgcolor: 'background.default',
            }}
        >
            {cells.map((idx) => {
                const src = thumbnails[idx];
                if (!src) {
                    return (
                        <Box
                            key={idx}
                            sx={{
                                bgcolor: 'action.hover',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: accentColor ?? 'text.disabled',
                            }}
                        >
                            <FolderIcon sx={{ fontSize: compact ? 14 : 20, opacity: 0.5 }} />
                        </Box>
                    );
                }

                return (
                    <Box
                        key={idx}
                        component="img"
                        src={src}
                        alt=""
                        loading="lazy"
                        sx={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            display: 'block',
                        }}
                    />
                );
            })}
        </Box>
    );
};

export const FolderCard = memo(
    ({
        folder,
        stats = EMPTY_FOLDER_STATS,
        gridLayout,
        showUnreadBadge = true,
        isDragging = false,
        dragHandleProps,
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
                {onMove && (
                    <MenuItem
                        Icon={DriveFileMoveIcon}
                        title={t`Move folder…`}
                        onClick={() => {
                            onMove(folder);
                            onClose();
                        }}
                    />
                )}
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
                        display: 'flex',
                        alignItems: 'center',
                        borderLeft: folder.color ? `4px solid ${folder.color}` : undefined,
                    }}
                >
                    {dragHandleProps && (
                        <Box
                            {...dragHandleProps}
                            aria-label={t`Drag to reorder or nest folder`}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                px: 0.75,
                                py: 1,
                                cursor: isDragging ? 'grabbing' : 'grab',
                                color: 'text.secondary',
                                touchAction: 'none',
                            }}
                        >
                            <DragIndicatorIcon fontSize="small" />
                        </Box>
                    )}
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
                                <FolderThumbnailMosaic
                                    thumbnails={stats.mosaicThumbnails}
                                    accentColor={folder.color}
                                    compact
                                />
                            </Box>
                            <Stack sx={{ minWidth: 0, flexGrow: 1, gap: 0.25 }}>
                                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75 }}>
                                    <FolderIcon
                                        fontSize="small"
                                        sx={{ color: folder.color ?? 'primary.main', flexShrink: 0 }}
                                    />
                                    <Typography variant="subtitle1" noWrap>
                                        {folder.name}
                                    </Typography>
                                </Stack>
                                {folder.description && (
                                    <Typography variant="body2" color="text.secondary" noWrap>
                                        {folder.description}
                                    </Typography>
                                )}
                                <Typography variant="caption" color="text.secondary">
                                    {metaSummary}
                                </Typography>
                            </Stack>
                            {showUnreadBadge && stats.recursiveUnreadCount > 0 && (
                                <Chip
                                    size="small"
                                    color="primary"
                                    label={stats.recursiveUnreadCount}
                                    sx={{ flexShrink: 0 }}
                                />
                            )}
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

        return (
            <Box
                sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    m: 0.25,
                    position: 'relative',
                    '@media (hover: hover) and (pointer: fine)': {
                        '&:hover .folder-option-button': {
                            opacity: 1,
                        },
                    },
                }}
            >
                <Card
                    sx={{
                        aspectRatio: MANGA_COVER_ASPECT_RATIO,
                        display: 'flex',
                        position: 'relative',
                        overflow: 'hidden',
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
                                zIndex: 2,
                                pointerEvents: 'none',
                            }}
                        />
                    )}

                    <CardActionArea
                        onClick={() => onOpen(folder)}
                        sx={{ position: 'relative', width: '100%', height: '100%' }}
                    >
                        <FolderThumbnailMosaic thumbnails={stats.mosaicThumbnails} accentColor={folder.color} />

                        {showUnreadBadge && stats.recursiveUnreadCount > 0 && (
                            <Box
                                sx={{
                                    position: 'absolute',
                                    top: folder.color ? 10 : 6,
                                    left: 6,
                                    bgcolor: 'primary.main',
                                    color: 'primary.contrastText',
                                    px: 0.75,
                                    py: 0.15,
                                    borderRadius: 1,
                                    fontSize: '0.75rem',
                                    fontWeight: 600,
                                    lineHeight: 1.4,
                                    zIndex: 2,
                                }}
                            >
                                {stats.recursiveUnreadCount}
                            </Box>
                        )}

                        {isCompact && (
                            <Box
                                sx={{
                                    position: 'absolute',
                                    bottom: 0,
                                    left: 0,
                                    right: 0,
                                    pt: 4,
                                    pb: 0.75,
                                    px: 1,
                                    background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.85) 100%)',
                                    color: '#fff',
                                }}
                            >
                                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                                    <FolderIcon
                                        sx={{ fontSize: 16, color: folder.color ?? 'inherit', flexShrink: 0 }}
                                    />
                                    <TypographyMaxLines lines={2} variant="subtitle2" sx={{ color: 'inherit' }}>
                                        {folder.name}
                                    </TypographyMaxLines>
                                </Stack>
                                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.8)', display: 'block' }}>
                                    {metaSummary}
                                </Typography>
                            </Box>
                        )}
                    </CardActionArea>

                    <Box
                        className="folder-option-button"
                        sx={{
                            position: 'absolute',
                            top: folder.color ? 8 : 4,
                            right: 4,
                            zIndex: 3,
                            display: 'flex',
                            flexDirection: 'row',
                            gap: 0.5,
                            opacity: { xs: 1, md: 0.85 },
                            transition: 'opacity 0.15s ease',
                        }}
                    >
                        {dragHandleProps && (
                            <CustomTooltip title={t`Drag to reorder or nest`}>
                                <IconButton
                                    size="small"
                                    aria-label={t`Drag to reorder or nest folder`}
                                    {...dragHandleProps}
                                    sx={{
                                        bgcolor: 'rgba(0, 0, 0, 0.55)',
                                        color: '#fff',
                                        cursor: isDragging ? 'grabbing' : 'grab',
                                        touchAction: 'none',
                                        '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.78)' },
                                    }}
                                >
                                    <DragIndicatorIcon fontSize="small" />
                                </IconButton>
                            </CustomTooltip>
                        )}
                        <PopupState variant="popover" popupId={`folder-grid-menu-${folder.id}`}>
                            {(popupState) => (
                                <>
                                    <CustomTooltip title={t`Folder options`}>
                                        <IconButton
                                            size="small"
                                            aria-label={t`Folder options`}
                                            {...bindTrigger(popupState)}
                                            sx={{
                                                bgcolor: 'rgba(0, 0, 0, 0.55)',
                                                color: '#fff',
                                                '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.78)' },
                                            }}
                                        >
                                            <MoreVertIcon fontSize="small" />
                                        </IconButton>
                                    </CustomTooltip>
                                    {popupState.isOpen && <Menu {...bindMenu(popupState)}>{renderMenu}</Menu>}
                                </>
                            )}
                        </PopupState>
                    </Box>
                </Card>

                {!isCompact && (
                    <Box sx={{ pt: 0.5, px: 0.25 }}>
                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
                            <FolderIcon sx={{ fontSize: 16, color: folder.color ?? 'primary.main', flexShrink: 0 }} />
                            <CustomTooltip title={folder.name}>
                                <TypographyMaxLines lines={2} variant="subtitle2">
                                    {folder.name}
                                </TypographyMaxLines>
                            </CustomTooltip>
                        </Stack>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                            {metaSummary}
                        </Typography>
                    </Box>
                )}
            </Box>
        );
    },
);
