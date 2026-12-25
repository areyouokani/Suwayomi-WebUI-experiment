/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CallSplitIcon from '@mui/icons-material/CallSplit';
import SearchIcon from '@mui/icons-material/Search';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import type { ReadingListSeriesBlock } from '@/features/readingLists/utils/readingListBlocks.ts';

interface SplitBlockDialogProps {
    open: boolean;
    block: ReadingListSeriesBlock | null;
    onSplitBefore: (itemId: string) => void;
    onClose: () => void;
}

export const SplitBlockDialog = ({ open, block, onSplitBefore, onClose }: SplitBlockDialogProps) => {
    const { t } = useLingui();
    const [query, setQuery] = useState('');

    useEffect(() => {
        if (open) {
            setQuery('');
        }
    }, [open, block?.id]);

    const splitCandidates = useMemo(() => {
        if (!block || block.entries.length < 2) {
            return [];
        }

        const trimmed = query.trim().toLowerCase();
        return block.entries
            .map((entry, idx) => ({ entry, idx }))
            .slice(1)
            .filter(({ entry }) => {
                if (!trimmed) {
                    return true;
                }
                const issue = (entry.item.issueNumber ?? '').toLowerCase();
                const chapter = (entry.chapter?.name ?? entry.item.chapterName ?? '').toLowerCase();
                const notes = (entry.item.notes ?? '').toLowerCase();
                return issue.includes(trimmed) || chapter.includes(trimmed) || notes.includes(trimmed);
            });
    }, [block, query]);

    if (!block) {
        return null;
    }

    const total = block.entries.length;

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
            <DialogTitle>
                {t`Split "${block.seriesTitle}"`}
                {block.issueRangeLabel ? ` (${block.issueRangeLabel})` : ''}
            </DialogTitle>
            <DialogContent>
                <Stack sx={{ gap: 1.5, pt: 0.5 }}>
                    <Typography variant="body2" color="text.secondary">
                        {t`Select the first issue of the new block. Everything before it stays in the top block; the selected issue and everything after it become a separate movable block.`}
                    </Typography>

                    {total > 10 && (
                        <TextField
                            size="small"
                            fullWidth
                            autoFocus
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={t`Filter by issue number or chapter name…`}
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
                    )}

                    <Paper variant="outlined" sx={{ maxHeight: 360, overflowY: 'auto' }}>
                        <List dense disablePadding>
                            {splitCandidates.length === 0 && (
                                <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                                    {t`No matching issues`}
                                </Typography>
                            )}
                            {splitCandidates.map(({ entry, idx }) => {
                                const issueLabel = entry.item.issueNumber
                                    ? `${block.seriesTitle} #${entry.item.issueNumber}`
                                    : (entry.chapter?.name ?? entry.item.chapterName ?? block.seriesTitle);
                                const firstHalfCount = idx;
                                const secondHalfCount = total - idx;
                                const chapterSubtitle = entry.chapter?.name ?? entry.item.chapterName;

                                return (
                                    <ListItemButton
                                        key={entry.item.id}
                                        divider
                                        onClick={() => {
                                            onSplitBefore(entry.item.id);
                                            onClose();
                                        }}
                                    >
                                        <ListItemText
                                            primary={issueLabel}
                                            secondary={
                                                chapterSubtitle && chapterSubtitle !== issueLabel
                                                    ? `${chapterSubtitle} · ${t`${firstHalfCount} above / ${secondHalfCount} below`}`
                                                    : t`${firstHalfCount} above / ${secondHalfCount} below`
                                            }
                                        />
                                        <Chip
                                            size="small"
                                            color="primary"
                                            variant="outlined"
                                            icon={<CallSplitIcon />}
                                            label={t`Split here`}
                                        />
                                    </ListItemButton>
                                );
                            })}
                        </List>
                    </Paper>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>{t`Cancel`}</Button>
            </DialogActions>
        </Dialog>
    );
};
