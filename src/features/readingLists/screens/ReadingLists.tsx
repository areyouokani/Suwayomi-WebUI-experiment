/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CloseIcon from '@mui/icons-material/Close';
import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import DeleteIcon from '@mui/icons-material/Delete';
import DownloadIcon from '@mui/icons-material/Download';
import EditIcon from '@mui/icons-material/Edit';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import SearchIcon from '@mui/icons-material/Search';
import UploadIcon from '@mui/icons-material/Upload';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Fab from '@mui/material/Fab';
import FormControl from '@mui/material/FormControl';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import InputLabel from '@mui/material/InputLabel';
import LinearProgress from '@mui/material/LinearProgress';
import MuiMenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import dayjs from 'dayjs';
import PopupState, { bindMenu, bindTrigger } from 'material-ui-popup-state';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { DEFAULT_FULL_FAB_HEIGHT } from '@/base/components/buttons/StyledFab.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { Menu } from '@/base/components/menu/Menu.tsx';
import { MenuItem } from '@/base/components/menu/MenuItem.tsx';
import { useLocalStorage } from '@/base/hooks/useStorage.tsx';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { useAppTitleAndAction } from '@/features/navigation-bar/hooks/useAppTitleAndAction.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type { ReadingListRecord } from '@/features/readingLists/ReadingLists.types.ts';
import { CreateOrEditReadingListDialog } from '@/features/readingLists/components/CreateOrEditReadingListDialog.tsx';
import { ImportReviewDrawer } from '@/features/readingLists/components/ImportReviewDrawer.tsx';
import { PasteReadingOrderDialog } from '@/features/readingLists/components/PasteReadingOrderDialog.tsx';
import { downloadReadingListSidecar } from '@/features/readingLists/services/readingListService.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';
import type { ReadingListSortKey, ReadingListSortPreference } from '@/features/readingLists/utils/readingListSort.ts';
import {
    DEFAULT_READING_LIST_SORT_DIRECTION,
    DEFAULT_READING_LIST_SORT_PREFERENCE,
    READING_LIST_SORT_STORAGE_KEY,
    filterReadingLists,
    normalizeReadingListSortPreference,
    sortReadingLists,
} from '@/features/readingLists/utils/readingListSort.ts';

export const ReadingLists = () => {
    const { t } = useLingui();

    const lists = useReadingListsStore((state) => state.lists);
    const listSummaries = useReadingListsStore((state) => state.listSummaries);
    const isLoadingLists = useReadingListsStore((state) => state.isLoadingLists);
    const hasLoadedLists = useReadingListsStore((state) => state.hasLoadedLists);
    const error = useReadingListsStore((state) => state.error);
    const loadLists = useReadingListsStore((state) => state.loadLists);
    const createList = useReadingListsStore((state) => state.createList);
    const updateList = useReadingListsStore((state) => state.updateList);
    const deleteList = useReadingListsStore((state) => state.deleteList);
    const exportSidecar = useReadingListsStore((state) => state.exportSidecar);

    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
    const [editingList, setEditingList] = useState<ReadingListRecord | null>(null);
    const [isImportDrawerOpen, setIsImportDrawerOpen] = useState(false);
    const [isPasteDialogOpen, setIsPasteDialogOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [rawSortPreference, setRawSortPreference] = useLocalStorage<ReadingListSortPreference>(
        READING_LIST_SORT_STORAGE_KEY,
        DEFAULT_READING_LIST_SORT_PREFERENCE,
    );

    const sortPreference = useMemo(() => normalizeReadingListSortPreference(rawSortPreference), [rawSortPreference]);

    const visibleLists = useMemo(
        () => sortReadingLists(filterReadingLists(lists, searchQuery), listSummaries, sortPreference),
        [lists, searchQuery, listSummaries, sortPreference],
    );

    const handleSortKeyChange = useCallback(
        (nextSortBy: ReadingListSortKey) => {
            setRawSortPreference({
                sortBy: nextSortBy,
                direction: DEFAULT_READING_LIST_SORT_DIRECTION[nextSortBy],
            });
        },
        [setRawSortPreference],
    );

    const handleToggleSortDirection = useCallback(() => {
        setRawSortPreference({
            sortBy: sortPreference.sortBy,
            direction: sortPreference.direction === 'asc' ? 'desc' : 'asc',
        });
    }, [setRawSortPreference, sortPreference]);

    const directionLabel = useMemo(() => {
        if (sortPreference.sortBy === 'alphabetically') {
            return sortPreference.direction === 'asc' ? t`Sort ascending (A–Z)` : t`Sort descending (Z–A)`;
        }

        if (sortPreference.sortBy === 'updatedAt' || sortPreference.sortBy === 'createdAt') {
            return sortPreference.direction === 'asc'
                ? t`Sort ascending (oldest first)`
                : t`Sort descending (newest first)`;
        }

        return sortPreference.direction === 'asc'
            ? t`Sort ascending (lowest first)`
            : t`Sort descending (highest first)`;
    }, [sortPreference, t]);

    const hasSearchQuery = searchQuery.trim().length > 0;

    useEffect(() => {
        loadLists().catch(defaultPromiseErrorHandler('ReadingLists::loadLists'));
    }, [loadLists]);

    const handleExportAll = useCallback(async () => {
        try {
            const sidecar = await exportSidecar();
            downloadReadingListSidecar(sidecar, 'suwayomi-reading-lists');
            Notifications.success(t`Reading lists exported`);
        } catch (err) {
            Notifications.error(t`Failed to export reading lists`, getErrorMessage(err));
        }
    }, [exportSidecar, t]);

    const handleExportSingle = useCallback(
        async (list: ReadingListRecord) => {
            try {
                const sidecar = await exportSidecar([list.id]);
                downloadReadingListSidecar(sidecar, list.name);
                Notifications.success(t`Reading list exported`);
            } catch (err) {
                Notifications.error(t`Failed to export reading list`, getErrorMessage(err));
            }
        },
        [exportSidecar, t],
    );

    const handleDeleteList = useCallback(
        async (list: ReadingListRecord) => {
            try {
                await Confirmation.show({
                    title: t`Delete reading list`,
                    message: t`Delete "${list.name}" and all of its entries from this browser?`,
                    actions: {
                        confirm: {
                            title: t`Delete`,
                        },
                    },
                });
            } catch (_cancelled) {
                return;
            }

            try {
                await deleteList(list.id);
                Notifications.info(t`Reading list deleted`);
            } catch (err) {
                Notifications.error(t`Failed to delete reading list`, getErrorMessage(err));
            }
        },
        [deleteList, t],
    );

    useAppTitleAndAction(
        t`Reading Lists`,
        <Stack sx={{ flexDirection: 'row', alignItems: 'center' }}>
            <CustomTooltip title={t`Paste reading order`}>
                <IconButton
                    color="inherit"
                    aria-label={t`Paste reading order`}
                    onClick={() => setIsPasteDialogOpen(true)}
                >
                    <ContentPasteIcon />
                </IconButton>
            </CustomTooltip>
            <CustomTooltip title={t`Import JSON sidecar`}>
                <IconButton
                    color="inherit"
                    aria-label={t`Import JSON sidecar`}
                    onClick={() => setIsImportDrawerOpen(true)}
                >
                    <UploadIcon />
                </IconButton>
            </CustomTooltip>
            <CustomTooltip title={t`Export all reading lists`} disabled={lists.length === 0}>
                <span>
                    <IconButton
                        color="inherit"
                        aria-label={t`Export all reading lists`}
                        disabled={lists.length === 0}
                        onClick={handleExportAll}
                    >
                        <DownloadIcon />
                    </IconButton>
                </span>
            </CustomTooltip>
        </Stack>,
        [t, lists.length, handleExportAll],
    );

    if (!hasLoadedLists && isLoadingLists && lists.length === 0) {
        return <LoadingPlaceholder />;
    }

    if (error && lists.length === 0) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Could not load reading lists`}
                messageExtra={error}
                retry={() => loadLists().catch(defaultPromiseErrorHandler('ReadingLists::retry'))}
            />
        );
    }

    return (
        <>
            {lists.length === 0 ? (
                <EmptyViewAbsoluteCentered
                    message={t`No reading lists yet`}
                    messageExtra={t`Create a reading order or import a schemaVersion 1 JSON sidecar.`}
                    noFaces
                />
            ) : (
                <>
                    <Paper
                        square
                        variant="outlined"
                        sx={{
                            p: 2,
                            borderLeft: 0,
                            borderRight: 0,
                            borderTop: 0,
                        }}
                    >
                        <Stack
                            sx={{
                                flexDirection: { xs: 'column', sm: 'row' },
                                gap: 1.5,
                                alignItems: { sm: 'center' },
                            }}
                        >
                            <TextField
                                size="small"
                                fullWidth
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={t`Search reading lists…`}
                                slotProps={{
                                    input: {
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <SearchIcon fontSize="small" />
                                            </InputAdornment>
                                        ),
                                        endAdornment: searchQuery ? (
                                            <InputAdornment position="end">
                                                <IconButton
                                                    size="small"
                                                    edge="end"
                                                    aria-label={t`Clear search`}
                                                    onClick={() => setSearchQuery('')}
                                                >
                                                    <CloseIcon fontSize="small" />
                                                </IconButton>
                                            </InputAdornment>
                                        ) : undefined,
                                    },
                                }}
                            />

                            <Stack
                                sx={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 1,
                                    flexShrink: 0,
                                    justifyContent: { xs: 'space-between', sm: 'flex-end' },
                                }}
                            >
                                <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                                    {hasSearchQuery
                                        ? t`${visibleLists.length} of ${lists.length} lists`
                                        : plural(lists.length, {
                                              one: '# list',
                                              other: '# lists',
                                          })}
                                </Typography>

                                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                    <FormControl size="small" sx={{ minWidth: 195 }}>
                                        <InputLabel id="reading-lists-sort-label">{t`Sort by`}</InputLabel>
                                        <Select
                                            labelId="reading-lists-sort-label"
                                            label={t`Sort by`}
                                            value={sortPreference.sortBy}
                                            onChange={(e) => handleSortKeyChange(e.target.value as ReadingListSortKey)}
                                        >
                                            <MuiMenuItem value="updatedAt">{t`Last updated`}</MuiMenuItem>
                                            <MuiMenuItem value="createdAt">{t`Date created`}</MuiMenuItem>
                                            <MuiMenuItem value="alphabetically">{t`Alphabetical (A–Z)`}</MuiMenuItem>
                                            <MuiMenuItem value="progress">{t`Completion progress`}</MuiMenuItem>
                                            <MuiMenuItem value="remainingCount">{t`Remaining items`}</MuiMenuItem>
                                            <MuiMenuItem value="totalCount">{t`Total items`}</MuiMenuItem>
                                        </Select>
                                    </FormControl>

                                    <CustomTooltip title={directionLabel}>
                                        <IconButton
                                            aria-label={directionLabel}
                                            onClick={handleToggleSortDirection}
                                            sx={{
                                                border: 1,
                                                borderColor: 'divider',
                                                borderRadius: 1,
                                                height: 40,
                                                width: 40,
                                            }}
                                        >
                                            {sortPreference.direction === 'asc' ? (
                                                <ArrowUpwardIcon fontSize="small" />
                                            ) : (
                                                <ArrowDownwardIcon fontSize="small" />
                                            )}
                                        </IconButton>
                                    </CustomTooltip>
                                </Stack>
                            </Stack>
                        </Stack>
                    </Paper>

                    {visibleLists.length === 0 ? (
                        <Stack
                            sx={{
                                py: 8,
                                px: 2,
                                alignItems: 'center',
                                gap: 1.5,
                                textAlign: 'center',
                            }}
                        >
                            <Typography variant="h6" color="text.secondary">
                                {t`No reading lists match your search`}
                            </Typography>
                            <Button variant="outlined" size="small" onClick={() => setSearchQuery('')}>
                                {t`Clear search`}
                            </Button>
                        </Stack>
                    ) : (
                        <Box
                            sx={{
                                p: 2,
                                pb: `calc(${DEFAULT_FULL_FAB_HEIGHT} + 16px)`,
                                display: 'grid',
                                gridTemplateColumns: {
                                    xs: '1fr',
                                    md: 'repeat(2, minmax(0, 1fr))',
                                    xl: 'repeat(3, minmax(0, 1fr))',
                                },
                                gap: 2,
                            }}
                        >
                            {visibleLists.map((list) => {
                                const summary = listSummaries[list.id] ?? { totalCount: 0, completedCount: 0 };
                                const progress =
                                    summary.totalCount > 0 ? (summary.completedCount / summary.totalCount) * 100 : 0;
                                const completionLabel = plural(summary.totalCount, {
                                    one: `${summary.completedCount} / # item completed`,
                                    other: `${summary.completedCount} / # items completed`,
                                });
                                const progressSuffix = summary.totalCount > 0 ? ` (${Math.round(progress)}%)` : '';
                                const createdDateLabel = dayjs(list.createdAt).format('YYYY-MM-DD');
                                const updatedDateLabel = dayjs(list.updatedAt).format('YYYY-MM-DD');
                                const displayedDateLabel =
                                    sortPreference.sortBy === 'createdAt'
                                        ? t`Created ${createdDateLabel}`
                                        : t`Updated ${updatedDateLabel}`;

                                return (
                                    <Card
                                        key={list.id}
                                        variant="outlined"
                                        sx={{ display: 'flex', alignItems: 'stretch' }}
                                    >
                                        <CardActionArea
                                            component={Link}
                                            to={AppRoutes.readingLists.children.detail.path(list.id)}
                                            sx={{ flexGrow: 1 }}
                                        >
                                            <CardContent sx={{ height: '100%' }}>
                                                <Stack sx={{ gap: 1, height: '100%', justifyContent: 'space-between' }}>
                                                    <Box>
                                                        <Typography variant="h6" component="h2" noWrap>
                                                            {list.name}
                                                        </Typography>
                                                        {list.description && (
                                                            <Typography
                                                                variant="body2"
                                                                color="text.secondary"
                                                                sx={{
                                                                    display: '-webkit-box',
                                                                    WebkitLineClamp: 2,
                                                                    WebkitBoxOrient: 'vertical',
                                                                    overflow: 'hidden',
                                                                }}
                                                            >
                                                                {list.description}
                                                            </Typography>
                                                        )}
                                                    </Box>

                                                    <Stack sx={{ gap: 0.75 }}>
                                                        <Stack
                                                            sx={{
                                                                flexDirection: 'row',
                                                                justifyContent: 'space-between',
                                                                alignItems: 'center',
                                                                gap: 1,
                                                            }}
                                                        >
                                                            <Typography variant="caption" color="text.secondary">
                                                                {`${completionLabel}${progressSuffix}`}
                                                            </Typography>
                                                            <CustomTooltip
                                                                title={t`Updated ${updatedDateLabel} • Created ${createdDateLabel}`}
                                                            >
                                                                <Typography
                                                                    variant="caption"
                                                                    color="text.secondary"
                                                                    sx={{ whiteSpace: 'nowrap' }}
                                                                >
                                                                    {displayedDateLabel}
                                                                </Typography>
                                                            </CustomTooltip>
                                                        </Stack>
                                                        <LinearProgress variant="determinate" value={progress} />
                                                    </Stack>
                                                </Stack>
                                            </CardContent>
                                        </CardActionArea>

                                        <Box sx={{ display: 'flex', alignItems: 'flex-start', p: 0.5 }}>
                                            <PopupState variant="popover" popupId={`reading-list-menu-${list.id}`}>
                                                {(popupState) => (
                                                    <>
                                                        <IconButton
                                                            aria-label={t`Reading list options`}
                                                            {...bindTrigger(popupState)}
                                                        >
                                                            <MoreVertIcon />
                                                        </IconButton>
                                                        {popupState.isOpen && (
                                                            <Menu {...bindMenu(popupState)}>
                                                                {(onClose) => (
                                                                    <>
                                                                        <MenuItem
                                                                            Icon={EditIcon}
                                                                            title={t`Edit`}
                                                                            onClick={() => {
                                                                                setEditingList(list);
                                                                                onClose();
                                                                            }}
                                                                        />
                                                                        <MenuItem
                                                                            Icon={DownloadIcon}
                                                                            title={t`Export JSON`}
                                                                            onClick={() => {
                                                                                void handleExportSingle(list);
                                                                                onClose();
                                                                            }}
                                                                        />
                                                                        <MenuItem
                                                                            Icon={DeleteIcon}
                                                                            title={t`Delete`}
                                                                            onClick={() => {
                                                                                void handleDeleteList(list);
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
                                        </Box>
                                    </Card>
                                );
                            })}
                        </Box>
                    )}
                </>
            )}

            {lists.length === 0 && (
                <Stack
                    sx={{
                        position: 'fixed',
                        bottom: (theme) => theme.spacing(10),
                        left: 0,
                        right: 0,
                        flexDirection: 'row',
                        justifyContent: 'center',
                        gap: 1.5,
                        pointerEvents: 'none',
                        '& > *': { pointerEvents: 'auto' },
                    }}
                >
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => setIsCreateDialogOpen(true)}>
                        {t`New reading list`}
                    </Button>
                    <Button
                        variant="outlined"
                        startIcon={<ContentPasteIcon />}
                        onClick={() => setIsPasteDialogOpen(true)}
                    >
                        {t`Paste reading order`}
                    </Button>
                    <Button variant="outlined" startIcon={<UploadIcon />} onClick={() => setIsImportDrawerOpen(true)}>
                        {t`Import JSON`}
                    </Button>
                </Stack>
            )}

            <Fab
                color="primary"
                aria-label={t`Create reading list`}
                sx={{
                    position: 'fixed',
                    bottom: (theme) => theme.spacing(2),
                    right: (theme) => theme.spacing(2),
                }}
                onClick={() => setIsCreateDialogOpen(true)}
            >
                <AddIcon />
            </Fab>

            <CreateOrEditReadingListDialog
                open={isCreateDialogOpen || editingList !== null}
                list={editingList}
                onClose={() => {
                    setIsCreateDialogOpen(false);
                    setEditingList(null);
                }}
                onSubmit={async (values) => {
                    if (editingList) {
                        await updateList(editingList.id, values);
                        Notifications.success(t`Reading list updated`);
                        return;
                    }

                    await createList(values);
                    Notifications.success(t`Reading list created`);
                }}
            />

            <ImportReviewDrawer open={isImportDrawerOpen} onClose={() => setIsImportDrawerOpen(false)} />

            <PasteReadingOrderDialog open={isPasteDialogOpen} onClose={() => setIsPasteDialogOpen(false)} />
        </>
    );
};
