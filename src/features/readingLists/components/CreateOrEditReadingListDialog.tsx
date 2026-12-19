/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useEffect, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import type { ReadingListRecord } from '@/features/readingLists/ReadingLists.types.ts';

interface CreateOrEditReadingListDialogProps {
    open: boolean;
    list?: ReadingListRecord | null;
    onClose: () => void;
    onSubmit: (values: { name: string; description: string | null }) => Promise<void>;
}

export const CreateOrEditReadingListDialog = ({
    open,
    list,
    onClose,
    onSubmit,
}: CreateOrEditReadingListDialogProps) => {
    const { t } = useLingui();
    const isEditMode = !!list;

    const [name, setName] = useState(list?.name ?? '');
    const [description, setDescription] = useState(list?.description ?? '');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (open) {
            setName(list?.name ?? '');
            setDescription(list?.description ?? '');
            setIsSaving(false);
        }
    }, [open, list]);

    const trimmedName = name.trim();
    const canSubmit = trimmedName.length > 0 && !isSaving;

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!canSubmit) {
            return;
        }

        setIsSaving(true);
        try {
            await onSubmit({
                name: trimmedName,
                description: description.trim() || null,
            });
            onClose();
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
            <form onSubmit={handleSubmit}>
                <DialogTitle>{isEditMode ? t`Edit reading list` : t`New reading list`}</DialogTitle>
                <DialogContent>
                    <Stack sx={{ gap: 2, pt: 1 }}>
                        <TextField
                            label={t`Name`}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            fullWidth
                            autoFocus
                            placeholder={t`e.g. Crisis on Infinite Earths`}
                        />
                        <TextField
                            label={t`Description`}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            multiline
                            minRows={2}
                            maxRows={4}
                            fullWidth
                            placeholder={t`Optional reading order notes`}
                        />
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button onClick={onClose} disabled={isSaving}>
                        {t`Cancel`}
                    </Button>
                    <Button type="submit" variant="contained" disabled={!canSubmit}>
                        {isEditMode ? t`Save` : t`Create`}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
};
