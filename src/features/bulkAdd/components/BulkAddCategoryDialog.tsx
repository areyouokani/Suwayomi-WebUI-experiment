/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect, useState } from 'react';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import Typography from '@mui/material/Typography';
import { useLingui } from '@lingui/react/macro';

export interface BulkAddCategoryOption {
    id: number;
    name: string;
}

export const BulkAddCategoryDialog = ({
    open,
    categories,
    selectedCategoryIds,
    onClose,
    onApply,
}: {
    open: boolean;
    categories: BulkAddCategoryOption[];
    selectedCategoryIds: number[];
    onClose: () => void;
    onApply: (categoryIds: number[]) => void;
}) => {
    const { t } = useLingui();
    const [draftIds, setDraftIds] = useState<number[]>(selectedCategoryIds);

    useEffect(() => {
        if (open) {
            setDraftIds(selectedCategoryIds);
        }
    }, [open, selectedCategoryIds]);

    const toggleCategory = (id: number) => {
        setDraftIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    };

    return (
        <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
            <DialogTitle>{t`Target categories`}</DialogTitle>
            <DialogContent dividers>
                {categories.length === 0 ? (
                    <Typography variant="body2" color="textSecondary">
                        {t`You don't have any custom categories yet. Added series will be placed in the Default category.`}
                    </Typography>
                ) : (
                    <FormGroup>
                        {categories.map((category) => (
                            <FormControlLabel
                                key={category.id}
                                control={
                                    <Checkbox
                                        checked={draftIds.includes(category.id)}
                                        onChange={() => toggleCategory(category.id)}
                                    />
                                }
                                label={category.name}
                            />
                        ))}
                    </FormGroup>
                )}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>{t`Cancel`}</Button>
                <Button
                    variant="contained"
                    onClick={() => {
                        onApply(draftIds);
                        onClose();
                    }}
                >
                    {t`Apply`}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
