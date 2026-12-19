/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import AddIcon from '@mui/icons-material/Add';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Radio from '@mui/material/Radio';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { AwaitableComponentProps } from 'awaitable-component';
import { useEffect, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type {
    NewReadingListItemInput,
    ResolverChapterNode,
    ResolverMangaNode,
} from '@/features/readingLists/ReadingLists.types.ts';
import { getReadingListDataSource } from '@/features/readingLists/services/readingListService.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';

export interface AddChapterCandidate {
    id: number;
    mangaId: number;
    name?: string | null;
    chapterNumber?: number;
    sourceOrder?: number;
    scanlator?: string | null;
}

export interface AddToReadingListDialogProps extends AwaitableComponentProps<void> {
    mode: 'mangas' | 'chapters';
    mangaIds?: number[];
    mangaTitleHint?: string;
    chapters?: AddChapterCandidate[];
}

const toNewItemInput = (
    manga: ResolverMangaNode | undefined,
    chapter: ResolverChapterNode,
): NewReadingListItemInput => ({
    mangaId: chapter.mangaId,
    chapterId: chapter.id,
    sourceOrder: chapter.sourceOrder,
    seriesTitle: manga?.title ?? `Series #${chapter.mangaId}`,
    issueNumber:
        Number.isFinite(chapter.chapterNumber) && chapter.chapterNumber >= 0 ? String(chapter.chapterNumber) : null,
    chapterName: chapter.name,
    scanlator: chapter.scanlator,
    thumbnailUrl: manga?.thumbnailUrl ?? null,
});

export const AddToReadingListDialog = (props: AddToReadingListDialogProps) => {
    const { isVisible, onSubmit, onDismiss, onExitComplete } = props;
    const { t } = useLingui();

    const lists = useReadingListsStore((state) => state.lists);
    const listSummaries = useReadingListsStore((state) => state.listSummaries);
    const isLoadingLists = useReadingListsStore((state) => state.isLoadingLists);
    const loadLists = useReadingListsStore((state) => state.loadLists);
    const createList = useReadingListsStore((state) => state.createList);
    const addItems = useReadingListsStore((state) => state.addItems);

    const [selectedListId, setSelectedListId] = useState<string>('');
    const [newListName, setNewListName] = useState('');
    const [unreadOnly, setUnreadOnly] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        void loadLists();
    }, [loadLists]);

    useEffect(() => {
        if (!selectedListId && lists.length > 0) {
            setSelectedListId(lists[0].id);
        }
    }, [lists, selectedListId]);

    const handleCreateInlineList = async () => {
        const trimmed = newListName.trim();
        if (!trimmed || isSaving) {
            return;
        }

        setIsSaving(true);
        try {
            const created = await createList({ name: trimmed });
            setSelectedListId(created.id);
            setNewListName('');
            Notifications.success(t`Reading list created`);
        } catch (err) {
            Notifications.error(t`Failed to create reading list`, getErrorMessage(err));
        } finally {
            setIsSaving(false);
        }
    };

    const handleConfirmAdd = async () => {
        if (!selectedListId || isSaving) {
            return;
        }

        setIsSaving(true);
        try {
            const dataSource = getReadingListDataSource();
            let itemsToAdd: NewReadingListItemInput[] = [];

            if (props.mode === 'mangas') {
                const mangaIds = props.mangaIds ?? [];
                const [mangas, chapters] = await Promise.all([
                    dataSource.getMangasByIds(mangaIds),
                    dataSource.getChaptersByMangaIds(mangaIds),
                ]);
                const mangaById = new Map(mangas.map((manga) => [manga.id, manga]));

                const chaptersByManga = new Map<number, ResolverChapterNode[]>();
                chapters.forEach((chapter) => {
                    if (unreadOnly && chapter.isRead) {
                        return;
                    }
                    const existing = chaptersByManga.get(chapter.mangaId);
                    if (existing) {
                        existing.push(chapter);
                    } else {
                        chaptersByManga.set(chapter.mangaId, [chapter]);
                    }
                });

                itemsToAdd = mangaIds.flatMap((mangaId) => {
                    const manga = mangaById.get(mangaId);
                    const sortedChapters = [...(chaptersByManga.get(mangaId) ?? [])].sort(
                        (a, b) => a.sourceOrder - b.sourceOrder,
                    );
                    return sortedChapters.map((chapter) => toNewItemInput(manga, chapter));
                });
            } else {
                const candidateChapters = props.chapters ?? [];
                const chapterIds = candidateChapters.map((ch) => ch.id);
                const mangaIds = [...new Set(candidateChapters.map((ch) => ch.mangaId))];

                const [fetchedChapters, fetchedMangas] = await Promise.all([
                    dataSource.getChaptersByIds(chapterIds),
                    dataSource.getMangasByIds(mangaIds),
                ]);

                const chapterById = new Map(fetchedChapters.map((ch) => [ch.id, ch]));
                const mangaById = new Map(fetchedMangas.map((m) => [m.id, m]));

                itemsToAdd = candidateChapters.map((candidate) => {
                    const liveChapter = chapterById.get(candidate.id);
                    const manga = mangaById.get(candidate.mangaId);

                    if (liveChapter) {
                        return toNewItemInput(manga, liveChapter);
                    }

                    return {
                        mangaId: candidate.mangaId,
                        chapterId: candidate.id,
                        sourceOrder: candidate.sourceOrder ?? null,
                        seriesTitle: manga?.title ?? `Series #${candidate.mangaId}`,
                        issueNumber:
                            candidate.chapterNumber !== undefined && candidate.chapterNumber >= 0
                                ? String(candidate.chapterNumber)
                                : null,
                        chapterName: candidate.name ?? null,
                        scanlator: candidate.scanlator ?? null,
                        thumbnailUrl: manga?.thumbnailUrl ?? null,
                    };
                });
            }

            if (itemsToAdd.length === 0) {
                Notifications.info(t`No chapters matched to add`);
                onDismiss();
                return;
            }

            await addItems(selectedListId, itemsToAdd);
            Notifications.success(
                plural(itemsToAdd.length, {
                    one: 'Added # entry to reading list',
                    other: 'Added # entries to reading list',
                }),
            );
            onSubmit();
        } catch (err) {
            Notifications.error(t`Failed to add to reading list`, getErrorMessage(err));
        } finally {
            setIsSaving(false);
        }
    };

    const targetDescription = (() => {
        if (props.mode === 'mangas') {
            const mangaCount = props.mangaIds?.length ?? 0;
            if (mangaCount === 1 && props.mangaTitleHint) {
                return t`Add chapters from "${props.mangaTitleHint}"`;
            }

            return plural(mangaCount, {
                one: 'Add chapters from # series',
                other: 'Add chapters from # series',
            });
        }

        const chapterCount = props.chapters?.length ?? 0;
        return plural(chapterCount, {
            one: 'Add # chapter',
            other: 'Add # chapters',
        });
    })();

    return (
        <Dialog
            open={isVisible}
            onClose={onDismiss}
            slotProps={{
                transition: {
                    onExited: onExitComplete,
                },
            }}
            fullWidth
            maxWidth="xs"
        >
            <DialogTitle>{t`Add to Reading List`}</DialogTitle>
            <DialogContent>
                <Stack sx={{ gap: 1.5, pt: 0.5 }}>
                    <Typography variant="body2" color="text.secondary">
                        {targetDescription}
                    </Typography>

                    {props.mode === 'mangas' && (
                        <FormControlLabel
                            control={
                                <Checkbox
                                    size="small"
                                    checked={unreadOnly}
                                    onChange={(e) => setUnreadOnly(e.target.checked)}
                                />
                            }
                            label={t`Unread chapters only`}
                        />
                    )}

                    {isLoadingLists && lists.length === 0 ? (
                        <Stack sx={{ py: 3, alignItems: 'center' }}>
                            <CircularProgress size={24} />
                        </Stack>
                    ) : (
                        <List dense sx={{ maxHeight: 240, overflowY: 'auto', p: 0 }}>
                            {lists.length === 0 && (
                                <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
                                    {t`No reading lists yet. Create one below.`}
                                </Typography>
                            )}
                            {lists.map((list) => {
                                const summary = listSummaries[list.id];
                                const total = summary?.totalCount ?? 0;

                                return (
                                    <ListItemButton
                                        key={list.id}
                                        selected={selectedListId === list.id}
                                        onClick={() => setSelectedListId(list.id)}
                                    >
                                        <Radio
                                            size="small"
                                            checked={selectedListId === list.id}
                                            tabIndex={-1}
                                            disableRipple
                                        />
                                        <ListItemText
                                            primary={list.name}
                                            secondary={plural(total, {
                                                one: '# item',
                                                other: '# items',
                                            })}
                                        />
                                    </ListItemButton>
                                );
                            })}
                        </List>
                    )}

                    <Divider />

                    <Stack sx={{ flexDirection: 'row', gap: 1, alignItems: 'center' }}>
                        <TextField
                            size="small"
                            fullWidth
                            label={t`New reading list`}
                            value={newListName}
                            onChange={(e) => setNewListName(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleCreateInlineList();
                                }
                            }}
                        />
                        <Button
                            variant="outlined"
                            size="small"
                            startIcon={<AddIcon />}
                            disabled={!newListName.trim() || isSaving}
                            onClick={() => void handleCreateInlineList()}
                        >
                            {t`Create`}
                        </Button>
                    </Stack>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onDismiss} disabled={isSaving}>
                    {t`Cancel`}
                </Button>
                <Button
                    variant="contained"
                    onClick={() => void handleConfirmAdd()}
                    disabled={!selectedListId || isSaving}
                >
                    {isSaving ? t`Adding…` : t`Add`}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
