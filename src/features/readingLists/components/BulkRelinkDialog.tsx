/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import LinkIcon from '@mui/icons-material/Link';
import SearchIcon from '@mui/icons-material/Search';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type {
    ResolvedReadingListItem,
    ResolverChapterNode,
    ResolverMangaNode,
} from '@/features/readingLists/ReadingLists.types.ts';
import { getReadingListDataSource } from '@/features/readingLists/services/readingListService.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';
import { groupUnresolvedBySeries, matchItemsToTargetManga } from '@/features/readingLists/utils/bulkRelinkHelpers.ts';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { rankRelinkMangaCandidates } from '@/features/readingLists/utils/relinkHelpers.ts';

interface BulkRelinkDialogProps {
    open: boolean;
    listId: string;
    /**
     * When provided, targets these exact entries (e.g. a single series block or multi-selection),
     * even if some or all of them are already resolved (for switching sources in bulk).
     * When omitted, automatically groups all unresolved items in the reading list by series.
     */
    targetEntries?: readonly ResolvedReadingListItem[] | null;
    targetTitle?: string;
    onClose: () => void;
}

const formatMangaSecondary = (manga: ResolverMangaNode, inLibraryLabel: string, notInLibraryLabel: string): string => {
    const sourcePart = manga.sourceName ? manga.sourceName : `Source #${manga.sourceId}`;
    const libPart = manga.inLibrary ? inLibraryLabel : notInLibraryLabel;
    return `${sourcePart} · ${libPart}`;
};

export const BulkRelinkDialog = ({
    open,
    listId,
    targetEntries = null,
    targetTitle,
    onClose,
}: BulkRelinkDialogProps) => {
    const { t } = useLingui();
    const allResolvedEntries = useReadingListsStore((state) => state.resolvedByListId[listId] ?? STABLE_EMPTY_ARRAY);
    const relinkItems = useReadingListsStore((state) => state.relinkItems);

    const isTargetedMode = targetEntries !== null && targetEntries.length > 0;

    const unresolvedGroups = useMemo(
        () => (isTargetedMode ? [] : groupUnresolvedBySeries(allResolvedEntries)),
        [allResolvedEntries, isTargetedMode],
    );

    const [activeSeriesKey, setActiveSeriesKey] = useState<string>('');
    const [allMangas, setAllMangas] = useState<ResolverMangaNode[]>([]);
    const [isLoadingMangas, setIsLoadingMangas] = useState(false);
    const [mangaError, setMangaError] = useState<string | null>(null);
    const [seriesQuery, setSeriesQuery] = useState('');
    const [inLibraryOnly, setInLibraryOnly] = useState(false);

    const [selectedManga, setSelectedManga] = useState<ResolverMangaNode | null>(null);
    const [selectedMangaChapters, setSelectedMangaChapters] = useState<ResolverChapterNode[]>([]);
    const [isLoadingChapters, setIsLoadingChapters] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    const activeGroup = useMemo(() => {
        if (isTargetedMode) {
            return null;
        }
        return unresolvedGroups.find((g) => g.seriesKey === activeSeriesKey) ?? unresolvedGroups[0] ?? null;
    }, [activeSeriesKey, isTargetedMode, unresolvedGroups]);

    const activeEntries: readonly ResolvedReadingListItem[] = useMemo(() => {
        if (isTargetedMode) {
            return targetEntries ?? [];
        }
        return activeGroup?.entries ?? [];
    }, [activeGroup, isTargetedMode, targetEntries]);

    const activeItems = useMemo(() => activeEntries.map((entry) => entry.item), [activeEntries]);

    // Suggested candidate mangas for the active entries (deduplicated from resolver candidates + matching titles in catalog)
    const suggestedMangas = useMemo(() => {
        if (!isTargetedMode && activeGroup) {
            return activeGroup.suggestedMangas;
        }

        const countsByMangaId = new Map<number, { manga: ResolverMangaNode; itemIds: Set<string> }>();
        activeEntries.forEach((entry) => {
            entry.candidates.forEach((candidate) => {
                const existing = countsByMangaId.get(candidate.manga.id);
                if (existing) {
                    existing.itemIds.add(entry.item.id);
                } else {
                    countsByMangaId.set(candidate.manga.id, {
                        manga: candidate.manga,
                        itemIds: new Set([entry.item.id]),
                    });
                }
            });
        });

        return [...countsByMangaId.values()]
            .map(({ manga, itemIds }) => ({
                manga,
                matchedCount: itemIds.size,
                totalInGroup: activeEntries.length,
            }))
            .sort((a, b) => {
                if (a.manga.inLibrary !== b.manga.inLibrary) {
                    return a.manga.inLibrary ? -1 : 1;
                }
                if (a.matchedCount !== b.matchedCount) {
                    return b.matchedCount - a.matchedCount;
                }
                return a.manga.title.localeCompare(b.manga.title);
            });
    }, [activeEntries, activeGroup, isTargetedMode]);

    // Reset dialog state when opened or active group changes
    useEffect(() => {
        if (!open) {
            return;
        }

        const initialTitle =
            targetTitle ??
            (isTargetedMode ? (targetEntries?.[0]?.manga?.title ?? targetEntries?.[0]?.item.seriesTitle ?? '') : '');
        if (isTargetedMode) {
            setSeriesQuery(initialTitle);
        } else if (unresolvedGroups[0]) {
            setActiveSeriesKey(unresolvedGroups[0].seriesKey);
            setSeriesQuery(unresolvedGroups[0].seriesTitle);
        } else {
            setSeriesQuery('');
        }

        setSelectedManga(null);
        setSelectedMangaChapters([]);
        setMangaError(null);
        setIsLoadingMangas(true);

        let cancelled = false;
        getReadingListDataSource()
            .getAllMangas()
            .then((mangas) => {
                if (!cancelled) {
                    setAllMangas(mangas);
                    setIsLoadingMangas(false);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setMangaError(getErrorMessage(err));
                    setIsLoadingMangas(false);
                }
            });

        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    // Update search query when switching series group tabs
    useEffect(() => {
        if (!open || isTargetedMode || !activeGroup) {
            return;
        }
        setSeriesQuery(activeGroup.seriesTitle);
        setSelectedManga(null);
        setSelectedMangaChapters([]);
    }, [activeGroup, isTargetedMode, open]);

    // Fetch chapters for manually selected manga so we can show exact match preview
    useEffect(() => {
        if (!open || !selectedManga) {
            setSelectedMangaChapters([]);
            return undefined;
        }

        let cancelled = false;
        setIsLoadingChapters(true);
        getReadingListDataSource()
            .getChaptersByMangaIds([selectedManga.id])
            .then((chapters) => {
                if (!cancelled) {
                    setSelectedMangaChapters(chapters);
                    setIsLoadingChapters(false);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    Notifications.error(t`Failed to load chapters`, getErrorMessage(err));
                    setIsLoadingChapters(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [open, selectedManga, t]);

    const rankedMangas = useMemo(
        () => rankRelinkMangaCandidates(allMangas, seriesQuery, { inLibraryOnly, limit: 40 }),
        [allMangas, seriesQuery, inLibraryOnly],
    );

    const selectedMangaMatchPreview = useMemo(() => {
        if (!selectedManga || isLoadingChapters) {
            return null;
        }
        return matchItemsToTargetManga(activeItems, selectedMangaChapters);
    }, [activeItems, isLoadingChapters, selectedManga, selectedMangaChapters]);

    const applyBulkRelinkToManga = async (
        manga: ResolverMangaNode,
        preloadedChapters?: readonly ResolverChapterNode[],
    ) => {
        if (!activeItems.length || isSaving) {
            return;
        }

        setIsSaving(true);
        try {
            const chapters = preloadedChapters ?? (await getReadingListDataSource().getChaptersByMangaIds([manga.id]));
            const { matched, unmatched } = matchItemsToTargetManga(activeItems, chapters);

            if (!matched.length) {
                Notifications.error(
                    t`No matching issues found`,
                    t`None of the selected items matched chapters in "${manga.title}".`,
                );
                return;
            }

            await relinkItems(listId, manga, matched);

            const sourceSuffix = manga.sourceName ? ` (${manga.sourceName})` : '';
            if (unmatched.length > 0) {
                Notifications.info(
                    t`Relinked ${matched.length} of ${activeItems.length} items to "${manga.title}"${sourceSuffix} (${unmatched.length} had no matching issue number)`,
                );
            } else {
                Notifications.success(t`Relinked ${matched.length} items to "${manga.title}"${sourceSuffix}`);
            }

            if (isTargetedMode || unresolvedGroups.length <= 1) {
                onClose();
            } else {
                setSelectedManga(null);
            }
        } catch (err) {
            Notifications.error(t`Failed to bulk relink items`, getErrorMessage(err));
        } finally {
            setIsSaving(false);
        }
    };

    const dialogHeading = isTargetedMode
        ? t`Relink ${targetTitle ?? activeEntries[0]?.item.seriesTitle ?? ''} (${activeEntries.length})`
        : t`Bulk Relink Unresolved Items`;

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
            <DialogTitle>{dialogHeading}</DialogTitle>
            <DialogContent>
                <Stack sx={{ gap: 2, pt: 0.5 }}>
                    {!isTargetedMode && unresolvedGroups.length === 0 && (
                        <Alert severity="success">{t`All items in this reading list are resolved!`}</Alert>
                    )}

                    {!isTargetedMode && unresolvedGroups.length > 1 && (
                        <Stack sx={{ flexDirection: 'row', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
                            <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>
                                {t`Unresolved series:`}
                            </Typography>
                            {unresolvedGroups.map((group) => (
                                <Chip
                                    key={group.seriesKey}
                                    size="small"
                                    color={activeGroup?.seriesKey === group.seriesKey ? 'primary' : 'default'}
                                    variant={activeGroup?.seriesKey === group.seriesKey ? 'filled' : 'outlined'}
                                    label={`${group.seriesTitle} (${group.entries.length})`}
                                    onClick={() => setActiveSeriesKey(group.seriesKey)}
                                />
                            ))}
                        </Stack>
                    )}

                    {activeEntries.length > 0 && (
                        <>
                            <Paper variant="outlined" sx={{ p: 1.5 }}>
                                <Typography variant="subtitle2">
                                    {plural(activeEntries.length, {
                                        one: `Relinking # item`,
                                        other: `Relinking # items`,
                                    })}
                                    {activeGroup ? ` — ${activeGroup.seriesTitle}` : ''}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {t`Pick a single series/source below to match and link all issues by issue number in one step.`}
                                </Typography>
                            </Paper>

                            {suggestedMangas.length > 0 && (
                                <Stack sx={{ gap: 1 }}>
                                    <Typography variant="subtitle2">
                                        {t`Suggested sources (${suggestedMangas.length})`}
                                    </Typography>
                                    <Paper variant="outlined">
                                        <List dense disablePadding>
                                            {suggestedMangas.map(({ manga, matchedCount, totalInGroup }) => (
                                                <ListItem
                                                    key={manga.id}
                                                    divider
                                                    secondaryAction={
                                                        <Button
                                                            size="small"
                                                            variant={manga.inLibrary ? 'contained' : 'outlined'}
                                                            startIcon={<AutoFixHighIcon fontSize="small" />}
                                                            disabled={isSaving}
                                                            onClick={() => void applyBulkRelinkToManga(manga)}
                                                        >
                                                            {t`Relink ${matchedCount}`}
                                                        </Button>
                                                    }
                                                    sx={{ pr: 16 }}
                                                >
                                                    <ListItemText
                                                        primary={
                                                            <Stack
                                                                sx={{
                                                                    flexDirection: 'row',
                                                                    alignItems: 'center',
                                                                    gap: 0.75,
                                                                    flexWrap: 'wrap',
                                                                }}
                                                            >
                                                                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                                    {manga.title}
                                                                </Typography>
                                                                {manga.inLibrary && (
                                                                    <Chip
                                                                        size="small"
                                                                        color="success"
                                                                        variant="outlined"
                                                                        label={t`In library`}
                                                                    />
                                                                )}
                                                            </Stack>
                                                        }
                                                        secondary={`${
                                                            manga.sourceName
                                                                ? manga.sourceName
                                                                : `Source #${manga.sourceId}`
                                                        } · ${t`Matches ${matchedCount} / ${totalInGroup}`}`}
                                                    />
                                                </ListItem>
                                            ))}
                                        </List>
                                    </Paper>
                                    <Divider />
                                </Stack>
                            )}

                            <Stack sx={{ gap: 1 }}>
                                <Typography variant="subtitle2">{t`Or pick any series in Suwayomi`}</Typography>
                                <Stack
                                    sx={{
                                        flexDirection: { xs: 'column', sm: 'row' },
                                        gap: 1,
                                        alignItems: { sm: 'center' },
                                    }}
                                >
                                    <TextField
                                        size="small"
                                        fullWidth
                                        label={t`Search series`}
                                        value={seriesQuery}
                                        onChange={(e) => setSeriesQuery(e.target.value)}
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
                                    <FormControlLabel
                                        sx={{ flexShrink: 0 }}
                                        control={
                                            <Switch
                                                size="small"
                                                checked={inLibraryOnly}
                                                onChange={(e) => setInLibraryOnly(e.target.checked)}
                                            />
                                        }
                                        label={t`In library only`}
                                    />
                                </Stack>

                                {mangaError && <Alert severity="error">{mangaError}</Alert>}

                                <Paper variant="outlined" sx={{ height: 220, overflowY: 'auto' }}>
                                    {isLoadingMangas ? (
                                        <Stack sx={{ height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                                            <CircularProgress size={24} />
                                        </Stack>
                                    ) : (
                                        <List dense disablePadding>
                                            {rankedMangas.length === 0 && (
                                                <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                                                    {t`No matching series found`}
                                                </Typography>
                                            )}
                                            {rankedMangas.map((manga) => (
                                                <ListItemButton
                                                    key={manga.id}
                                                    selected={selectedManga?.id === manga.id}
                                                    onClick={() => setSelectedManga(manga)}
                                                >
                                                    <ListItemText
                                                        primary={manga.title}
                                                        secondary={formatMangaSecondary(
                                                            manga,
                                                            t`In library`,
                                                            t`Not in library`,
                                                        )}
                                                    />
                                                </ListItemButton>
                                            ))}
                                        </List>
                                    )}
                                </Paper>

                                {selectedManga && (
                                    <Paper variant="outlined" sx={{ p: 1.5 }}>
                                        <Stack
                                            sx={{
                                                flexDirection: { xs: 'column', sm: 'row' },
                                                alignItems: { sm: 'center' },
                                                justifyContent: 'space-between',
                                                gap: 1,
                                            }}
                                        >
                                            <Box sx={{ minWidth: 0 }}>
                                                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                    {selectedManga.title}
                                                    {selectedManga.sourceName ? ` — ${selectedManga.sourceName}` : ''}
                                                </Typography>
                                                {isLoadingChapters ? (
                                                    <Stack
                                                        sx={{
                                                            flexDirection: 'row',
                                                            alignItems: 'center',
                                                            gap: 0.75,
                                                            mt: 0.25,
                                                        }}
                                                    >
                                                        <CircularProgress size={14} />
                                                        <Typography variant="caption" color="text.secondary">
                                                            {t`Checking chapter matches…`}
                                                        </Typography>
                                                    </Stack>
                                                ) : (
                                                    selectedMangaMatchPreview && (
                                                        <Typography
                                                            variant="caption"
                                                            color={
                                                                selectedMangaMatchPreview.matched.length > 0
                                                                    ? 'success.main'
                                                                    : 'warning.main'
                                                            }
                                                        >
                                                            {t`Matches ${selectedMangaMatchPreview.matched.length} of ${activeItems.length} items`}
                                                            {selectedMangaMatchPreview.unmatched.length > 0
                                                                ? ` (${t`${selectedMangaMatchPreview.unmatched.length} unmatched`})`
                                                                : ''}
                                                        </Typography>
                                                    )
                                                )}
                                            </Box>

                                            <Button
                                                variant="contained"
                                                size="small"
                                                startIcon={<LinkIcon />}
                                                disabled={
                                                    isSaving ||
                                                    isLoadingChapters ||
                                                    !selectedMangaMatchPreview ||
                                                    selectedMangaMatchPreview.matched.length === 0
                                                }
                                                onClick={() =>
                                                    void applyBulkRelinkToManga(selectedManga, selectedMangaChapters)
                                                }
                                            >
                                                {selectedMangaMatchPreview
                                                    ? t`Relink ${selectedMangaMatchPreview.matched.length} matched`
                                                    : t`Relink matched`}
                                            </Button>
                                        </Stack>
                                    </Paper>
                                )}
                            </Stack>
                        </>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} disabled={isSaving}>
                    {t`Close`}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
