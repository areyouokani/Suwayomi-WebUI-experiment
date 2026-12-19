/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import type { FolderItemRecord, FolderRecord } from '@/features/folders/Folders.types.ts';
import { getFolderAncestors } from '@/features/folders/utils/folderTree.ts';

interface PruneDormantDialogProps {
    open: boolean;
    categoryName: string;
    categoryFolders: readonly FolderRecord[];
    dormantItems: readonly FolderItemRecord[];
    onClose: () => void;
    onPrune: (itemIds: string[]) => Promise<void>;
}

export const PruneDormantDialog = ({
    open,
    categoryName,
    categoryFolders,
    dormantItems,
    onClose,
    onPrune,
}: PruneDormantDialogProps) => {
    const { t } = useLingui();

    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isPruning, setIsPruning] = useState(false);

    useEffect(() => {
        if (open) {
            setSelectedIds(dormantItems.map((item) => item.id));
            setIsPruning(false);
        }
    }, [open, dormantItems]);

    const folderPathById = useMemo(() => {
        const map = new Map<string, string>();
        categoryFolders.forEach((folder) => {
            const path = getFolderAncestors(categoryFolders, folder.id)
                .map((node) => node.name)
                .join(' › ');
            map.set(folder.id, path);
        });
        return map;
    }, [categoryFolders]);

    const handleToggle = (itemId: string) => {
        setSelectedIds((prev) => (prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]));
    };

    const handleConfirm = async () => {
        if (!selectedIds.length || isPruning) {
            return;
        }
        setIsPruning(true);
        try {
            await onPrune(selectedIds);
            onClose();
        } finally {
            setIsPruning(false);
        }
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
            <DialogTitle>{t`Dormant folder entries in "${categoryName}"`}</DialogTitle>
            <DialogContent>
                <Stack sx={{ gap: 1.5, pt: 0.5 }}>
                    <Alert severity="info">
                        {t`These series are no longer in "${categoryName}". Their folder positions are preserved if you add them back to "${categoryName}", or you can prune them below.`}
                    </Alert>

                    {dormantItems.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
                            {t`No dormant folder entries in this category.`}
                        </Typography>
                    ) : (
                        <>
                            <Stack sx={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Typography variant="caption" color="text.secondary">
                                    {plural(selectedIds.length, {
                                        one: '# selected',
                                        other: '# selected',
                                    })}
                                </Typography>
                                <Stack sx={{ flexDirection: 'row', gap: 1 }}>
                                    <Button
                                        size="small"
                                        onClick={() => setSelectedIds(dormantItems.map((item) => item.id))}
                                    >
                                        {t`Select all`}
                                    </Button>
                                    <Button size="small" onClick={() => setSelectedIds([])}>
                                        {t`Clear`}
                                    </Button>
                                </Stack>
                            </Stack>

                            <List dense sx={{ maxHeight: 280, overflowY: 'auto', p: 0 }}>
                                {dormantItems.map((item) => {
                                    const checked = selectedIds.includes(item.id);
                                    const path = folderPathById.get(item.folderId) ?? item.folderId;

                                    return (
                                        <ListItemButton
                                            key={item.id}
                                            selected={checked}
                                            onClick={() => handleToggle(item.id)}
                                        >
                                            <Checkbox size="small" checked={checked} tabIndex={-1} disableRipple />
                                            <ListItemText primary={item.seriesTitle} secondary={path} />
                                        </ListItemButton>
                                    );
                                })}
                            </List>
                        </>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} disabled={isPruning}>
                    {t`Cancel`}
                </Button>
                <Button
                    variant="contained"
                    color="error"
                    disabled={selectedIds.length === 0 || isPruning}
                    onClick={() => void handleConfirm()}
                >
                    {isPruning
                        ? t`Pruning…`
                        : plural(selectedIds.length, {
                              one: 'Prune # entry',
                              other: 'Prune # entries',
                          })}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
