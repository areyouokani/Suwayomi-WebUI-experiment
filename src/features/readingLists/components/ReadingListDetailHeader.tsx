/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import CloseIcon from '@mui/icons-material/Close';
import DeleteIcon from '@mui/icons-material/Delete';
import DriveFileMoveIcon from '@mui/icons-material/DriveFileMove';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SearchIcon from '@mui/icons-material/Search';
import SelectAllIcon from '@mui/icons-material/SelectAll';
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess';
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore';
import VerticalAlignBottomIcon from '@mui/icons-material/VerticalAlignBottom';
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop';
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda';
import ViewListIcon from '@mui/icons-material/ViewList';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import PopupState, { bindMenu, bindTrigger } from 'material-ui-popup-state';
import { Link } from 'react-router-dom';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { Menu } from '@/base/components/menu/Menu.tsx';
import { MenuItem as CustomMenuItem } from '@/base/components/menu/MenuItem.tsx';
import { Chapters } from '@/features/chapter/services/Chapters.ts';
import type { ReadingListRecord, ResolvedReadingListItem } from '@/features/readingLists/ReadingLists.types.ts';
import { buildReadingListReaderUrl } from '@/features/readingLists/reader/readingListPlayback.ts';
import type { ReadingListSeriesBlock, ReadingListViewMode } from '@/features/readingLists/utils/readingListBlocks.ts';
import type {
    ReadingListCompletionFilter,
    ReadingListFilterOptions,
    ReadingListStats,
    ReadingListStatusFilter,
} from '@/features/readingLists/utils/readingListFilters.ts';
import { DEFAULT_READING_LIST_FILTER_OPTIONS } from '@/features/readingLists/utils/readingListFilters.ts';

export interface ReadingListDetailHeaderProps {
    list: ReadingListRecord;
    stats: ReadingListStats;
    resumeEntry: ResolvedReadingListItem | null;
    filters: ReadingListFilterOptions;
    filterActive: boolean;
    onChangeFilters: (updater: (prev: ReadingListFilterOptions) => ReadingListFilterOptions) => void;
    hasItems: boolean;
    totalItemCount: number;
    viewMode: ReadingListViewMode;
    onChangeViewMode: (mode: ReadingListViewMode) => void;
    hasCollapsibleBlocks: boolean;
    onExpandAll: () => void;
    onCollapseAll: () => void;
    isSelectionMode: boolean;
    selectedCount: number;
    visibleItemCount: number;
    allBlocks: readonly ReadingListSeriesBlock[];
    onEnterSelectionMode: () => void;
    onExitSelectionMode: () => void;
    onSelectAllVisible: () => void;
    onClearSelection: () => void;
    onMoveSelectedToTop: () => void;
    onMoveSelectedToBottom: () => void;
    onMoveSelectedBeforeBlock: (block: ReadingListSeriesBlock) => void;
    onSetSelectedCompleted: (completed: boolean) => void;
    onBulkRelinkAllUnresolved: () => void;
    onBulkRelinkSelected: () => void;
    onRequestRemoveSelected: () => void;
    onSetCursor: (itemId: string) => void;
}

export const ReadingListDetailHeader = ({
    list,
    stats,
    resumeEntry,
    filters,
    filterActive,
    onChangeFilters,
    hasItems,
    totalItemCount,
    viewMode,
    onChangeViewMode,
    hasCollapsibleBlocks,
    onExpandAll,
    onCollapseAll,
    isSelectionMode,
    selectedCount,
    visibleItemCount,
    allBlocks,
    onEnterSelectionMode,
    onExitSelectionMode,
    onSelectAllVisible,
    onClearSelection,
    onMoveSelectedToTop,
    onMoveSelectedToBottom,
    onMoveSelectedBeforeBlock,
    onSetSelectedCompleted,
    onBulkRelinkAllUnresolved,
    onBulkRelinkSelected,
    onRequestRemoveSelected,
    onSetCursor,
}: ReadingListDetailHeaderProps) => {
    const { t } = useLingui();
    const progress = stats.total > 0 ? (stats.completed / stats.total) * 100 : 0;
    const unresolvedCount = stats.ambiguous + stats.missing;

    return (
        <Paper
            square
            variant="outlined"
            sx={{
                p: 2,
                mb: 1,
                borderLeft: 0,
                borderRight: 0,
                borderTop: 0,
            }}
        >
            <Stack sx={{ gap: 1.5 }}>
                {list.description && (
                    <Typography variant="body2" color="text.secondary">
                        {list.description}
                    </Typography>
                )}

                <Stack sx={{ gap: 0.75 }}>
                    <Stack
                        sx={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 1,
                        }}
                    >
                        <Typography variant="body2" color="text.secondary">
                            {plural(stats.total, {
                                one: `${stats.completed} / # item completed`,
                                other: `${stats.completed} / # items completed`,
                            })}
                        </Typography>
                        <Stack sx={{ flexDirection: 'row', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
                            {resumeEntry?.manga && resumeEntry.chapter && (
                                <Button
                                    size="small"
                                    variant="contained"
                                    startIcon={<PlayArrowIcon />}
                                    component={Link}
                                    to={buildReadingListReaderUrl(
                                        resumeEntry.manga.id,
                                        resumeEntry.chapter.sourceOrder,
                                        list.id,
                                        resumeEntry.item.id,
                                    )}
                                    state={Chapters.getReaderOpenChapterLocationState(resumeEntry.chapter, true)}
                                    onClick={() => onSetCursor(resumeEntry.item.id)}
                                >
                                    {t`Continue reading`}
                                </Button>
                            )}
                            <Chip
                                size="small"
                                color="success"
                                variant={filters.status === 'resolved' ? 'filled' : 'outlined'}
                                label={t`Resolved: ${stats.resolved}`}
                                onClick={() =>
                                    onChangeFilters((prev) => ({
                                        ...prev,
                                        status: prev.status === 'resolved' ? 'all' : 'resolved',
                                    }))
                                }
                            />
                            <Chip
                                size="small"
                                color="warning"
                                variant={filters.status === 'ambiguous' ? 'filled' : 'outlined'}
                                label={t`Ambiguous: ${stats.ambiguous}`}
                                onClick={() =>
                                    onChangeFilters((prev) => ({
                                        ...prev,
                                        status: prev.status === 'ambiguous' ? 'all' : 'ambiguous',
                                    }))
                                }
                            />
                            <Chip
                                size="small"
                                color="error"
                                variant={filters.status === 'missing' ? 'filled' : 'outlined'}
                                label={t`Missing: ${stats.missing}`}
                                onClick={() =>
                                    onChangeFilters((prev) => ({
                                        ...prev,
                                        status: prev.status === 'missing' ? 'all' : 'missing',
                                    }))
                                }
                            />
                        </Stack>
                    </Stack>
                    <LinearProgress variant="determinate" value={progress} />
                </Stack>

                <Stack sx={{ flexDirection: { xs: 'column', sm: 'row' }, gap: 1.25, alignItems: { sm: 'center' } }}>
                    <TextField
                        size="small"
                        fullWidth
                        value={filters.query}
                        onChange={(e) => onChangeFilters((prev) => ({ ...prev, query: e.target.value }))}
                        placeholder={t`Filter by series, issue, chapter, or notes…`}
                        slotProps={{
                            input: {
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <SearchIcon fontSize="small" />
                                    </InputAdornment>
                                ),
                            },
                        }}
                    />

                    <Select
                        size="small"
                        value={filters.status}
                        aria-label={t`Status filter`}
                        sx={{ minWidth: 145 }}
                        onChange={(e) =>
                            onChangeFilters((prev) => ({
                                ...prev,
                                status: e.target.value as ReadingListStatusFilter,
                            }))
                        }
                    >
                        <MenuItem value="all">{t`All statuses`}</MenuItem>
                        <MenuItem value="resolved">{t`Resolved`}</MenuItem>
                        <MenuItem value="unresolved">{t`Needs relink`}</MenuItem>
                        <MenuItem value="ambiguous">{t`Ambiguous`}</MenuItem>
                        <MenuItem value="missing">{t`Missing`}</MenuItem>
                    </Select>

                    <Select
                        size="small"
                        value={filters.completion}
                        aria-label={t`Completion filter`}
                        sx={{ minWidth: 155 }}
                        onChange={(e) =>
                            onChangeFilters((prev) => ({
                                ...prev,
                                completion: e.target.value as ReadingListCompletionFilter,
                            }))
                        }
                    >
                        <MenuItem value="all">{t`All progress`}</MenuItem>
                        <MenuItem value="remaining">{t`Remaining in list`}</MenuItem>
                        <MenuItem value="completed">{t`Completed in list`}</MenuItem>
                    </Select>
                </Stack>

                {hasItems && (
                    <Stack
                        sx={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 1,
                        }}
                    >
                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                            <ToggleButtonGroup
                                size="small"
                                exclusive
                                value={viewMode}
                                aria-label={t`Reading list layout`}
                                onChange={(_e, nextMode: ReadingListViewMode | null) => {
                                    if (nextMode) {
                                        onChangeViewMode(nextMode);
                                    }
                                }}
                            >
                                <ToggleButton value="grouped" aria-label={t`Grouped by series`}>
                                    <ViewAgendaIcon fontSize="small" sx={{ mr: 0.5 }} />
                                    {t`Grouped`}
                                </ToggleButton>
                                <ToggleButton value="flat" aria-label={t`Flat list`}>
                                    <ViewListIcon fontSize="small" sx={{ mr: 0.5 }} />
                                    {t`Flat`}
                                </ToggleButton>
                            </ToggleButtonGroup>

                            {viewMode === 'grouped' && hasCollapsibleBlocks && (
                                <>
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        color="inherit"
                                        startIcon={<UnfoldMoreIcon fontSize="small" />}
                                        onClick={onExpandAll}
                                        sx={{ borderColor: 'divider' }}
                                    >
                                        {t`Expand all`}
                                    </Button>
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        color="inherit"
                                        startIcon={<UnfoldLessIcon fontSize="small" />}
                                        onClick={onCollapseAll}
                                        sx={{ borderColor: 'divider' }}
                                    >
                                        {t`Collapse all`}
                                    </Button>
                                </>
                            )}
                        </Stack>

                        <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                            <Button
                                size="small"
                                variant={isSelectionMode ? 'contained' : 'outlined'}
                                color={isSelectionMode ? 'primary' : 'inherit'}
                                startIcon={<SelectAllIcon fontSize="small" />}
                                onClick={() => {
                                    if (isSelectionMode) {
                                        onExitSelectionMode();
                                    } else {
                                        onEnterSelectionMode();
                                    }
                                }}
                                sx={{ borderColor: isSelectionMode ? undefined : 'divider' }}
                            >
                                {isSelectionMode ? t`Done selecting` : t`Select`}
                            </Button>
                        </Stack>
                    </Stack>
                )}

                {unresolvedCount > 0 && (
                    <Alert
                        severity="warning"
                        action={
                            <Button
                                size="small"
                                color="warning"
                                variant="contained"
                                startIcon={<AutoFixHighIcon fontSize="small" />}
                                onClick={onBulkRelinkAllUnresolved}
                            >
                                {t`Bulk relink (${unresolvedCount})`}
                            </Button>
                        }
                    >
                        {plural(unresolvedCount, {
                            one: '# item needs relinking to a chapter source.',
                            other: '# items need relinking — resolve an entire series in one click.',
                        })}
                    </Alert>
                )}

                {filterActive && (
                    <Alert
                        severity="info"
                        action={
                            <Chip
                                size="small"
                                label={t`Clear filters`}
                                onClick={() => onChangeFilters(() => DEFAULT_READING_LIST_FILTER_OPTIONS)}
                            />
                        }
                    >
                        {t`Drag-and-drop reordering is disabled while filters are active.`}
                    </Alert>
                )}

                {(isSelectionMode || selectedCount > 0) && (
                    <Paper
                        variant="outlined"
                        sx={{
                            p: 1.25,
                            borderColor: 'primary.main',
                            bgcolor: 'action.hover',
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
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                    {plural(selectedCount, {
                                        one: '# selected',
                                        other: '# selected',
                                    })}
                                </Typography>
                                <Button size="small" onClick={onSelectAllVisible} disabled={visibleItemCount === 0}>
                                    {t`Select all visible`}
                                </Button>
                                {selectedCount > 0 && (
                                    <Button size="small" onClick={onClearSelection}>
                                        {t`Clear`}
                                    </Button>
                                )}
                            </Stack>

                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<VerticalAlignTopIcon fontSize="small" />}
                                    disabled={selectedCount === 0}
                                    onClick={onMoveSelectedToTop}
                                >
                                    {t`Top`}
                                </Button>
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<VerticalAlignBottomIcon fontSize="small" />}
                                    disabled={selectedCount === 0 || totalItemCount === 0}
                                    onClick={onMoveSelectedToBottom}
                                >
                                    {t`Bottom`}
                                </Button>

                                <PopupState variant="popover" popupId="reading-list-move-selected-before">
                                    {(popupState) => (
                                        <>
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                startIcon={<DriveFileMoveIcon fontSize="small" />}
                                                disabled={selectedCount === 0 || allBlocks.length === 0}
                                                {...bindTrigger(popupState)}
                                            >
                                                {t`Move before…`}
                                            </Button>
                                            {popupState.isOpen && (
                                                <Menu {...bindMenu(popupState)}>
                                                    {(onClose) => (
                                                        <>
                                                            {allBlocks.map((block) => (
                                                                <CustomMenuItem
                                                                    key={block.id}
                                                                    Icon={DriveFileMoveIcon}
                                                                    title={`${block.seriesTitle}${
                                                                        block.issueRangeLabel
                                                                            ? ` (${block.issueRangeLabel})`
                                                                            : ''
                                                                    }`}
                                                                    onClick={() => {
                                                                        onMoveSelectedBeforeBlock(block);
                                                                        onClose();
                                                                    }}
                                                                />
                                                            ))}
                                                        </>
                                                    )}
                                                </Menu>
                                            )}
                                        </>
                                    )}
                                </PopupState>

                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<CheckBoxIcon fontSize="small" />}
                                    disabled={selectedCount === 0}
                                    onClick={() => onSetSelectedCompleted(true)}
                                >
                                    {t`Complete`}
                                </Button>
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<CheckBoxOutlineBlankIcon fontSize="small" />}
                                    disabled={selectedCount === 0}
                                    onClick={() => onSetSelectedCompleted(false)}
                                >
                                    {t`Uncomplete`}
                                </Button>
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="warning"
                                    startIcon={<AutoFixHighIcon fontSize="small" />}
                                    disabled={selectedCount === 0}
                                    onClick={onBulkRelinkSelected}
                                >
                                    {t`Relink`}
                                </Button>
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="error"
                                    startIcon={<DeleteIcon fontSize="small" />}
                                    disabled={selectedCount === 0}
                                    onClick={onRequestRemoveSelected}
                                >
                                    {t`Remove`}
                                </Button>
                                <IconButton
                                    size="small"
                                    aria-label={t`Exit selection mode`}
                                    onClick={onExitSelectionMode}
                                >
                                    <CloseIcon fontSize="small" />
                                </IconButton>
                            </Stack>
                        </Stack>
                    </Paper>
                )}
            </Stack>
        </Paper>
    );
};
