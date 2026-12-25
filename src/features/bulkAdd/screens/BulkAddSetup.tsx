/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ChangeEvent } from 'react';
import { useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Fab from '@mui/material/Fab';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import PushPinIcon from '@mui/icons-material/PushPin';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import DeleteIcon from '@mui/icons-material/Delete';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { useMetadataServerSettings } from '@/features/settings/services/ServerSettingsMetadata.ts';
import { Sources } from '@/features/source/services/Sources.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { ListCardAvatar } from '@/base/components/lists/cards/ListCardAvatar.tsx';
import { CheckboxInput } from '@/base/components/inputs/CheckboxInput.tsx';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { languageCodeToName } from '@/base/utils/Languages.ts';
import { DEFAULT_FULL_FAB_HEIGHT } from '@/base/components/buttons/StyledFab.tsx';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';
import { parseBulkTitles } from '@/features/bulkAdd/utils/parseBulkTitles.ts';
import type { SourceIdInfo } from '@/features/source/Source.types.ts';

export const BulkAddSetup = () => {
    const { t } = useLingui();
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const rawInput = BulkAddManager.useRawInput();
    const selectedSourceIds = BulkAddManager.useSourceIds();
    const searchOptions = BulkAddManager.useSearchOptions();

    const [sourceFilter, setSourceFilter] = useState('');
    const [showAllLanguages, setShowAllLanguages] = useState(false);

    const {
        settings: { browseLanguages, showNsfw },
        loading: areSettingsLoading,
        request: { error: settingsError, refetch: refetchSettings },
    } = useMetadataServerSettings();

    const {
        data,
        loading: areSourcesLoading,
        error: sourceError,
        refetch: refetchSources,
    } = requestManager.useGetSourceList();

    const allSources = data?.sources.nodes ?? STABLE_EMPTY_ARRAY;

    const availableSources = useMemo(() => {
        const filtered = Sources.filter(allSources, {
            languages: showAllLanguages ? undefined : browseLanguages,
            isNsfw: showNsfw ? undefined : false,
            keepLocalSource: true,
        });
        return Object.values(Sources.groupByLanguage(filtered, { withPinnedGroup: true })).flat();
    }, [allSources, browseLanguages, showNsfw, showAllLanguages]);

    const sourceById = useMemo(() => new Map(allSources.map((source) => [source.id, source])), [allSources]);

    const validSelectedSourceIds = useMemo(
        () => selectedSourceIds.filter((id) => sourceById.has(id)),
        [selectedSourceIds, sourceById],
    );

    const pinnedSourceIds = useMemo(
        () => Sources.getIds(Sources.filter(availableSources, { pinned: true })),
        [availableSources],
    );

    const visibleSources = useMemo(() => {
        const trimmedFilter = sourceFilter.trim().toLowerCase();
        if (!trimmedFilter) {
            return availableSources;
        }
        return availableSources.filter(
            (source) =>
                source.name.toLowerCase().includes(trimmedFilter) ||
                source.displayName.toLowerCase().includes(trimmedFilter) ||
                languageCodeToName(source.lang).toLowerCase().includes(trimmedFilter),
        );
    }, [availableSources, sourceFilter]);

    const parsed = useMemo(
        () => parseBulkTitles(rawInput, { stripIssueNumbers: searchOptions.stripIssueNumbers }),
        [rawInput, searchOptions.stripIssueNumbers],
    );

    const handleToggleSource = (sourceId: SourceIdInfo['id']) => {
        if (validSelectedSourceIds.includes(sourceId)) {
            BulkAddManager.setSourceIds(validSelectedSourceIds.filter((id) => id !== sourceId));
        } else {
            BulkAddManager.setSourceIds([...validSelectedSourceIds, sourceId]);
        }
    };

    const handleMoveSource = (index: number, delta: -1 | 1) => {
        const targetIndex = index + delta;
        if (targetIndex < 0 || targetIndex >= validSelectedSourceIds.length) {
            return;
        }
        const next = [...validSelectedSourceIds];
        const [moved] = next.splice(index, 1);
        next.splice(targetIndex, 0, moved);
        BulkAddManager.setSourceIds(next);
    };

    const handleFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) {
            return;
        }
        file.text()
            .then((text) => {
                const next = rawInput.trim().length > 0 ? `${rawInput.trimEnd()}\n${text}` : text;
                BulkAddManager.setRawInput(next);
            })
            .catch(defaultPromiseErrorHandler('BulkAddSetup::fileUpload'));
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleStartSearch = () => {
        BulkAddManager.startSearch(rawInput, validSelectedSourceIds, searchOptions).catch(
            defaultPromiseErrorHandler('BulkAddSetup::startSearch'),
        );
    };

    if (areSourcesLoading || areSettingsLoading) {
        return <LoadingPlaceholder />;
    }

    const loadError = settingsError ?? sourceError;
    if (loadError) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load sources`}
                messageExtra={getErrorMessage(loadError)}
                retry={() => {
                    if (settingsError) {
                        refetchSettings().catch(defaultPromiseErrorHandler('BulkAddSetup::refetchSettings'));
                    }
                    if (sourceError) {
                        refetchSources().catch(defaultPromiseErrorHandler('BulkAddSetup::refetchSources'));
                    }
                }}
            />
        );
    }

    const canStartSearch = parsed.titles.length > 0 && validSelectedSourceIds.length > 0;

    return (
        <Box sx={{ p: 2, pb: DEFAULT_FULL_FAB_HEIGHT, maxWidth: 1400, mx: 'auto' }}>
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: '1.15fr 0.85fr' },
                    gap: 2,
                    alignItems: 'start',
                }}
            >
                {/* Left column: Paste list */}
                <Paper sx={{ p: 2 }}>
                    <Stack sx={{ gap: 2 }}>
                        <Stack
                            direction="row"
                            sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}
                        >
                            <Box>
                                <Typography variant="h6" component="h2">
                                    {t`Paste series list`}
                                </Typography>
                                <Typography variant="body2" color="textSecondary">
                                    {t`One title per line. Bullets, numbering, Markdown links, and blank lines are cleaned automatically.`}
                                </Typography>
                            </Box>
                            <Stack direction="row" sx={{ gap: 1 }}>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".txt,.md,.csv,.tsv,text/plain"
                                    hidden
                                    onChange={handleFileUpload}
                                />
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<UploadFileIcon />}
                                    onClick={() => fileInputRef.current?.click()}
                                >
                                    {t`Import file`}
                                </Button>
                                {rawInput.length > 0 && (
                                    <Button
                                        size="small"
                                        color="inherit"
                                        startIcon={<DeleteIcon />}
                                        onClick={() => BulkAddManager.setRawInput('')}
                                    >
                                        {t`Clear`}
                                    </Button>
                                )}
                            </Stack>
                        </Stack>

                        <TextField
                            multiline
                            fullWidth
                            minRows={12}
                            maxRows={22}
                            label={t`Series titles`}
                            placeholder={'Batman (2016)\nSaga\nInvincible\nWatchmen\nUltimate Spider-Man'}
                            value={rawInput}
                            onChange={(e) => BulkAddManager.setRawInput(e.target.value)}
                            slotProps={{ htmlInput: { 'data-testid': 'bulk-add-titles-input' } }}
                        />

                        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                            <Chip
                                size="small"
                                color={parsed.titles.length > 0 ? 'primary' : 'default'}
                                label={plural(parsed.titles.length, {
                                    one: '# unique title ready',
                                    other: '# unique titles ready',
                                })}
                            />
                            {parsed.duplicateCount > 0 && (
                                <Chip
                                    size="small"
                                    variant="outlined"
                                    label={plural(parsed.duplicateCount, {
                                        one: '# duplicate removed',
                                        other: '# duplicates removed',
                                    })}
                                />
                            )}
                            {parsed.skippedLines > 0 && (
                                <Chip
                                    size="small"
                                    variant="outlined"
                                    label={plural(parsed.skippedLines, {
                                        one: '# heading/comment skipped',
                                        other: '# headings/comments skipped',
                                    })}
                                />
                            )}
                        </Stack>

                        <Divider />

                        <CheckboxInput
                            primaryText={t`Strip issue or chapter numbers`}
                            secondaryText={t`Removes trailing markers like #1, #1-12, Issue 5, or Ch. 10 and deduplicates series names.`}
                            sx={{ alignItems: 'start', m: 0 }}
                            checked={searchOptions.stripIssueNumbers}
                            onChange={(_, checked) => BulkAddManager.setSearchOptions({ stripIssueNumbers: checked })}
                        />
                    </Stack>
                </Paper>

                {/* Right column: Source selection + search options */}
                <Stack sx={{ gap: 2 }}>
                    <Paper sx={{ p: 2 }}>
                        <Stack sx={{ gap: 1.5 }}>
                            <Stack
                                direction="row"
                                sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}
                            >
                                <Box>
                                    <Typography variant="h6" component="h2">
                                        {t`Select source(s)`}
                                    </Typography>
                                    <Typography variant="body2" color="textSecondary">
                                        {t`Pick one source, or multiple sources in priority order.`}
                                    </Typography>
                                </Box>
                                <Stack direction="row" sx={{ gap: 1 }}>
                                    {pinnedSourceIds.length > 0 && (
                                        <Button
                                            size="small"
                                            variant="outlined"
                                            startIcon={<PushPinIcon />}
                                            onClick={() => BulkAddManager.setSourceIds(pinnedSourceIds)}
                                        >
                                            {t`Pinned`}
                                        </Button>
                                    )}
                                    {validSelectedSourceIds.length > 0 && (
                                        <Button
                                            size="small"
                                            color="inherit"
                                            onClick={() => BulkAddManager.setSourceIds([])}
                                        >
                                            {t`Clear`}
                                        </Button>
                                    )}
                                </Stack>
                            </Stack>

                            {validSelectedSourceIds.length > 0 && (
                                <Box
                                    sx={{
                                        p: 1,
                                        borderRadius: 1,
                                        backgroundColor: 'action.hover',
                                    }}
                                >
                                    <Typography
                                        variant="caption"
                                        color="textSecondary"
                                        sx={{ display: 'block', mb: 0.5 }}
                                    >
                                        {validSelectedSourceIds.length > 1
                                            ? t`Selected sources (search priority order)`
                                            : t`Selected source`}
                                    </Typography>
                                    <Stack sx={{ gap: 0.5 }}>
                                        {validSelectedSourceIds.map((sourceId, index) => {
                                            const source = sourceById.get(sourceId);
                                            if (!source) {
                                                return null;
                                            }
                                            return (
                                                <Stack
                                                    key={sourceId}
                                                    direction="row"
                                                    sx={{
                                                        alignItems: 'center',
                                                        justifyContent: 'space-between',
                                                        gap: 1,
                                                        px: 1,
                                                        py: 0.5,
                                                        borderRadius: 1,
                                                        backgroundColor: 'background.paper',
                                                    }}
                                                >
                                                    <Stack
                                                        direction="row"
                                                        sx={{ alignItems: 'center', gap: 1, minWidth: 0 }}
                                                    >
                                                        <Chip size="small" label={`#${index + 1}`} color="primary" />
                                                        <Typography variant="body2" noWrap>
                                                            {source.displayName}
                                                        </Typography>
                                                    </Stack>
                                                    <Stack direction="row" sx={{ alignItems: 'center' }}>
                                                        {validSelectedSourceIds.length > 1 && (
                                                            <>
                                                                <CustomTooltip title={t`Move up`}>
                                                                    <span>
                                                                        <IconButton
                                                                            size="small"
                                                                            disabled={index === 0}
                                                                            onClick={() => handleMoveSource(index, -1)}
                                                                        >
                                                                            <ArrowUpwardIcon fontSize="small" />
                                                                        </IconButton>
                                                                    </span>
                                                                </CustomTooltip>
                                                                <CustomTooltip title={t`Move down`}>
                                                                    <span>
                                                                        <IconButton
                                                                            size="small"
                                                                            disabled={
                                                                                index ===
                                                                                validSelectedSourceIds.length - 1
                                                                            }
                                                                            onClick={() => handleMoveSource(index, 1)}
                                                                        >
                                                                            <ArrowDownwardIcon fontSize="small" />
                                                                        </IconButton>
                                                                    </span>
                                                                </CustomTooltip>
                                                            </>
                                                        )}
                                                        <CustomTooltip title={t`Remove`}>
                                                            <IconButton
                                                                size="small"
                                                                onClick={() => handleToggleSource(sourceId)}
                                                            >
                                                                <ClearIcon fontSize="small" />
                                                            </IconButton>
                                                        </CustomTooltip>
                                                    </Stack>
                                                </Stack>
                                            );
                                        })}
                                    </Stack>
                                </Box>
                            )}

                            <TextField
                                size="small"
                                fullWidth
                                placeholder={t`Filter sources…`}
                                value={sourceFilter}
                                onChange={(e) => setSourceFilter(e.target.value)}
                                slotProps={{
                                    input: {
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <SearchIcon fontSize="small" />
                                            </InputAdornment>
                                        ),
                                        endAdornment: sourceFilter ? (
                                            <InputAdornment position="end">
                                                <IconButton size="small" onClick={() => setSourceFilter('')}>
                                                    <ClearIcon fontSize="small" />
                                                </IconButton>
                                            </InputAdornment>
                                        ) : undefined,
                                    },
                                }}
                            />

                            <List
                                dense
                                sx={{
                                    maxHeight: 280,
                                    overflowY: 'auto',
                                    border: 1,
                                    borderColor: 'divider',
                                    borderRadius: 1,
                                    p: 0,
                                }}
                            >
                                {visibleSources.length === 0 ? (
                                    <ListItem>
                                        <ListItemText
                                            primary={t`No sources match this filter`}
                                            secondary={
                                                !showAllLanguages
                                                    ? t`Try enabling "Show all languages" below.`
                                                    : undefined
                                            }
                                        />
                                    </ListItem>
                                ) : (
                                    visibleSources.map((source) => {
                                        const isSelected = validSelectedSourceIds.includes(source.id);
                                        return (
                                            <ListItem key={source.id} disablePadding divider>
                                                <ListItemButton onClick={() => handleToggleSource(source.id)}>
                                                    <ListItemIcon sx={{ minWidth: 36 }}>
                                                        <Checkbox edge="start" checked={isSelected} tabIndex={-1} />
                                                    </ListItemIcon>
                                                    <ListCardAvatar
                                                        iconUrl={requestManager.getValidImgUrlFor(source.iconUrl)}
                                                        alt={source.name}
                                                        slots={{
                                                            avatarProps: { sx: { width: 32, height: 32, mr: 1.5 } },
                                                            spinnerImageProps: { ignoreQueue: true },
                                                        }}
                                                    />
                                                    <ListItemText
                                                        primary={source.name}
                                                        secondary={languageCodeToName(source.lang)}
                                                    />
                                                </ListItemButton>
                                            </ListItem>
                                        );
                                    })
                                )}
                            </List>

                            <CheckboxInput
                                primaryText={t`Show all languages`}
                                sx={{ alignItems: 'center', m: 0 }}
                                checked={showAllLanguages}
                                onChange={(_, checked) => setShowAllLanguages(checked)}
                            />
                        </Stack>
                    </Paper>

                    <Paper sx={{ p: 2 }}>
                        <Stack sx={{ gap: 1 }}>
                            <Typography variant="h6" component="h2">
                                {t`Search options`}
                            </Typography>
                            <CheckboxInput
                                primaryText={t`Auto-match single year/edition variant`}
                                secondaryText={t`Automatically matches e.g. "Invincible" to "Invincible (2003)" when it is the only edition. Multiple editions remain flagged as ambiguous.`}
                                sx={{ alignItems: 'start', m: 0 }}
                                checked={searchOptions.autoMatchYearEdition}
                                onChange={(_, checked) =>
                                    BulkAddManager.setSearchOptions({ autoMatchYearEdition: checked })
                                }
                            />
                            <CheckboxInput
                                primaryText={t`Fetch full details and chapter counts`}
                                secondaryText={t`Slower for large lists; loads author, artist, and latest chapter for candidate matches.`}
                                sx={{ alignItems: 'start', m: 0 }}
                                checked={searchOptions.fetchDetails}
                                onChange={(_, checked) => BulkAddManager.setSearchOptions({ fetchDetails: checked })}
                            />
                            <Divider sx={{ my: 0.5 }} />
                            <Stack direction="row" sx={{ alignItems: 'center', gap: 1 }}>
                                <WarningAmberIcon color="warning" fontSize="small" />
                                <Typography variant="caption" color="warning.main">
                                    {t`Advanced search runs extra keyword queries when a title has no results and may trigger source rate limits.`}
                                </Typography>
                            </Stack>
                            <CheckboxInput
                                primaryText={t`Advanced search mode`}
                                secondaryText={t`Breaks unmatched titles into keywords for a wider fallback search.`}
                                sx={{ alignItems: 'start', m: 0 }}
                                checked={searchOptions.performAdvancedSearch}
                                onChange={(_, checked) =>
                                    BulkAddManager.setSearchOptions({ performAdvancedSearch: checked })
                                }
                            />
                        </Stack>
                    </Paper>
                </Stack>
            </Box>

            <Fab
                variant="extended"
                color="primary"
                disabled={!canStartSearch}
                sx={{
                    position: 'fixed',
                    bottom: (theme) => theme.spacing(2),
                    right: (theme) => theme.spacing(2),
                }}
                onClick={handleStartSearch}
            >
                <SearchIcon sx={{ mr: 1 }} />
                {parsed.titles.length > 0
                    ? plural(parsed.titles.length, {
                          one: 'Start Search (# title)',
                          other: 'Start Search (# titles)',
                      })
                    : t`Start Search`}
            </Fab>
        </Box>
    );
};
