/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import BookmarkIcon from '@mui/icons-material/Bookmark';
import CheckBoxOutlineBlank from '@mui/icons-material/CheckBoxOutlineBlank';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import PopupState, { bindMenu, bindTrigger } from 'material-ui-popup-state';
import type { ComponentProps, MouseEvent } from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { ListCardContent } from '@/base/components/lists/cards/ListCardContent.tsx';
import { Menu } from '@/base/components/menu/Menu.tsx';
import { MenuItem } from '@/base/components/menu/MenuItem.tsx';
import { applyStyles } from '@/base/utils/ApplyStyles.ts';
import { getDateString } from '@/base/utils/DateHelper.ts';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { MissingChaptersInfoSeparator } from '@/features/chapter/components/MissingChaptersInfoSeparator.tsx';
import { ChapterActionMenuItems } from '@/features/chapter/components/actions/ChapterActionMenuItems.tsx';
import { ChapterCard } from '@/features/chapter/components/cards/ChapterCard.tsx';
import { ChapterCardMetadata } from '@/features/chapter/components/cards/ChapterCardMetadata.tsx';
import { Chapters } from '@/features/chapter/services/Chapters.ts';
import type { ChapterDisplayEntry } from '@/features/chapter/utils/splitChapters.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';

type ChapterCardChapter = ComponentProps<typeof ChapterCard>['chapter'];

export const CombinedChapterCard = ({
    entry,
    showChapterNumber,
    selectedIds,
    isSelectMode,
    onToggleGroupSelection,
    onSelectChapter,
    missingChaptersGap,
    isSortDesc,
}: {
    entry: ChapterDisplayEntry<ChapterCardChapter>;
    showChapterNumber: boolean;
    selectedIds: readonly number[];
    isSelectMode: boolean;
    onToggleGroupSelection: (ids: number[], selected: boolean, isShiftKey?: boolean) => void;
    onSelectChapter: (id: number, selected: boolean, isShiftKey?: boolean) => void;
    missingChaptersGap: number;
    isSortDesc: boolean;
}) => {
    const { t } = useLingui();
    const [isExpanded, setIsExpanded] = useState(false);

    const primary = entry.primaryChapter;
    const partIds = entry.parts.map((part) => part.id);
    const readCount = entry.parts.filter((part) => part.isRead).length;
    const downloadedCount = entry.parts.filter((part) => part.isDownloaded).length;
    const allRead = readCount === entry.parts.length;
    const allDownloaded = downloadedCount === entry.parts.length;
    const anyBookmarked = entry.parts.some((part) => part.isBookmarked);

    const selectedCount = partIds.filter((id) => selectedIds.includes(id)).length;
    const allSelected = selectedCount === partIds.length;
    const someSelected = selectedCount > 0;

    const statusSegments = [getDateString(Number(primary.uploadDate ?? 0), true)];
    if (readCount > 0 && !allRead) {
        statusSegments.push(t`${readCount}/${entry.parts.length} read`);
    }
    if (allDownloaded) {
        statusSegments.push(t`Downloaded`);
    } else if (downloadedCount > 0) {
        statusSegments.push(t`${downloadedCount}/${entry.parts.length} downloaded`);
    }

    const handleCardClick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();

        if (isSelectMode) {
            onToggleGroupSelection(partIds, !allSelected, event.shiftKey);
            return;
        }

        ReaderService.openReader(primary, true);
    };

    const handleToggleExpand = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        setIsExpanded((prev) => !prev);
    };

    return (
        <Stack sx={applyStyles(!isSortDesc, { flexDirection: 'column-reverse' })}>
            <Box>
                <PopupState variant="popover" popupId={`combined-chapter-menu-${primary.id}`}>
                    {(popupState) => (
                        <Stack sx={{ pt: 1, px: 1 }}>
                            <Card>
                                <CardActionArea
                                    component={Link}
                                    to={AppRoutes.reader.path(primary.mangaId, primary.sourceOrder)}
                                    state={Chapters.getReaderOpenChapterLocationState(primary, true)}
                                    onClick={handleCardClick}
                                    sx={MUIUtil.mergeSx(MediaQuery.preventMobileContextMenuSx(), {
                                        color: allRead ? 'text.disabled' : 'text.primary',
                                    })}
                                >
                                    <ListCardContent>
                                        <ChapterCardMetadata
                                            title={
                                                showChapterNumber
                                                    ? `${t`Chapter`} ${entry.minChapterNumber}`
                                                    : entry.title
                                            }
                                            secondaryText={primary.scanlator}
                                            ternaryText={statusSegments.join(' — ')}
                                            infoIcons={
                                                <Stack direction="row" sx={{ alignItems: 'center', gap: 0.5 }}>
                                                    {anyBookmarked && <BookmarkIcon color="primary" fontSize="small" />}
                                                    <Chip
                                                        size="small"
                                                        variant="outlined"
                                                        label={plural(entry.parts.length, {
                                                            one: '# part',
                                                            other: '# parts',
                                                        })}
                                                        sx={{ height: 20, fontSize: '0.7rem' }}
                                                    />
                                                </Stack>
                                            }
                                            slotProps={{
                                                title: { variant: 'subtitle1' },
                                            }}
                                        />

                                        <Stack direction="row" sx={{ alignItems: 'center', gap: 0.25 }}>
                                            <CustomTooltip title={isExpanded ? t`Collapse parts` : t`Expand parts`}>
                                                <IconButton
                                                    aria-label={isExpanded ? t`Collapse parts` : t`Expand parts`}
                                                    aria-expanded={isExpanded}
                                                    onClick={handleToggleExpand}
                                                    onMouseDown={(event) => event.stopPropagation()}
                                                    sx={{ color: 'inherit' }}
                                                >
                                                    {isExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                                                </IconButton>
                                            </CustomTooltip>

                                            {!isSelectMode ? (
                                                <CustomTooltip title={t`Options`}>
                                                    <IconButton
                                                        {...MUIUtil.preventRippleProp(bindTrigger(popupState), {
                                                            onClick: (event: MouseEvent) => {
                                                                event.stopPropagation();
                                                                event.preventDefault();
                                                                popupState.open(event.currentTarget);
                                                            },
                                                        })}
                                                        aria-label={t`Options`}
                                                        sx={{ color: 'inherit' }}
                                                    >
                                                        <MoreVertIcon />
                                                    </IconButton>
                                                </CustomTooltip>
                                            ) : (
                                                <CustomTooltip title={allSelected ? t`Deselect` : t`Select`}>
                                                    <Checkbox
                                                        checked={allSelected}
                                                        indeterminate={someSelected && !allSelected}
                                                    />
                                                </CustomTooltip>
                                            )}
                                        </Stack>
                                    </ListCardContent>
                                </CardActionArea>
                            </Card>

                            {!isSelectMode && popupState.isOpen && (
                                <Menu {...bindMenu(popupState)}>
                                    {(onClose) => (
                                        <>
                                            <MenuItem
                                                Icon={CheckBoxOutlineBlank}
                                                title={t`Select`}
                                                onClick={() => {
                                                    onToggleGroupSelection(partIds, true);
                                                    onClose();
                                                }}
                                            />
                                            <ChapterActionMenuItems selectedChapters={entry.parts} onClose={onClose} />
                                        </>
                                    )}
                                </Menu>
                            )}
                        </Stack>
                    )}
                </PopupState>

                <Collapse in={isExpanded} unmountOnExit>
                    <Box sx={{ pl: 2 }}>
                        {entry.parts.map((part) => (
                            <ChapterCard
                                key={part.id}
                                chapter={part}
                                showChapterNumber={showChapterNumber}
                                selected={isSelectMode ? selectedIds.includes(part.id) : null}
                                onSelect={onSelectChapter}
                            />
                        ))}
                    </Box>
                </Collapse>
            </Box>
            {missingChaptersGap > 0 && <MissingChaptersInfoSeparator missingChaptersGap={missingChaptersGap} />}
        </Stack>
    );
};
