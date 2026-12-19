/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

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
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type {
    ResolvedReadingListItem,
    ResolverChapterNode,
    ResolverMangaNode,
} from '@/features/readingLists/ReadingLists.types.ts';
import { getReadingListDataSource } from '@/features/readingLists/services/readingListService.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';
import { rankRelinkMangaCandidates } from '@/features/readingLists/utils/relinkHelpers.ts';

interface RelinkItemDialogProps {
    open: boolean;
    listId: string;
    entry: ResolvedReadingListItem | null;
    onClose: () => void;
}

export const RelinkItemDialog = ({ open, listId, entry, onClose }: RelinkItemDialogProps) => {
    const { t } = useLingui();
    const relinkItem = useReadingListsStore((state) => state.relinkItem);

    const [allMangas, setAllMangas] = useState<ResolverMangaNode[]>([]);
    const [isLoadingMangas, setIsLoadingMangas] = useState(false);
    const [mangaError, setMangaError] = useState<string | null>(null);
    const [seriesQuery, setSeriesQuery] = useState('');
    const [inLibraryOnly, setInLibraryOnly] = useState(false);

    const [selectedManga, setSelectedManga] = useState<ResolverMangaNode | null>(null);
    const [chapters, setChapters] = useState<ResolverChapterNode[]>([]);
    const [isLoadingChapters, setIsLoadingChapters] = useState(false);
    const [chapterQuery, setChapterQuery] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (!open || !entry) {
            return;
        }

        setSeriesQuery(entry.item.seriesTitle);
        setChapterQuery(entry.item.issueNumber ?? '');
        setSelectedManga(entry.manga ?? null);
        setChapters([]);
        setMangaError(null);
        setIsLoadingMangas(true);

        let cancelled = false;
        getReadingListDataSource()
            .getAllMangas()
            .then((mangas) => {
                if (cancelled) {
                    return;
                }
                setAllMangas(mangas);
                setIsLoadingMangas(false);
            })
            .catch((err) => {
                if (cancelled) {
                    return;
                }
                setMangaError(getErrorMessage(err));
                setIsLoadingMangas(false);
            });

        return () => {
            cancelled = true;
        };
    }, [open, entry]);

    useEffect(() => {
        if (!open || !selectedManga) {
            setChapters([]);
            return undefined;
        }

        let cancelled = false;
        setIsLoadingChapters(true);

        getReadingListDataSource()
            .getChaptersByMangaIds([selectedManga.id])
            .then((fetched) => {
                if (cancelled) {
                    return;
                }
                const sorted = [...fetched].sort((a, b) => a.sourceOrder - b.sourceOrder);
                setChapters(sorted);
                setIsLoadingChapters(false);
            })
            .catch((err) => {
                if (cancelled) {
                    return;
                }
                Notifications.error(t`Failed to load chapters`, getErrorMessage(err));
                setIsLoadingChapters(false);
            });

        return () => {
            cancelled = true;
        };
    }, [open, selectedManga, t]);

    const rankedMangas = useMemo(
        () => rankRelinkMangaCandidates(allMangas, seriesQuery, { inLibraryOnly, limit: 40 }),
        [allMangas, seriesQuery, inLibraryOnly],
    );

    const filteredChapters = useMemo(() => {
        const trimmed = chapterQuery.trim().toLowerCase();
        if (!trimmed) {
            return chapters;
        }

        return chapters.filter((chapter) => {
            const chapterNumText = chapter.chapterNumber >= 0 ? String(chapter.chapterNumber) : '';
            return (
                chapter.name.toLowerCase().includes(trimmed) ||
                chapterNumText.includes(trimmed) ||
                (chapter.scanlator ?? '').toLowerCase().includes(trimmed)
            );
        });
    }, [chapters, chapterQuery]);

    const handleSelectChapter = async (manga: ResolverMangaNode, chapter: ResolverChapterNode) => {
        if (!entry || isSaving) {
            return;
        }

        setIsSaving(true);
        try {
            await relinkItem(listId, entry.item.id, manga, chapter);
            Notifications.success(t`Reading list item relinked`);
            onClose();
        } catch (err) {
            Notifications.error(t`Failed to relink item`, getErrorMessage(err));
        } finally {
            setIsSaving(false);
        }
    };

    if (!entry) {
        return null;
    }

    const { item, candidates } = entry;
    const issueSuffix = item.issueNumber ? ` #${item.issueNumber}` : '';

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
            <DialogTitle>{t`Relink Reading List Item`}</DialogTitle>
            <DialogContent>
                <Stack sx={{ gap: 2, pt: 0.5 }}>
                    <Paper variant="outlined" sx={{ p: 1.5 }}>
                        <Typography variant="caption" color="text.secondary">
                            {t`Stored entry metadata`}
                        </Typography>
                        <Typography variant="subtitle1">{`${item.seriesTitle}${issueSuffix}`}</Typography>
                        {(item.chapterName || item.scanlator) && (
                            <Typography variant="body2" color="text.secondary">
                                {item.chapterName ?? ''}
                                {item.chapterName && item.scanlator ? ' — ' : ''}
                                {item.scanlator ?? ''}
                            </Typography>
                        )}
                        {item.notes && (
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                                {item.notes}
                            </Typography>
                        )}
                    </Paper>

                    {candidates.length > 0 && (
                        <Stack sx={{ gap: 1 }}>
                            <Typography variant="subtitle2">{t`Suggested matches (${candidates.length})`}</Typography>
                            <Paper variant="outlined">
                                <List dense disablePadding>
                                    {candidates.map((candidate) => (
                                        <ListItemButton
                                            key={`${candidate.manga.id}-${candidate.chapter.id}`}
                                            disabled={isSaving}
                                            onClick={() => void handleSelectChapter(candidate.manga, candidate.chapter)}
                                        >
                                            <ListItemText
                                                primary={`${candidate.manga.title} — ${candidate.chapter.name}`}
                                                secondary={candidate.chapter.scanlator ?? t`No scanlator`}
                                            />
                                            <Chip size="small" color="primary" icon={<LinkIcon />} label={t`Select`} />
                                        </ListItemButton>
                                    ))}
                                </List>
                            </Paper>
                            <Divider />
                        </Stack>
                    )}

                    <Stack sx={{ gap: 1 }}>
                        <Stack
                            sx={{
                                flexDirection: { xs: 'column', sm: 'row' },
                                gap: 1,
                                alignItems: { sm: 'center' },
                                justifyContent: 'space-between',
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

                        <Box
                            sx={{
                                display: 'grid',
                                gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
                                gap: 1.5,
                            }}
                        >
                            <Paper variant="outlined" sx={{ height: 280, overflowY: 'auto' }}>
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
                                                    secondary={manga.inLibrary ? t`In library` : t`Not in library`}
                                                />
                                            </ListItemButton>
                                        ))}
                                    </List>
                                )}
                            </Paper>

                            <Paper variant="outlined" sx={{ height: 280, display: 'flex', flexDirection: 'column' }}>
                                <Box sx={{ p: 1, borderBottom: 1, borderColor: 'divider' }}>
                                    <TextField
                                        size="small"
                                        fullWidth
                                        disabled={!selectedManga}
                                        placeholder={t`Filter chapters…`}
                                        value={chapterQuery}
                                        onChange={(e) => setChapterQuery(e.target.value)}
                                    />
                                </Box>
                                <Box sx={{ flexGrow: 1, overflowY: 'auto' }}>
                                    {!selectedManga && (
                                        <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                                            {t`Select a series on the left to pick a chapter.`}
                                        </Typography>
                                    )}
                                    {selectedManga && isLoadingChapters && (
                                        <Stack sx={{ height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                                            <CircularProgress size={24} />
                                        </Stack>
                                    )}
                                    {selectedManga && !isLoadingChapters && (
                                        <List dense disablePadding>
                                            {filteredChapters.length === 0 && (
                                                <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                                                    {t`No matching chapters found`}
                                                </Typography>
                                            )}
                                            {filteredChapters.map((chapter) => (
                                                <ListItemButton
                                                    key={chapter.id}
                                                    disabled={isSaving}
                                                    onClick={() => void handleSelectChapter(selectedManga, chapter)}
                                                >
                                                    <ListItemText
                                                        primary={chapter.name}
                                                        secondary={
                                                            chapter.chapterNumber >= 0
                                                                ? `#${chapter.chapterNumber}${chapter.scanlator ? ` — ${chapter.scanlator}` : ''}`
                                                                : (chapter.scanlator ?? undefined)
                                                        }
                                                    />
                                                </ListItemButton>
                                            ))}
                                        </List>
                                    )}
                                </Box>
                            </Paper>
                        </Box>
                    </Stack>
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
