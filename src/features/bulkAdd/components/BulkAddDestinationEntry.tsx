/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { Link as RouterLink } from 'react-router-dom';
import Button from '@mui/material/Button';
import CardActions from '@mui/material/CardActions';
import Chip from '@mui/material/Chip';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import SearchIcon from '@mui/icons-material/Search';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ReplayIcon from '@mui/icons-material/Replay';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import type { BulkAddMatch } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntryStatus } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BULK_ADD_STATUS_TRANSLATION } from '@/features/bulkAdd/BulkAdd.constants.ts';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';
import { MigrationEntryCard } from '@/features/migration/components/migration-entry/MigrationEntryCard.tsx';
import { MigrationEntryCardContent } from '@/features/migration/components/migration-entry/MigrationEntryCardContent.tsx';
import { MigrationEntryMetadataText } from '@/features/migration/components/migration-entry/MigrationEntryMetadataText.tsx';
import { MigrationEntryThumbnail } from '@/features/migration/components/migration-entry/MigrationEntryThumbnail.tsx';
import { TypographyMaxLines } from '@/base/components/texts/TypographyMaxLines.tsx';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { applyStyles } from '@/base/utils/ApplyStyles.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { extractGraphqlExceptionInfo, getErrorMessage } from '@/lib/HelperFunctions.ts';
import { Notifications } from '@/base/notification/Notifications.ts';

const EntryStatusContent = ({
    entryId,
    query,
    status,
    otherResultsCount,
    isExpanded,
    setIsExpanded,
}: {
    entryId: string;
    query: string;
    status: BulkAddEntryStatus;
    otherResultsCount: number;
    isExpanded: boolean;
    setIsExpanded: (expanded: boolean) => void;
}) => {
    const { t } = useLingui();

    if (status === BulkAddEntryStatus.AMBIGUOUS) {
        return (
            <Stack sx={{ alignItems: 'center', justifyContent: 'center', gap: 1.5, width: '100%' }}>
                <Typography color="warning" sx={{ textAlign: 'center' }}>
                    {plural(otherResultsCount, {
                        one: '# match needs confirmation',
                        other: '# possible matches found',
                    })}
                </Typography>
                <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', justifyContent: 'center' }}>
                    {otherResultsCount > 0 && (
                        <Button
                            variant="contained"
                            color="warning"
                            startIcon={isExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                            onClick={() => setIsExpanded(!isExpanded)}
                        >
                            {isExpanded ? t`Hide matches` : t`Choose match`}
                        </Button>
                    )}
                    <Button
                        startIcon={<SearchIcon />}
                        variant="outlined"
                        onClick={() => BulkAddManager.openManualSearch(entryId, query)}
                    >
                        {t`Manual search`}
                    </Button>
                </Stack>
            </Stack>
        );
    }

    return (
        <Stack sx={{ alignItems: 'center', justifyContent: 'center', gap: 1.5 }}>
            <Typography
                color={
                    [BulkAddEntryStatus.SEARCH_NO_MATCH, BulkAddEntryStatus.SEARCH_ABORTED].includes(status)
                        ? 'warning'
                        : undefined
                }
            >
                {t(BULK_ADD_STATUS_TRANSLATION[status])}
            </Typography>
            <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', justifyContent: 'center' }}>
                {status === BulkAddEntryStatus.SEARCH_ABORTED && (
                    <Button
                        startIcon={<ReplayIcon />}
                        variant="outlined"
                        onClick={() =>
                            BulkAddManager.retryEntry(entryId).catch((e) =>
                                Notifications.error(t`Could not retry "${query}"`, getErrorMessage(e)),
                            )
                        }
                    >
                        {t`Retry`}
                    </Button>
                )}
                {[BulkAddEntryStatus.SEARCH_NO_MATCH, BulkAddEntryStatus.SEARCH_ABORTED].includes(status) && (
                    <Button
                        startIcon={<SearchIcon />}
                        variant="contained"
                        onClick={() => BulkAddManager.openManualSearch(entryId, query)}
                    >
                        {t`Manual search`}
                    </Button>
                )}
            </Stack>
        </Stack>
    );
};

const EntryErrorContent = ({
    entryId,
    query,
    error,
    status,
}: {
    entryId: string;
    query: string;
    error: string;
    status: BulkAddEntryStatus;
}) => {
    const { t } = useLingui();
    const MAX_ERROR_LENGTH = 100;

    const { isGraphqlException, graphqlError, graphqlStackTrace } = extractGraphqlExceptionInfo(error);
    const tmpError = isGraphqlException ? graphqlError : error;
    const isErrorTooLong = (tmpError?.length ?? 0) > MAX_ERROR_LENGTH;
    const finalError = isErrorTooLong ? tmpError?.slice(0, MAX_ERROR_LENGTH).concat('…') : tmpError;

    const isAddError = status === BulkAddEntryStatus.ADD_FAILED;

    return (
        <Stack sx={{ width: '100%', alignItems: 'center', justifyContent: 'center', gap: 1.5 }}>
            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                <Typography color="error" title={finalError}>
                    {finalError}
                </Typography>
                {(isErrorTooLong || (isGraphqlException && graphqlStackTrace)) && (
                    <Button
                        size="small"
                        onClick={() => {
                            Confirmation.show({
                                title: isAddError ? t`Failed to add` : t`Search failed`,
                                message: (
                                    <Stack sx={{ gap: 2 }}>
                                        <Typography>
                                            {isAddError
                                                ? t`Adding "${query}" failed with error:`
                                                : t`Search for "${query}" failed with error:`}
                                        </Typography>
                                        <Typography>{error}</Typography>
                                    </Stack>
                                ),
                                actions: {
                                    cancel: { show: false },
                                    confirm: { title: t`Close` },
                                },
                            }).catch(defaultPromiseErrorHandler(`BulkAddEntryError: ${entryId}`));
                        }}
                    >
                        {t`Show more`}
                    </Button>
                )}
            </Stack>
            <Stack direction="row" sx={{ gap: 1 }}>
                <Button
                    variant="contained"
                    color="error"
                    startIcon={<ReplayIcon />}
                    onClick={() =>
                        BulkAddManager.retryEntry(entryId).catch((e) =>
                            Notifications.error(t`Could not retry "${query}"`, getErrorMessage(e)),
                        )
                    }
                >
                    {t`Retry`}
                </Button>
                {!isAddError && (
                    <Button
                        variant="outlined"
                        startIcon={<SearchIcon />}
                        onClick={() => BulkAddManager.openManualSearch(entryId, query)}
                    >
                        {t`Manual search`}
                    </Button>
                )}
            </Stack>
        </Stack>
    );
};

const SelectedMatchContent = ({ match, status }: { match: BulkAddMatch; status: BulkAddEntryStatus }) => {
    const { t } = useLingui();
    const sourceLabel = match.sourceTitle ?? match.sourceId;

    return (
        <>
            <MigrationEntryThumbnail entry={{ ...match, missingChapters: undefined }} height={112} />
            <Stack sx={{ minWidth: 0, flex: 1 }}>
                <Stack direction="row" sx={{ gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Typography variant="overline" color="textSecondary">
                        {t`Match — ${sourceLabel}`}
                    </Typography>
                    {status === BulkAddEntryStatus.ADDED && (
                        <Chip size="small" label={t`Added`} color="success" sx={{ height: 20 }} />
                    )}
                    {status === BulkAddEntryStatus.ALREADY_IN_LIBRARY && (
                        <Chip
                            size="small"
                            label={t`In library`}
                            color="primary"
                            variant="outlined"
                            sx={{ height: 20 }}
                        />
                    )}
                </Stack>
                <Link
                    component={RouterLink}
                    to={AppRoutes.manga.path(match.id)}
                    sx={{ textDecoration: 'none', color: 'inherit' }}
                >
                    <TypographyMaxLines variant="h6" component="h3" title={match.title}>
                        {match.title}
                    </TypographyMaxLines>
                </Link>
                {(match.author || match.artist || (match.latestChapterNumber ?? 0) > 0) && (
                    <MigrationEntryMetadataText
                        artist={match.artist}
                        author={match.author}
                        latestChapterNumber={match.latestChapterNumber}
                        missingChapters={undefined}
                    />
                )}
            </Stack>
        </>
    );
};

const MultiSelectedMatchesContent = ({
    entryId,
    matches,
    status,
}: {
    entryId: string;
    matches: BulkAddMatch[];
    status: BulkAddEntryStatus;
}) => {
    const { t } = useLingui();
    const [primary] = matches;
    const isAdded = status === BulkAddEntryStatus.ADDED || status === BulkAddEntryStatus.ADDING;

    return (
        <>
            <MigrationEntryThumbnail entry={{ ...primary, missingChapters: undefined }} height={112} />
            <Stack sx={{ minWidth: 0, flex: 1, gap: 0.75 }}>
                <Stack direction="row" sx={{ gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Typography variant="overline" color="textSecondary">
                        {t`${matches.length} matches selected`}
                    </Typography>
                    {status === BulkAddEntryStatus.ADDED && (
                        <Chip size="small" label={t`Added`} color="success" sx={{ height: 20 }} />
                    )}
                    {status === BulkAddEntryStatus.ALREADY_IN_LIBRARY && (
                        <Chip
                            size="small"
                            label={t`In library`}
                            color="primary"
                            variant="outlined"
                            sx={{ height: 20 }}
                        />
                    )}
                </Stack>
                <Stack direction="row" sx={{ gap: 0.75, flexWrap: 'wrap' }}>
                    {matches.map((match) => (
                        <Chip
                            key={match.id}
                            size="small"
                            variant={match.inLibrary ? 'outlined' : 'filled'}
                            label={match.title}
                            onDelete={
                                isAdded
                                    ? undefined
                                    : () => BulkAddManager.toggleMatchSelection(entryId, match.id, match.sourceId)
                            }
                            component={RouterLink}
                            to={AppRoutes.manga.path(match.id)}
                            clickable
                        />
                    ))}
                </Stack>
            </Stack>
        </>
    );
};

export const BulkAddDestinationEntry = ({
    entryId,
    query,
    selectedMatches,
    error,
    status,
    otherResultsCount,
    isExpanded,
    setIsExpanded,
}: {
    entryId: string;
    query: string;
    selectedMatches: BulkAddMatch[];
    error?: string;
    status: BulkAddEntryStatus;
    otherResultsCount: number;
    isExpanded: boolean;
    setIsExpanded: (expanded: boolean) => void;
}) => {
    const theme = useTheme();
    const isTabletWidth = MediaQuery.useIsTabletWidth();
    const isAdded = status === BulkAddEntryStatus.ADDED || status === BulkAddEntryStatus.ADDING;
    const hasSelection = selectedMatches.length > 0;

    return (
        <MigrationEntryCard
            sx={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                ...applyStyles(!isTabletWidth, {
                    width: '400px',
                    height: '100%',
                    [theme.breakpoints.up('lg')]: {
                        width: '500px',
                    },
                    [theme.breakpoints.up(1800)]: {
                        width: '720px',
                    },
                }),
            }}
        >
            <MigrationEntryCardContent>
                {(() => {
                    if (error) {
                        return <EntryErrorContent entryId={entryId} query={query} error={error} status={status} />;
                    }
                    if (!hasSelection) {
                        return (
                            <EntryStatusContent
                                entryId={entryId}
                                query={query}
                                status={status}
                                otherResultsCount={otherResultsCount}
                                isExpanded={isExpanded}
                                setIsExpanded={setIsExpanded}
                            />
                        );
                    }
                    if (selectedMatches.length > 1) {
                        return (
                            <MultiSelectedMatchesContent entryId={entryId} matches={selectedMatches} status={status} />
                        );
                    }
                    return <SelectedMatchContent match={selectedMatches[0]} status={status} />;
                })()}
            </MigrationEntryCardContent>
            {!isTabletWidth && !isAdded && hasSelection && !!otherResultsCount && (
                <CardActions
                    sx={{
                        p: 0,
                        backgroundColor: 'primary.dark',
                        '&:hover': {
                            backgroundColor: theme.alpha(theme.palette.primary.dark, 0.8),
                        },
                    }}
                >
                    <Button
                        sx={{
                            width: '100%',
                            borderRadius: 0,
                            color: 'primary.contrastText',
                        }}
                        variant="text"
                        startIcon={isExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                        onClick={() => setIsExpanded(!isExpanded)}
                    >
                        {plural(otherResultsCount, {
                            one: '# more match',
                            other: '# more matches',
                        })}
                    </Button>
                </CardActions>
            )}
        </MigrationEntryCard>
    );
};
