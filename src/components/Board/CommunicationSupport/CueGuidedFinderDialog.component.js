import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import { instantBoardDialog } from '../BoardMotionDialog';
import ExpressImeIcon from '../ExpressImeIcons';
import ExpressionPictureSearch from './ExpressionPictureSearch.component';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import defaultCuePilotIndex from '../../../common/communicationSupport/cuePilotIndex.json';
import locationPictures from '../../../common/communicationSupport/cueFinderLocationPictures.json';
import {
  CUE_STEPS,
  CUE_STEP_LABELS,
  CUE_STEP_QUESTIONS,
  MAX_CANDIDATES_PER_GROUP,
  MAX_CUE_OPTIONS_PER_SCREEN,
  buildCandidateDisplayList,
  createCueGuidedFinderState,
  cueGuidedFinderReducer,
  filterCandidatesByCues,
  getCueOptionPage
} from '../../../common/communicationSupport/cueGuidedFinder';
import './CueGuidedFinderDialog.css';

const clueIcons = {
  location: 'home',
  purpose: 'edit',
  related: 'savedPhrases'
};

function CueGuidedFinderContent({
  boards,
  catalog,
  intl,
  pilotIndex,
  originalSentence,
  originalItems,
  initialStep,
  onConfirm,
  onAddSearchResult,
  onReturn,
  onRecordMissingPicture
}) {
  const initArgs = useMemo(
    () => ({
      boards,
      catalog,
      intl,
      pilotIndex,
      originalSentence,
      originalItems,
      initialStep
    }),
    // Only capture the snapshot when the dialog opens/remounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [state, dispatch] = useReducer(
    cueGuidedFinderReducer,
    initArgs,
    createCueGuidedFinderState
  );

  const [optionPage, setOptionPage] = useState(0);
  const optionPageResetKey = `${state.step}|${state.filters.location || ''}|${
    state.filters.purpose || ''
  }|${state.filters.related || ''}|${state.rejectedTileIds.length}`;

  useEffect(() => {
    setOptionPage(0);
  }, [optionPageResetKey]);

  const stepOptionPool = useMemo(
    () =>
      CUE_STEPS.includes(state.step)
        ? filterCandidatesByCues(
            state.allCatalog,
            { ...state.filters, [state.step]: null },
            state.rejectedTileIds
          )
        : [],
    [state.allCatalog, state.filters, state.rejectedTileIds, state.step]
  );

  const optionPageData = useMemo(
    () =>
      CUE_STEPS.includes(state.step)
        ? getCueOptionPage(stepOptionPool, state.step, {
            page: optionPage,
            maxOptions: MAX_CUE_OPTIONS_PER_SCREEN
          })
        : {
            options: [],
            page: 0,
            pageCount: 1,
            totalOptions: 0,
            hasPrev: false,
            hasNext: false
          },
    [optionPage, state.step, stepOptionPool]
  );

  const currentOptions = optionPageData.options;

  const displayCandidates = useMemo(
    () =>
      buildCandidateDisplayList(state.candidatePool, {
        limit: MAX_CANDIDATES_PER_GROUP
      }),
    [state.candidatePool]
  );

  const focusedCandidate = useMemo(
    () =>
      state.focusedCandidateId
        ? state.candidatePool.find(item => item.id === state.focusedCandidateId) ||
          null
        : null,
    [state.candidatePool, state.focusedCandidateId]
  );

  const confirmedTileIdRef = useRef(null);

  useEffect(() => {
    if (state.status !== 'confirmed') {
      confirmedTileIdRef.current = null;
      return;
    }
    if (
      state.selectedCandidateId &&
      onConfirm &&
      confirmedTileIdRef.current !== state.selectedCandidateId
    ) {
      const chosen = state.candidatePool.find(
        item => item.id === state.selectedCandidateId
      );
      if (chosen) {
        confirmedTileIdRef.current = state.selectedCandidateId;
        onConfirm({
          tile: chosen.tile,
          candidate: chosen,
          originalSentence: state.originalSentence,
          originalItems: state.originalItems,
          filters: { ...state.filters }
        });
      }
    }
  }, [
    onConfirm,
  onAddSearchResult,
    state.candidatePool,
    state.filters,
    state.originalItems,
    state.originalSentence,
    state.selectedCandidateId,
    state.status
  ]);

  const handleReturn = () => {
    dispatch({ type: 'RETURN_TO_BOARD' });
    if (onReturn) {
      onReturn({
        originalSentence: state.originalSentence,
        originalItems: state.originalItems
      });
    }
  };

  const activeFiltersCount = CUE_STEPS.filter(dim => Boolean(state.filters[dim]))
    .length;

  return (
    <div className="CueGuidedFinder__paper">
      <header className="CueGuidedFinder__header">
        <h2 id="cue-guided-finder-title" className="CueGuidedFinder__title">
          <ExpressImeIcon kind="search" size={22} />
          <span>找图</span>
        </h2>
        <button
          type="button"
          className="CueGuidedFinder__btn"
          onClick={handleReturn}
          aria-label="关闭并回原板"
        >
          <ExpressImeIcon kind="close" size={18} />
          <span>关闭</span>
        </button>
      </header>

      {onAddSearchResult && (
        <ExpressionPictureSearch
          expanded
          boards={boards}
          intl={intl}
          output={originalItems}
          onAdd={onAddSearchResult}
        />
      )}

      {state.originalSentence ? (
        <p
          className="CueGuidedFinder__sentenceBanner"
          data-testid="cue-finder-original-sentence"
        >
          原话已保留：{state.originalSentence}
        </p>
      ) : null}

      <h3 className="CueGuidedFinder__question">按线索找图</h3>
      <nav className="CueGuidedFinder__stepBar" aria-label="线索步骤">
        {CUE_STEPS.map(dim => {
          const isCurrent = state.step === dim;
          const selectedValue = state.filters[dim];
          const isSkipped = state.skippedSteps.includes(dim);
          const className = [
            'CueGuidedFinder__btn CueGuidedFinder__optionBtn',
            isCurrent ? 'CueGuidedFinder__stepBtn--active' : '',
            selectedValue ? 'CueGuidedFinder__stepBtn--selected' : ''
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={dim}
              type="button"
              className={className}
              aria-pressed={isCurrent}
              data-testid={`cue-step-${dim}`}
              onClick={() => dispatch({ type: 'RESET_TO_STEP', step: dim })}
            >
              <ExpressImeIcon kind={clueIcons[dim]} size={48} />
              <span>
                {CUE_STEP_LABELS[dim]}
                {selectedValue ? `：${selectedValue}` : isSkipped ? '（已跳过）' : ''}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          className={[
            'CueGuidedFinder__btn CueGuidedFinder__optionBtn',
            state.step === 'candidates' ? 'CueGuidedFinder__stepBtn--active' : ''
          ]
            .filter(Boolean)
            .join(' ')}
          aria-pressed={state.step === 'candidates'}
          data-testid="cue-step-candidates"
          onClick={() =>
            dispatch({ type: 'RESET_TO_STEP', step: 'candidates' })
          }
        >
          <ExpressImeIcon kind="search" size={48} />
          <span>看候选（{state.candidatePool.length}）</span>
        </button>
      </nav>

      {(state.lastNotice || state.error) && (
        <p
          className="CueGuidedFinder__notice"
          role="status"
          data-testid="cue-finder-status"
        >
          <ExpressImeIcon kind={state.error ? 'warn' : 'info'} size={18} />
          <span>{state.error || state.lastNotice}</span>
        </p>
      )}

      {CUE_STEPS.includes(state.step) && (
        <section aria-label={CUE_STEP_QUESTIONS[state.step]}>
          <p className="CueGuidedFinder__question">
            {CUE_STEP_QUESTIONS[state.step]}
          </p>
          {currentOptions.length > 0 ? (
            <>
              <div className="CueGuidedFinder__optionGrid">
                {currentOptions.map(option => (
                  <button
                    key={option.value}
                    type="button"
                    className="CueGuidedFinder__btn CueGuidedFinder__optionBtn"
                    data-testid={`cue-option-${state.step}-${option.value}`}
                    onClick={() =>
                      dispatch({
                        type: 'SELECT_CUE',
                        dimension: state.step,
                        value: option.value
                      })
                    }
                  >
                    {state.step === 'location' && locationPictures[option.value] ? (
                      <img className="CueGuidedFinder__cluePicture" src={locationPictures[option.value]} alt="" />
                    ) : (
                      <ExpressImeIcon kind={clueIcons[state.step]} size={48} />
                    )}
                    <span>{option.value}</span>
                    <span className="CueGuidedFinder__optionCount">
                      约 {option.count} 张
                    </span>
                  </button>
                ))}
              </div>
              {optionPageData.pageCount > 1 && (
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    flexWrap: 'wrap',
                    marginBottom: 14
                  }}
                >
                  {optionPageData.hasPrev && (
                    <button
                      type="button"
                      className="CueGuidedFinder__btn"
                      data-testid="cue-options-prev-btn"
                      onClick={() =>
                        setOptionPage(prev => Math.max(0, prev - 1))
                      }
                    >
                      <ExpressImeIcon kind="back" size={18} />
                      <span>上一批</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="CueGuidedFinder__btn"
                    data-testid="cue-options-next-btn"
                    onClick={() =>
                      setOptionPage(prev =>
                        (prev + 1) % optionPageData.pageCount
                      )
                    }
                  >
                    <ExpressImeIcon kind="refresh" size={18} />
                    <span>
                      换一批（{optionPageData.page + 1}/
                      {optionPageData.pageCount}）
                    </span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="CueGuidedFinder__emptyCard" role="status">
              <p>这一步暂时没有匹配的线索，可以直接跳过或换个线索。</p>
              <button
                type="button"
                className="CueGuidedFinder__btn"
                onClick={() =>
                  dispatch({ type: 'SKIP_STEP', dimension: state.step })
                }
              >
                <ExpressImeIcon kind="forward" size={18} />
                <span>跳过此步</span>
              </button>
            </div>
          )}
        </section>
      )}

      {state.step === 'candidates' && state.candidatePool.length > 0 && (
        <section aria-label="候选图卡">
          <p className="CueGuidedFinder__question">
            {displayCandidates.length === 1
              ? '只剩 1 张候选，请点选后再确认是不是它：'
              : '看看有没有你要找的图（先点选，再确认）：'}
          </p>
          <div className="CueGuidedFinder__candidateGrid">
            {displayCandidates.map(item => {
              const isFocused = state.focusedCandidateId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={[
                    'CueGuidedFinder__btn',
                    'CueGuidedFinder__candidateCard',
                    isFocused ? 'CueGuidedFinder__candidateCard--focused' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-pressed={isFocused}
                  data-testid={`cue-candidate-${item.id}`}
                  onClick={() =>
                    dispatch({ type: 'FOCUS_CANDIDATE', tileId: item.id })
                  }
                >
                  {item.tile && item.tile.image ? (
                    <LocalSnapshotImage
                      src={item.tile.image}
                      alt=""
                      allowPackaged
                      className="CueGuidedFinder__candidateImg"
                      pendingIndicator={
                        <span className="CueGuidedFinder__candidateLabel">
                          {item.displayLabel}
                        </span>
                      }
                      fallback={
                        <span className="CueGuidedFinder__candidateLabel">
                          {item.displayLabel}
                        </span>
                      }
                    />
                  ) : null}
                  <span className="CueGuidedFinder__candidateLabel">
                    {item.displayLabel}
                  </span>
                  {item.differenceHint ? (
                    <span
                      className="CueGuidedFinder__candidateHint"
                      data-testid={`cue-candidate-hint-${item.id}`}
                    >
                      {item.differenceHint}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {focusedCandidate && (
            <div className="CueGuidedFinder__confirmBar">
              <span>已选中「{focusedCandidate.displayLabel}」，要加入吗？</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="CueGuidedFinder__btn CueGuidedFinder__primaryBtn"
                  data-testid="cue-confirm-btn"
                  onClick={() =>
                    dispatch({
                      type: 'EXPLICIT_CONFIRM_CANDIDATE',
                      tileId: focusedCandidate.id,
                      trigger: 'explicit'
                    })
                  }
                >
                  <ExpressImeIcon kind="check" size={18} />
                  <span>确认选「{focusedCandidate.displayLabel}」</span>
                </button>
                <button
                  type="button"
                  className="CueGuidedFinder__btn"
                  onClick={() => dispatch({ type: 'CLEAR_FOCUS' })}
                >
                  <span>换一张</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {state.step === 'not_found' && (
        <section
          className="CueGuidedFinder__emptyCard"
          role="status"
          data-testid="cue-finder-empty-miss"
        >
          <ExpressImeIcon kind="info" size={28} />
          <p>当前图库暂时没有这张图，已保留你的原话，不会用其他图冒充。</p>
          <div
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              justifyContent: 'center'
            }}
          >
            <button
              type="button"
              className="CueGuidedFinder__btn"
              data-testid="cue-restart-btn"
              onClick={() => dispatch({ type: 'RESTART_SEARCH' })}
            >
              <ExpressImeIcon kind="refresh" size={18} />
              <span>换个线索再找</span>
            </button>
            {onRecordMissingPicture && (
              <button
                type="button"
                className="CueGuidedFinder__btn"
                data-testid="cue-record-missing-btn"
                onClick={() =>
                  onRecordMissingPicture({
                    originalSentence: state.originalSentence,
                    filters: { ...state.filters },
                    rejectedTileIds: [...state.rejectedTileIds]
                  })
                }
              >
                <ExpressImeIcon kind="edit" size={18} />
                <span>记录缺图</span>
              </button>
            )}
          </div>
        </section>
      )}

      <footer className="CueGuidedFinder__footer">
        {CUE_STEPS.includes(state.step) && (
          <button
            type="button"
            className="CueGuidedFinder__btn"
            data-testid="cue-skip-btn"
            onClick={() =>
              dispatch({ type: 'SKIP_STEP', dimension: state.step })
            }
          >
            <ExpressImeIcon kind="forward" size={18} />
            <span>跳过</span>
          </button>
        )}

        <button
          type="button"
          className="CueGuidedFinder__btn"
          data-testid="cue-undo-btn"
          disabled={state.history.length === 0 && activeFiltersCount === 0}
          onClick={() => dispatch({ type: 'UNDO_STEP' })}
        >
          <ExpressImeIcon kind="undo" size={18} />
          <span>撤回</span>
        </button>

        {state.step === 'candidates' && displayCandidates.length > 0 && (
          <button
            type="button"
            className="CueGuidedFinder__btn"
            data-testid="cue-reject-all-btn"
            onClick={() =>
              dispatch({
                type: 'REJECT_ALL_CANDIDATES',
                tileIds: displayCandidates.map(item => item.id)
              })
            }
          >
            <ExpressImeIcon kind="noCircle" size={18} />
            <span>都不是</span>
          </button>
        )}

        <button
          type="button"
          className="CueGuidedFinder__btn CueGuidedFinder__returnBtn"
          data-testid="cue-return-btn"
          onClick={handleReturn}
        >
          <ExpressImeIcon kind="home" size={18} />
          <span>回原板</span>
        </button>
      </footer>
    </div>
  );
}

CueGuidedFinderContent.propTypes = {
  boards: PropTypes.arrayOf(PropTypes.object),
  catalog: PropTypes.arrayOf(PropTypes.object),
  intl: PropTypes.object,
  pilotIndex: PropTypes.object,
  originalSentence: PropTypes.string,
  originalItems: PropTypes.arrayOf(PropTypes.object),
  initialStep: PropTypes.oneOf(CUE_STEPS),
  onConfirm: PropTypes.func,
  onAddSearchResult: PropTypes.func,
  onReturn: PropTypes.func,
  onRecordMissingPicture: PropTypes.func
};

export default function CueGuidedFinderDialog({
  open,
  boards,
  catalog,
  intl,
  pilotIndex,
  originalSentence,
  originalItems,
  initialStep,
  onConfirm,
  onAddSearchResult,
  onReturn,
  onExited,
  onRecordMissingPicture
}) {
  return (
    <Dialog
      open={Boolean(open)}
      onClose={(_, reason) => {
        if (reason === 'backdropClick' || reason === 'escapeKeyDown') {
          if (onReturn) {
            onReturn({
              originalSentence:
                typeof originalSentence === 'string' ? originalSentence : '',
              originalItems: Array.isArray(originalItems) ? originalItems : []
            });
          }
        }
      }}
      maxWidth="md"
      fullWidth
      aria-labelledby="cue-guided-finder-title"
      {...instantBoardDialog}
      TransitionProps={{ onExited }}
    >
      <CueGuidedFinderContent
        boards={boards}
        catalog={catalog}
        intl={intl}
        pilotIndex={pilotIndex}
        originalSentence={originalSentence}
        originalItems={originalItems}
        initialStep={initialStep}
        onConfirm={onConfirm}
        onAddSearchResult={onAddSearchResult}
        onReturn={onReturn}
        onRecordMissingPicture={onRecordMissingPicture}
      />
    </Dialog>
  );
}

CueGuidedFinderDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  boards: PropTypes.arrayOf(PropTypes.object),
  catalog: PropTypes.arrayOf(PropTypes.object),
  intl: PropTypes.object,
  pilotIndex: PropTypes.object,
  originalSentence: PropTypes.string,
  originalItems: PropTypes.arrayOf(PropTypes.object),
  initialStep: PropTypes.oneOf(CUE_STEPS),
  onConfirm: PropTypes.func,
  onAddSearchResult: PropTypes.func,
  onReturn: PropTypes.func,
  onExited: PropTypes.func,
  onRecordMissingPicture: PropTypes.func
};

CueGuidedFinderDialog.defaultProps = {
  boards: [],
  catalog: undefined,
  intl: undefined,
  pilotIndex: defaultCuePilotIndex,
  originalSentence: '',
  originalItems: [],
  initialStep: 'location',
  onConfirm: undefined,
  onReturn: undefined,
  onExited: undefined,
  onRecordMissingPicture: undefined
};
