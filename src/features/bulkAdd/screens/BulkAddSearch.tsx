/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import LabelOutlinedIcon from '@mui/icons-material/LabelOutlined';
import ReplayIcon from '@mui/icons-material/Replay';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { useAppTitleAndAction } from '@/features/navigation-bar/hooks/useAppTitleAndAction.ts';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';
import { BulkAddEntryStatus } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntries } from '@/features/bulkAdd/utils/bulkAddEntries.ts';
import { BulkAddEntryGroup } from '@/features/bulkAdd/components/BulkAddEntryGroup.tsx';
import { BulkAddCategoryDialog } from '@/features/bulkAdd/components/BulkAddCategoryDialog.tsx';
import { MigrationContinueButton } from '@/features/migration/components/MigrationContinueButton.tsx';
import { OffsetComponentWithContainer } from '@/base/components/OffsetComponent.tsx';
import { DEFAULT_FULL_FAB_HEIGHT } from '@/base/components/buttons/StyledFab.tsx';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { GET_CATEGORIES_BASE } from '@/lib/graphql/category/CategoryQuery.ts';
import type { GetCategoriesBaseQuery, GetCategoriesBaseQueryVariables } from '@/lib/graphql/generated/graphql.ts';
import { Categories } from '@/features/category/services/Categories.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';

export const BulkAddSearch = () => {
    const { t } = useLingui();
    const navigate = useNavigate();

    const entriesRecord = BulkAddManager.useEntries();
    const progress = BulkAddManager.useProgress();
    const isAdding = BulkAddManager.useIsAdding();
    const storedCategoryIds = BulkAddManager.useSelectedCategoryIds();

    const [isCategoryDialogOpen, setIsCategoryDialogOpen] = useState(false);

    const { data: categoriesData } = requestManager.useGetCategories<
        GetCategoriesBaseQuery,
        GetCategoriesBaseQueryVariables
    >(GET_CATEGORIES_BASE);

    const userCategories = useMemo(
        () => Categories.getUserCreated(categoriesData?.categories.nodes ?? STABLE_EMPTY_ARRAY),
        [categoriesData?.categories.nodes],
    );

    const defaultCategoryIds = useMemo(
        () => Categories.getIds(Categories.getDefaults(userCategories)),
        [userCategories],
    );

    const effectiveCategoryIds = useMemo(() => {
        const validIds = new Set(userCategories.map((cat) => cat.id));
        const raw = storedCategoryIds ?? defaultCategoryIds;
        return raw.filter((id) => validIds.has(id));
    }, [storedCategoryIds, defaultCategoryIds, userCategories]);

    const categoryLabel = useMemo(() => {
        if (!effectiveCategoryIds.length) {
            return t`Default`;
        }
        const names = userCategories.filter((cat) => effectiveCategoryIds.includes(cat.id)).map((cat) => cat.name);
        if (names.length <= 2) {
            return names.join(', ');
        }
        return t`${names[0]} +${names.length - 1}`;
    }, [effectiveCategoryIds, userCategories, t]);

    const entryList = useMemo(() => Object.values(entriesRecord), [entriesRecord]);

    const isSearchComplete = useMemo(() => BulkAddEntries.isSearchComplete(entryList), [entryList]);
    const addableEntries = useMemo(() => BulkAddEntries.getAddable(entryList), [entryList]);
    const addableSeriesCount = useMemo(() => BulkAddEntries.getAddableMatchCount(entryList), [entryList]);

    const searchingEntries = useMemo(
        () =>
            BulkAddEntries.getActiveEntriesOrdered(
                entryList,
                BulkAddEntryStatus.SEARCHING,
                BulkAddEntryStatus.SEARCH_PENDING,
                BulkAddEntryStatus.SEARCHING,
            ),
        [entryList],
    );
    const addingEntries = useMemo(
        () => BulkAddEntries.getHaveStatusInOrder(entryList, BulkAddEntryStatus.ADDING),
        [entryList],
    );
    const addFailedEntries = useMemo(
        () => BulkAddEntries.getHaveStatusInOrder(entryList, BulkAddEntryStatus.ADD_FAILED),
        [entryList],
    );
    const searchFailedEntries = useMemo(
        () => BulkAddEntries.getHaveStatusInOrder(entryList, BulkAddEntryStatus.SEARCH_FAILED),
        [entryList],
    );
    const abortedEntries = useMemo(
        () => BulkAddEntries.getHaveStatusInOrder(entryList, BulkAddEntryStatus.SEARCH_ABORTED),
        [entryList],
    );
    const ambiguousEntries = useMemo(
        () => BulkAddEntries.getHaveStatusInOrder(entryList, BulkAddEntryStatus.AMBIGUOUS),
        [entryList],
    );
    const noMatchEntries = useMemo(
        () => BulkAddEntries.getHaveStatusInOrder(entryList, BulkAddEntryStatus.SEARCH_NO_MATCH),
        [entryList],
    );
    const matchedEntries = useMemo(
        () => BulkAddEntries.getHaveStatusInOrder(entryList, BulkAddEntryStatus.MATCHED),
        [entryList],
    );
    const alreadyInLibraryEntries = useMemo(
        () => BulkAddEntries.getHaveStatusInOrder(entryList, BulkAddEntryStatus.ALREADY_IN_LIBRARY),
        [entryList],
    );
    const addedEntries = useMemo(
        () => BulkAddEntries.getHaveStatusInOrder(entryList, BulkAddEntryStatus.ADDED),
        [entryList],
    );

    const hasRetryableSearchEntries = searchFailedEntries.length > 0 || abortedEntries.length > 0;

    const handleReset = async () => {
        if (!isSearchComplete || addableEntries.length > 0 || ambiguousEntries.length > 0) {
            try {
                await Confirmation.show({
                    title: t`Start new bulk add?`,
                    message: t`This will clear the current search results and return to the paste screen.`,
                    actions: {
                        confirm: { title: t`Reset` },
                    },
                });
            } catch {
                return;
            }
        }
        BulkAddManager.reset(false);
    };

    useAppTitleAndAction(
        !isSearchComplete ? t`Bulk Add (${progress.completed}/${progress.total})` : t`Bulk Add results`,
        <>
            {userCategories.length > 0 && (
                <CustomTooltip title={t`Target categories`}>
                    <IconButton color="inherit" onClick={() => setIsCategoryDialogOpen(true)}>
                        <LabelOutlinedIcon />
                    </IconButton>
                </CustomTooltip>
            )}
            {isSearchComplete && hasRetryableSearchEntries && (
                <CustomTooltip title={t`Retry failed or stopped searches`}>
                    <IconButton
                        color="inherit"
                        onClick={() =>
                            BulkAddManager.retryIncompleteEntries().catch(
                                defaultPromiseErrorHandler('BulkAddSearch::retryIncomplete'),
                            )
                        }
                    >
                        <ReplayIcon />
                    </IconButton>
                </CustomTooltip>
            )}
            <CustomTooltip title={t`New bulk add`}>
                <IconButton
                    color="inherit"
                    disabled={isAdding}
                    onClick={() => {
                        handleReset().catch(defaultPromiseErrorHandler('BulkAddSearch::reset'));
                    }}
                >
                    <RestartAltIcon />
                </IconButton>
            </CustomTooltip>
        </>,
        [
            isSearchComplete,
            progress.completed,
            progress.total,
            userCategories.length,
            hasRetryableSearchEntries,
            isAdding,
        ],
    );

    const searchProgressPercent = progress.total > 0 ? (progress.completed / progress.total) * 100 : 0;

    const fabState = (() => {
        if (isAdding) {
            return {
                title: t`Adding to library…`,
                disabled: true,
                onClick: () => {},
            };
        }
        if (!isSearchComplete) {
            return {
                title: t`Stop search`,
                disabled: false,
                onClick: () => BulkAddManager.stopSearch(),
            };
        }
        if (addableSeriesCount > 0) {
            return {
                title: plural(addableSeriesCount, {
                    one: 'Add # to Library',
                    other: 'Add # to Library',
                }),
                disabled: false,
                onClick: () => {
                    BulkAddManager.addMatchedToLibrary(effectiveCategoryIds).catch(
                        defaultPromiseErrorHandler('BulkAddSearch::addMatchedToLibrary'),
                    );
                },
            };
        }
        if (addedEntries.length > 0) {
            return {
                title: t`Open Library`,
                disabled: false,
                onClick: () => {
                    BulkAddManager.reset(false);
                    navigate(AppRoutes.library.path());
                },
            };
        }
        return {
            title: t`Back to setup`,
            disabled: false,
            onClick: () => BulkAddManager.reset(true),
        };
    })();

    return (
        <>
            <OffsetComponentWithContainer
                sx={{ zIndex: 2 }}
                component={
                    <Stack sx={{ backgroundColor: 'background.default', borderBottom: 1, borderColor: 'divider' }}>
                        {(!isSearchComplete || isAdding) && (
                            <Box
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 2,
                                    px: 2,
                                    pt: 1,
                                }}
                            >
                                <Box sx={{ flexGrow: 1 }}>
                                    <LinearProgress
                                        variant={isAdding ? 'indeterminate' : 'determinate'}
                                        value={searchProgressPercent}
                                    />
                                </Box>
                                <Typography variant="body2" color="text.secondary" sx={{ minWidth: 'fit-content' }}>
                                    {isAdding ? t`Adding…` : t`${progress.completed} / ${progress.total}`}
                                </Typography>
                            </Box>
                        )}
                        <Stack
                            direction="row"
                            sx={{
                                px: 2,
                                py: 1,
                                gap: 1,
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                            }}
                        >
                            <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                                {addableSeriesCount > 0 && (
                                    <Chip
                                        size="small"
                                        color="success"
                                        label={plural(addableSeriesCount, {
                                            one: '# ready to add',
                                            other: '# ready to add',
                                        })}
                                    />
                                )}
                                {ambiguousEntries.length > 0 && (
                                    <Chip
                                        size="small"
                                        color="warning"
                                        label={plural(ambiguousEntries.length, {
                                            one: '# ambiguous',
                                            other: '# ambiguous',
                                        })}
                                    />
                                )}
                                {noMatchEntries.length > 0 && (
                                    <Chip
                                        size="small"
                                        color="warning"
                                        variant="outlined"
                                        label={plural(noMatchEntries.length, {
                                            one: '# no match',
                                            other: '# no match',
                                        })}
                                    />
                                )}
                                {alreadyInLibraryEntries.length > 0 && (
                                    <Chip
                                        size="small"
                                        color="info"
                                        variant="outlined"
                                        label={plural(alreadyInLibraryEntries.length, {
                                            one: '# in library',
                                            other: '# in library',
                                        })}
                                    />
                                )}
                                {addedEntries.length > 0 && (
                                    <Chip
                                        size="small"
                                        color="success"
                                        variant="outlined"
                                        label={plural(addedEntries.length, {
                                            one: '# added',
                                            other: '# added',
                                        })}
                                    />
                                )}
                                {searchFailedEntries.length + addFailedEntries.length > 0 && (
                                    <Chip
                                        size="small"
                                        color="error"
                                        label={plural(searchFailedEntries.length + addFailedEntries.length, {
                                            one: '# failed',
                                            other: '# failed',
                                        })}
                                    />
                                )}
                            </Stack>

                            {userCategories.length > 0 && (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<LabelOutlinedIcon />}
                                    onClick={() => setIsCategoryDialogOpen(true)}
                                >
                                    {t`Categories: ${categoryLabel}`}
                                </Button>
                            )}
                        </Stack>
                    </Stack>
                }
            >
                <Stack
                    direction="row"
                    sx={{
                        p: 2,
                        pt: 0,
                        pb: DEFAULT_FULL_FAB_HEIGHT,
                        gap: 2,
                        flexWrap: 'wrap',
                        justifyContent: 'center',
                    }}
                >
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.SEARCHING}
                        title={plural(searchingEntries.length, {
                            one: '1 searching',
                            other: '# searching',
                        })}
                        entries={searchingEntries}
                        color="info"
                    />
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.ADDING}
                        title={plural(addingEntries.length, {
                            one: '1 adding to library',
                            other: '# adding to library',
                        })}
                        entries={addingEntries}
                        color="info"
                    />
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.ADD_FAILED}
                        title={plural(addFailedEntries.length, {
                            one: '1 entry failed to add',
                            other: '# entries failed to add',
                        })}
                        entries={addFailedEntries}
                        color="error"
                    />
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.SEARCH_FAILED}
                        title={plural(searchFailedEntries.length, {
                            one: '1 failed search',
                            other: '# failed searches',
                        })}
                        entries={searchFailedEntries}
                        color="error"
                    />
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.SEARCH_ABORTED}
                        title={plural(abortedEntries.length, {
                            one: '1 stopped entry',
                            other: '# stopped entries',
                        })}
                        entries={abortedEntries}
                        color="warning"
                    />
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.AMBIGUOUS}
                        title={plural(ambiguousEntries.length, {
                            one: '1 ambiguous entry (needs review)',
                            other: '# ambiguous entries (need review)',
                        })}
                        entries={ambiguousEntries}
                        color="warning"
                        allowExpandAllEntries
                    />
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.SEARCH_NO_MATCH}
                        title={plural(noMatchEntries.length, {
                            one: '1 entry with no match',
                            other: '# entries with no match',
                        })}
                        entries={noMatchEntries}
                        color="warning"
                    />
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.MATCHED}
                        title={plural(matchedEntries.length, {
                            one: '1 matched entry',
                            other: '# matched entries',
                        })}
                        entries={matchedEntries}
                        color="success"
                    />
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.ALREADY_IN_LIBRARY}
                        title={plural(alreadyInLibraryEntries.length, {
                            one: '1 entry already in library',
                            other: '# entries already in library',
                        })}
                        entries={alreadyInLibraryEntries}
                        color="info"
                    />
                    <BulkAddEntryGroup
                        status={BulkAddEntryStatus.ADDED}
                        title={plural(addedEntries.length, {
                            one: '1 added entry',
                            other: '# added entries',
                        })}
                        entries={addedEntries}
                        color="success"
                    />
                </Stack>
            </OffsetComponentWithContainer>

            <MigrationContinueButton title={fabState.title} isDisabled={fabState.disabled} onClick={fabState.onClick} />

            <BulkAddCategoryDialog
                open={isCategoryDialogOpen}
                categories={userCategories}
                selectedCategoryIds={effectiveCategoryIds}
                onClose={() => setIsCategoryDialogOpen(false)}
                onApply={(ids) => BulkAddManager.setSelectedCategoryIds(ids)}
            />
        </>
    );
};
