/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import type { FolderDeleteMode, FolderRecord } from '@/features/folders/Folders.types.ts';

const BoxLabel = ({ title, subtitle }: { title: string; subtitle: string }) => (
    <Stack sx={{ py: 0.5 }}>
        <Typography variant="body2">{title}</Typography>
        <Typography variant="caption" color="text.secondary">
            {subtitle}
        </Typography>
    </Stack>
);

interface DeleteFolderDialogProps {
    open: boolean;
    folder: FolderRecord | null;
    subfolderCount: number;
    seriesCount: number;
    onClose: () => void;
    onConfirm: (mode: FolderDeleteMode) => Promise<void>;
}

export const DeleteFolderDialog = ({
    open,
    folder,
    subfolderCount,
    seriesCount,
    onClose,
    onConfirm,
}: DeleteFolderDialogProps) => {
    const { t } = useLingui();

    const [mode, setMode] = useState<FolderDeleteMode>('reparent');
    const [isDeleting, setIsDeleting] = useState(false);

    useEffect(() => {
        if (open) {
            setMode('reparent');
            setIsDeleting(false);
        }
    }, [open]);

    if (!folder) {
        return null;
    }

    const handleConfirm = async () => {
        if (isDeleting) {
            return;
        }

        setIsDeleting(true);
        try {
            await onConfirm(mode);
            onClose();
        } finally {
            setIsDeleting(false);
        }
    };

    const hasContents = subfolderCount > 0 || seriesCount > 0;
    const parentTargetLabel = folder.parentId ? t`parent folder` : t`category root (unfiled)`;

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
            <DialogTitle>{t`Delete folder "${folder.name}"`}</DialogTitle>
            <DialogContent>
                <Stack sx={{ gap: 1.5, pt: 0.5 }}>
                    <Alert severity="info">
                        {t`Deleting a folder is non-destructive and never removes any series from your Suwayomi library or categories.`}
                    </Alert>

                    {hasContents && (
                        <RadioGroup value={mode} onChange={(e) => setMode(e.target.value as FolderDeleteMode)}>
                            <FormControlLabel
                                value="reparent"
                                control={<Radio size="small" />}
                                label={
                                    <BoxLabel
                                        title={t`Keep subfolders and move contents to ${parentTargetLabel}`}
                                        subtitle={t`Recommended — preserves nested subfolders and series organization.`}
                                    />
                                }
                            />
                            <FormControlLabel
                                value="unfile"
                                control={<Radio size="small" />}
                                label={
                                    <BoxLabel
                                        title={t`Delete folder and all subfolders`}
                                        subtitle={t`All series stay in this category as unfiled entries.`}
                                    />
                                }
                            />
                        </RadioGroup>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} disabled={isDeleting}>
                    {t`Cancel`}
                </Button>
                <Button variant="contained" color="error" onClick={() => void handleConfirm()} disabled={isDeleting}>
                    {isDeleting ? t`Deleting…` : t`Delete folder`}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
