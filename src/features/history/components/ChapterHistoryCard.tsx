/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import DeleteIcon from '@mui/icons-material/Delete';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import PopupState, { bindMenu, bindTrigger } from 'material-ui-popup-state';
import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { Virtuoso } from 'react-virtuoso';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { DownloadStateIndicatorCircular } from '@/base/components/downloads/DownloadStateIndicatorCircular.tsx';
import { ListCardContent } from '@/base/components/lists/cards/ListCardContent';
import { Menu } from '@/base/components/menu/Menu.tsx';
import { MenuItem } from '@/base/components/menu/MenuItem.tsx';
import { epochToDate, timeFormatter } from '@/base/utils/DateHelper.ts';
import { ChapterDownloadButton } from '@/features/chapter/components/buttons/ChapterDownloadButton.tsx';
import { ChapterDownloadRetryButton } from '@/features/chapter/components/buttons/ChapterDownloadRetryButton.tsx';
import { ChapterCardExpandButton } from '@/features/chapter/components/buttons/ChapterCardExpandButton.tsx';
import { ChapterCardMetadata } from '@/features/chapter/components/cards/ChapterCardMetadata.tsx';
import { ChapterCardThumbnail } from '@/features/chapter/components/cards/ChapterCardThumbnail.tsx';
import { Chapters } from '@/features/chapter/services/Chapters.ts';
import { ReaderService } from '@/features/reader/services/ReaderService.ts';
import type { ChapterHistoryListFieldsFragment } from '@/lib/graphql/generated/graphql.ts';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';

export const ChapterHistoryCard = memo(
    ({
        chapter,
        otherChapters = STABLE_EMPTY_ARRAY,
        onRemoveEntries,
        onRemoveSeries,
    }: {
        chapter: ChapterHistoryListFieldsFragment;
        otherChapters?: ChapterHistoryListFieldsFragment[];
        onRemoveEntries?: (chapters: readonly ChapterHistoryListFieldsFragment[]) => void;
        onRemoveSeries?: (mangaId: number, mangaTitle: string) => void;
    }) => {
        const { t } = useLingui();
        const { manga } = chapter;

        const [isExpanded, setIsExpanded] = useState(false);

        const isGroup = !!otherChapters.length;
        const groupTotalCount = otherChapters.length + 1;

        return (
            <Card>
                <CardActionArea
                    component={Link}
                    to={AppRoutes.reader.path(chapter.manga.id, chapter.sourceOrder)}
                    state={Chapters.getReaderOpenChapterLocationState(chapter)}
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        ReaderService.openReader(chapter);
                    }}
                    sx={{
                        color: (theme) => theme.vars.palette.text[chapter.isRead ? 'disabled' : 'primary'],
                    }}
                >
                    <ListCardContent sx={{ justifyContent: 'space-between' }}>
                        <Box sx={{ display: 'flex', flexGrow: 1, gap: 1, alignItems: 'center', minWidth: 0 }}>
                            <ChapterCardThumbnail
                                mangaId={manga.id}
                                sourceId={manga.sourceId}
                                mangaTitle={manga.title}
                                thumbnailUrl={manga.thumbnailUrl}
                                thumbnailUrlLastFetched={manga.thumbnailUrlLastFetched}
                                isGroup={isGroup}
                            />

                            <Stack>
                                <ChapterCardMetadata
                                    title={manga.title}
                                    secondaryText={chapter.scanlator}
                                    ternaryText={`${chapter.name} — ${timeFormatter.format(epochToDate(Number(chapter.lastReadAt)).valueOf())}${
                                        Chapters.isPartiallyRead(chapter)
                                            ? ` — ${Chapters.getProgressString(chapter)}`
                                            : ''
                                    }`}
                                />
                                {isGroup && (
                                    <ChapterCardExpandButton
                                        count={otherChapters.length}
                                        expanded={isExpanded}
                                        setExpanded={setIsExpanded}
                                    />
                                )}
                            </Stack>
                        </Box>
                        <DownloadStateIndicatorCircular chapterId={chapter.id} />
                        <ChapterDownloadRetryButton chapterId={chapter.id} />
                        <ChapterDownloadButton chapterId={chapter.id} isDownloaded={chapter.isDownloaded} />
                        {onRemoveEntries && (
                            <CustomTooltip
                                title={
                                    isGroup
                                        ? t`Remove all ${groupTotalCount} chapters from today`
                                        : t`Remove from history`
                                }
                            >
                                <IconButton
                                    {...MUIUtil.preventRippleProp()}
                                    aria-label={isGroup ? t`Remove group from history` : t`Remove from history`}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        onRemoveEntries(isGroup ? [chapter, ...otherChapters] : [chapter]);
                                    }}
                                >
                                    <DeleteIcon />
                                </IconButton>
                            </CustomTooltip>
                        )}
                        {onRemoveSeries && (
                            <PopupState variant="popover" popupId={`history-card-menu-${chapter.id}`}>
                                {(popupState) => {
                                    const triggerProps = bindTrigger(popupState);
                                    return (
                                        <>
                                            <CustomTooltip title={t`More options`}>
                                                <IconButton
                                                    {...MUIUtil.preventRippleProp()}
                                                    aria-label={t`History entry options`}
                                                    {...triggerProps}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        e.preventDefault();
                                                        triggerProps.onClick(e);
                                                    }}
                                                >
                                                    <MoreVertIcon />
                                                </IconButton>
                                            </CustomTooltip>
                                            {popupState.isOpen && (
                                                <Menu
                                                    {...bindMenu(popupState)}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        e.preventDefault();
                                                    }}
                                                >
                                                    {(onClose) => (
                                                        <>
                                                            {isGroup && onRemoveEntries && (
                                                                <MenuItem
                                                                    Icon={DeleteIcon}
                                                                    title={t`Remove only this chapter`}
                                                                    onClick={() => {
                                                                        onRemoveEntries([chapter]);
                                                                        onClose();
                                                                    }}
                                                                />
                                                            )}
                                                            <MenuItem
                                                                Icon={DeleteSweepIcon}
                                                                title={t`Remove all history for this series`}
                                                                onClick={() => {
                                                                    onRemoveSeries(manga.id, manga.title);
                                                                    onClose();
                                                                }}
                                                            />
                                                        </>
                                                    )}
                                                </Menu>
                                            )}
                                        </>
                                    );
                                }}
                            </PopupState>
                        )}
                    </ListCardContent>
                </CardActionArea>
                {isGroup && (
                    <Collapse in={isExpanded} unmountOnExit>
                        <Virtuoso
                            useWindowScroll
                            data={otherChapters}
                            computeItemKey={(index) => otherChapters[index].id}
                            itemContent={(_index, otherChapter) => (
                                <ChapterHistoryCard chapter={otherChapter} onRemoveEntries={onRemoveEntries} />
                            )}
                        />
                    </Collapse>
                )}
            </Card>
        );
    },
);
