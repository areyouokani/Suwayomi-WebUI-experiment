/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState } from 'react';
import { Virtuoso } from 'react-virtuoso';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type {
    NewReadingListItemInput,
    ReadingListItemRecord,
    ResolvedReadingListItem,
} from '@/features/readingLists/ReadingLists.types.ts';
import { parseReadingOrderText } from '@/features/readingLists/parser/pasteListParser.ts';
import { resolveReadingListItems } from '@/features/readingLists/resolver/readingListResolver.ts';
import { getReadingListDataSource } from '@/features/readingLists/services/readingListService.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';
import { computeReadingListStats, toUnresolvedPlaceholder } from '@/features/readingLists/utils/readingListFilters.ts';
import { POSITION_STEP } from '@/features/readingLists/utils/positionSpacing.ts';

interface PasteReadingOrderDialogProps {
    open: boolean;
    defaultListId?: string;
    onClose: () => void;
    onImported?: (listId: string) => void;
}

const getStatusColor = (status: ResolvedReadingListItem['status']): 'success' | 'warning' | 'error' => {
    if (status === 'resolved') {
        return 'success';
    }

    if (status === 'ambiguous') {
        return 'warning';
    }

    return 'error';
};

export const PasteReadingOrderDialog = ({ open, defaultListId, onClose, onImported }: PasteReadingOrderDialogProps) => {
    const { t } = useLingui();

    const lists = useReadingListsStore((state) => state.lists);
    const loadLists = useReadingListsStore((state) => state.loadLists);
    const createList = useReadingListsStore((state) => state.createList);
    const addItems = useReadingListsStore((state) => state.addItems);

    const [rawText, setRawText] = useState('');
    const [targetMode, setTargetMode] = useState<'existing' | 'new'>(defaultListId ? 'existing' : 'new');
    const [selectedListId, setSelectedListId] = useState<string>(defaultListId ?? '');
    const [newListName, setNewListName] = useState('');
    const [newListDescription, setNewListDescription] = useState('');
    const [previewFilter, setPreviewFilter] = useState<'all' | 'issues'>('all');
    const [resolvedPreview, setResolvedPreview] = useState<ResolvedReadingListItem[]>([]);
    const [isResolving, setIsResolving] = useState(false);
    const [resolutionError, setResolutionError] = useState<string | null>(null);
    const [isImporting, setIsImporting] = useState(false);

    const parsed = useMemo(() => parseReadingOrderText(rawText), [rawText]);

    const draftRecords: ReadingListItemRecord[] = useMemo(
        () =>
            parsed.entries.map((entry, index) => ({
                id: `paste-draft-${index}`,
                listId: selectedListId || 'draft',
                position: (index + 1) * POSITION_STEP,
                completedInList: false,
                mangaId: null,
                chapterId: null,
                sourceOrder: null,
                seriesTitle: entry.seriesTitle,
                issueNumber: entry.issueNumber,
                chapterName: null,
                scanlator: null,
                thumbnailUrl: null,
                notes: entry.notes,
                addedAt: index,
                updatedAt: index,
            })),
        [parsed.entries, selectedListId],
    );

    useEffect(() => {
        if (!open) {
            return;
        }

        void loadLists();
        setRawText('');
        setNewListName('');
        setNewListDescription('');
        setPreviewFilter('all');
        setResolvedPreview([]);
        setResolutionError(null);
        setIsResolving(false);
        setIsImporting(false);

        if (defaultListId) {
            setTargetMode('existing');
            setSelectedListId(defaultListId);
        } else {
            setTargetMode('new');
            setSelectedListId('');
        }
    }, [open, defaultListId, loadLists]);

    useEffect(() => {
        if (targetMode === 'existing' && !selectedListId && lists.length > 0) {
            setSelectedListId(lists[0].id);
        }
    }, [targetMode, selectedListId, lists]);

    useEffect(() => {
        if (!open || draftRecords.length === 0) {
            setResolvedPreview([]);
            setResolutionError(null);
            setIsResolving(false);
            return undefined;
        }

        let cancelled = false;
        const timer = setTimeout(() => {
            setIsResolving(true);
            setResolutionError(null);

            resolveReadingListItems(draftRecords, getReadingListDataSource())
                .then((resolved) => {
                    if (cancelled) {
                        return;
                    }
                    setResolvedPreview(resolved);
                    setIsResolving(false);
                })
                .catch((err) => {
                    if (cancelled) {
                        return;
                    }
                    setResolutionError(getErrorMessage(err));
                    setResolvedPreview(draftRecords.map(toUnresolvedPlaceholder));
                    setIsResolving(false);
                });
        }, 250);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [open, draftRecords]);

    const stats = useMemo(() => computeReadingListStats(resolvedPreview), [resolvedPreview]);

    const visiblePreview = useMemo(() => {
        if (previewFilter === 'issues') {
            return resolvedPreview.filter((entry) => entry.status !== 'resolved');
        }

        return resolvedPreview;
    }, [resolvedPreview, previewFilter]);

    const canImport =
        parsed.entries.length > 0 &&
        !isImporting &&
        (targetMode === 'existing' ? Boolean(selectedListId) : newListName.trim().length > 0);

    const handleImport = async () => {
        if (!canImport) {
            return;
        }

        setIsImporting(true);
        try {
            let targetListId = selectedListId;
            if (targetMode === 'new') {
                const created = await createList({
                    name: newListName.trim(),
                    description: newListDescription.trim() || null,
                });
                targetListId = created.id;
            }

            const resolvedByDraftId = new Map(resolvedPreview.map((entry) => [entry.item.id, entry]));

            const inputs: NewReadingListItemInput[] = draftRecords.map((draft) => {
                const resolved = resolvedByDraftId.get(draft.id);
                if (resolved?.status === 'resolved' && resolved.manga && resolved.chapter) {
                    return {
                        mangaId: resolved.manga.id,
                        chapterId: resolved.chapter.id,
                        sourceOrder: resolved.chapter.sourceOrder,
                        seriesTitle: resolved.manga.title,
                        issueNumber:
                            draft.issueNumber ??
                            (resolved.chapter.chapterNumber >= 0 ? String(resolved.chapter.chapterNumber) : null),
                        chapterName: resolved.chapter.name,
                        scanlator: resolved.chapter.scanlator,
                        thumbnailUrl: resolved.manga.thumbnailUrl,
                        notes: draft.notes,
                    };
                }

                return {
                    seriesTitle: draft.seriesTitle,
                    issueNumber: draft.issueNumber,
                    notes: draft.notes,
                };
            });

            await addItems(targetListId, inputs);
            Notifications.success(
                plural(inputs.length, {
                    one: 'Imported # entry into reading list',
                    other: 'Imported # entries into reading list',
                }),
            );
            onImported?.(targetListId);
            onClose();
        } catch (err) {
            Notifications.error(t`Failed to import reading order`, getErrorMessage(err));
        } finally {
            setIsImporting(false);
        }
    };

    const getStatusLabel = (entry: ResolvedReadingListItem): string => {
        if (entry.status === 'resolved') {
            return t`Resolved`;
        }

        if (entry.status === 'ambiguous') {
            const count = entry.candidates.length;
            return t`Ambiguous (${count})`;
        }

        return t`Missing`;
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
            <DialogTitle>{t`Paste Reading Order`}</DialogTitle>
            <DialogContent>
                <Stack sx={{ gap: 2, pt: 0.5 }}>
                    <Stack sx={{ gap: 1.5 }}>
                        <RadioGroup
                            row
                            value={targetMode}
                            onChange={(e) => setTargetMode(e.target.value as 'existing' | 'new')}
                        >
                            <FormControlLabel
                                value="new"
                                control={<Radio size="small" />}
                                label={t`Create new reading list`}
                            />
                            <FormControlLabel
                                value="existing"
                                disabled={lists.length === 0}
                                control={<Radio size="small" />}
                                label={t`Append to existing list`}
                            />
                        </RadioGroup>

                        {targetMode === 'new' ? (
                            <Stack sx={{ flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5 }}>
                                <TextField
                                    size="small"
                                    fullWidth
                                    required
                                    label={t`Reading list name`}
                                    value={newListName}
                                    onChange={(e) => setNewListName(e.target.value)}
                                    placeholder={t`e.g. Night of the Monster Men`}
                                />
                                <TextField
                                    size="small"
                                    fullWidth
                                    label={t`Description (optional)`}
                                    value={newListDescription}
                                    onChange={(e) => setNewListDescription(e.target.value)}
                                />
                            </Stack>
                        ) : (
                            <FormControl size="small" fullWidth>
                                <InputLabel id="paste-target-list-label">{t`Target reading list`}</InputLabel>
                                <Select
                                    labelId="paste-target-list-label"
                                    label={t`Target reading list`}
                                    value={selectedListId}
                                    onChange={(e) => setSelectedListId(e.target.value)}
                                >
                                    {lists.map((list) => (
                                        <MenuItem key={list.id} value={list.id}>
                                            {list.name}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        )}
                    </Stack>

                    <TextField
                        label={t`Reading order lines`}
                        multiline
                        minRows={5}
                        maxRows={10}
                        fullWidth
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        placeholder={
                            '1. Batman (2016) #1 - Opening issue\n2. Detective Comics (2016) #934-936\n3. Batman Annual #1'
                        }
                    />

                    {parsed.unparsedLines.length > 0 && (
                        <Alert severity="warning">
                            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                                {plural(parsed.unparsedLines.length, {
                                    one: '# line could not be parsed and will be skipped',
                                    other: '# lines could not be parsed and will be skipped',
                                })}
                            </Typography>
                            <Stack sx={{ gap: 0.25 }}>
                                {parsed.unparsedLines.slice(0, 5).map((line) => (
                                    <Typography key={`${line.lineNumber}-${line.rawLine}`} variant="caption">
                                        {`Line ${line.lineNumber}: ${line.reason} ("${line.rawLine.trim()}")`}
                                    </Typography>
                                ))}
                            </Stack>
                        </Alert>
                    )}

                    {resolutionError && (
                        <Alert severity="warning">
                            {t`Could not resolve against server (${resolutionError}). Entries will still be imported for relinking.`}
                        </Alert>
                    )}

                    {parsed.entries.length > 0 && (
                        <Stack sx={{ gap: 1 }}>
                            <Stack
                                sx={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    flexWrap: 'wrap',
                                    gap: 1,
                                }}
                            >
                                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                                    <Chip size="small" label={t`Parsed: ${parsed.entries.length}`} />
                                    <Chip
                                        size="small"
                                        color="success"
                                        variant="outlined"
                                        label={t`Resolved: ${stats.resolved}`}
                                    />
                                    <Chip
                                        size="small"
                                        color="warning"
                                        variant="outlined"
                                        label={t`Ambiguous: ${stats.ambiguous}`}
                                    />
                                    <Chip
                                        size="small"
                                        color="error"
                                        variant="outlined"
                                        label={t`Missing: ${stats.missing}`}
                                    />
                                    {isResolving && <CircularProgress size={16} />}
                                </Stack>

                                <ToggleButtonGroup
                                    size="small"
                                    exclusive
                                    value={previewFilter}
                                    onChange={(_e, next) => {
                                        if (next) {
                                            setPreviewFilter(next);
                                        }
                                    }}
                                >
                                    <ToggleButton value="all">{t`All`}</ToggleButton>
                                    <ToggleButton value="issues">
                                        {t`Issues (${stats.missing + stats.ambiguous})`}
                                    </ToggleButton>
                                </ToggleButtonGroup>
                            </Stack>

                            <Paper variant="outlined">
                                {visiblePreview.length === 0 ? (
                                    <Box sx={{ p: 2, textAlign: 'center' }}>
                                        <Typography variant="body2" color="text.secondary">
                                            {isResolving
                                                ? t`Resolving entries…`
                                                : t`All parsed entries resolved cleanly.`}
                                        </Typography>
                                    </Box>
                                ) : (
                                    <Virtuoso
                                        style={{ height: 220 }}
                                        totalCount={visiblePreview.length}
                                        computeItemKey={(index) => visiblePreview[index].item.id}
                                        itemContent={(index) => {
                                            const entry = visiblePreview[index];
                                            const { item } = entry;
                                            const issueSuffix = item.issueNumber ? ` #${item.issueNumber}` : '';

                                            return (
                                                <Box
                                                    sx={{
                                                        px: 1.5,
                                                        py: 0.75,
                                                        borderBottom: 1,
                                                        borderColor: 'divider',
                                                    }}
                                                >
                                                    <Stack
                                                        sx={{
                                                            flexDirection: 'row',
                                                            alignItems: 'center',
                                                            justifyContent: 'space-between',
                                                            gap: 1,
                                                        }}
                                                    >
                                                        <Box sx={{ minWidth: 0 }}>
                                                            <Typography variant="body2" noWrap>
                                                                {`${item.seriesTitle}${issueSuffix}`}
                                                            </Typography>
                                                            {item.notes && (
                                                                <Typography
                                                                    variant="caption"
                                                                    color="text.secondary"
                                                                    noWrap
                                                                    sx={{ display: 'block' }}
                                                                >
                                                                    {item.notes}
                                                                </Typography>
                                                            )}
                                                        </Box>
                                                        <Chip
                                                            size="small"
                                                            color={getStatusColor(entry.status)}
                                                            label={getStatusLabel(entry)}
                                                        />
                                                    </Stack>
                                                </Box>
                                            );
                                        }}
                                    />
                                )}
                            </Paper>
                        </Stack>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} disabled={isImporting}>
                    {t`Cancel`}
                </Button>
                <Button variant="contained" disabled={!canImport} onClick={() => void handleImport()}>
                    {isImporting
                        ? t`Importing…`
                        : plural(parsed.entries.length, {
                              one: 'Import # entry',
                              other: 'Import # entries',
                          })}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
