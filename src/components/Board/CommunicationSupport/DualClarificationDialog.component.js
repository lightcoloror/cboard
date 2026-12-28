import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import PropTypes from 'prop-types';
import useMediaQuery from '@material-ui/core/useMediaQuery';
import Dialog from '@material-ui/core/Dialog';
import { instantBoardDialog } from '../BoardMotionDialog';
import {
  buildCommunicationTileCatalog,
  createCommunicationOutputFromMatches,
  createTextCommunicationCatalogItem,
  matchTextToCommunicationTiles
} from '../../../common/communicationSupport/symbolMatching';
import {
  buildReceiverLoopState,
  buildReceiverOutputPreview
} from '../../../common/communicationSupport/receiverPipeline';
import { isReceiverPunctuation } from '../../../common/communicationSupport/receiverContract';
import {
  EXPLANATION_MODE_IDS,
  canExecuteClarificationConfirmation,
  createClarificationModeSession,
  deriveItemsFromSentence,
  detectClarificationHighRiskFields,
  getFocusedModeCandidate,
  isNegationSlotLabel,
  reduceClarificationModeSession
} from '../../../common/communicationSupport/clarificationModes';
import {
  HIGH_RISK_FIELDS,
  assertCanExecuteConfirmedOutput,
  createExplicitConfirmationState,
  reduceExplicitConfirmation
} from '../../../common/communicationSupport/explicitConfirmationStateMachine';
import { getPersonalPersonTerms } from '../../../common/communicationSupport/personalPeople';
import { recordStuckWord } from '../../../common/communicationSupport/stuckWordsTracker';
import ExplanationModeSwitcher from './ExplanationModeSwitcher.component';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import PatientVisualIcon from './PatientVisualIcons';
import {
  attachExternalInputLifecycle,
  handleDialogInput
} from '../externalInputGuard';

export const MAX_CLARIFY_INPUT_LENGTH = 80;
export const CLARIFY_IDLE_GUIDANCE_MS = 60000;

const EXPLICIT_CONTRAST_SEPARATOR_RE = /\s*(?:还是|或者说|或者|或|vs|VS|\/|／|、|,|，|；|;|\|)\s*/;
const EXPLICIT_SENTENCE_SEPARATOR_RE = /\s*(?:还是|或者说|或者|vs|VS|\/|／|\|)\s*/;
const SENTENCE_BOUNDARY_RE = /[？?！!。]+/;
const CONTRAST_PUNCTUATION_RE = /^[、,，；;]+|[、,，；;]+$/g;
const NEGATION_OR_QUALIFIER_RE = /(?:不要|不想|不能|不是|没有|没|别|不|唔|冇|非|无|[零一二两三四五六七八九十百千0-9]+[个杯块片碗口次只张瓶份双])/u;

let fallbackSessionCounter = 0;

function stripLeadingQuestionFrame(part) {
  const trimmed = String(part || '').trim();
  if (!trimmed) return '';
  // Preserve negation/qualifier prefixes instead of stripping meaning.
  if (trimmed.length > 2 && /^你是/.test(trimmed)) {
    return trimmed.slice(2).trim();
  }
  return trimmed;
}

export function parsePartnerContrastTerms(raw, wholeSentence = false) {
  const rawText = String(raw || '').trim();
  if (!rawText) {
    return { error: 'empty', terms: [] };
  }
  if (Array.from(rawText).length > MAX_CLARIFY_INPUT_LENGTH) {
    return { error: 'too_long', terms: [] };
  }

  const cleaned = wholeSentence
    ? rawText
    : rawText
        .replace(/[？?！!。]+/g, ' ')
        .trim()
        .replace(/[吗呢吧]+$/g, '')
        .trim();
  if (!cleaned) {
    return { error: 'empty', terms: [] };
  }

  let rawParts;
  if (wholeSentence) {
    const sentences = cleaned
      .split(SENTENCE_BOUNDARY_RE)
      .filter(part => part.trim());
    const parts = EXPLICIT_SENTENCE_SEPARATOR_RE.test(cleaned)
      ? cleaned.split(EXPLICIT_SENTENCE_SEPARATOR_RE)
      : sentences.length > 1
      ? sentences
      : cleaned.split(EXPLICIT_CONTRAST_SEPARATOR_RE);
    rawParts = parts
      .map(part =>
        part
          .trim()
          .replace(CONTRAST_PUNCTUATION_RE, '')
          .replace(/[？?！!。\s]+$/g, '')
          .replace(/[吗呢吧]+$/g, '')
          .trim()
      )
      .filter(Boolean);
  } else {
    rawParts = cleaned
      .split(EXPLICIT_CONTRAST_SEPARATOR_RE)
      .map(stripLeadingQuestionFrame)
      .filter(Boolean);
  }

  if (!wholeSentence && rawParts.length <= 1 && /\s+/.test(cleaned)) {
    rawParts = cleaned
      .split(/\s+/)
      .map(stripLeadingQuestionFrame)
      .filter(Boolean);
  }

  const unique = [];
  rawParts.forEach(term => {
    if (!unique.includes(term)) unique.push(term);
  });

  if (unique.length < 2) {
    return { error: 'too_few', terms: unique };
  }
  if (unique.length > (wholeSentence ? 2 : 3)) {
    return { error: 'too_many', terms: unique };
  }

  return { error: null, terms: unique };
}

export function resolveOptionVisual(term, boards, intl, catalog) {
  const cleanTerm = String(term || '').trim();
  const direct = (catalog || []).find(
    item =>
      item?.tile?.image &&
      (item.displayLabel === cleanTerm ||
        (item.labels || []).includes(cleanTerm) ||
        (item.synonyms || []).includes(cleanTerm))
  );
  if (direct) {
    const [item] = createCommunicationOutputFromMatches(
      [{ tile: direct, token: cleanTerm }],
      { preserveAutomaticSource: true }
    );
    return { ...item, needsPicture: false };
  }

  // Do not turn a negated, quantified, or multi-concept phrase into a single misleading picture.
  if (NEGATION_OR_QUALIFIER_RE.test(cleanTerm)) {
    return { image: '', label: cleanTerm, needsPicture: true };
  }

  try {
    const matched = matchTextToCommunicationTiles(cleanTerm, boards || [], {
      intl
    });
    const meaningful = (matched?.matches || []).filter(
      item => item && !isReceiverPunctuation(item.token)
    );
    if (
      meaningful.length === 1 &&
      meaningful[0].token === cleanTerm &&
      meaningful[0].tile &&
      meaningful[0].matchType !== 'partial' &&
      !meaningful[0].tile.textOnly &&
      meaningful[0].tile.tile?.image
    ) {
      const [item] = createCommunicationOutputFromMatches(meaningful, {
        preserveAutomaticSource: true
      });
      return { ...item, needsPicture: false };
    }
  } catch (_) {
    // Fallback to explicit text-card + pending-picture badge below.
  }
  return { image: '', label: cleanTerm, needsPicture: true };
}

function buildSentenceContrast(sentence, boards, intl) {
  const { reviewItems } = buildReceiverLoopState(sentence, boards, { intl });
  const content = reviewItems.filter(
    item => !isReceiverPunctuation(item.token)
  );
  return buildReceiverOutputPreview(
    content.map(item =>
      item.tile && item.matchType !== 'partial'
        ? item
        : {
            ...item,
            tile: createTextCommunicationCatalogItem(item.token, item.id)
          }
    )
  );
}

function ClarificationCardPicture({ item, className }) {
  const fallback = <PatientVisualIcon kind="textCard" size={38} />;
  return item.image && !item.textOnly ? (
    <LocalSnapshotImage
      src={item.image}
      allowPackaged
      className={className}
      fallback={fallback}
    />
  ) : (
    fallback
  );
}

export default function DualClarificationDialog({
  open,
  sessionId,
  source = 'express',
  originalItems,
  originalSentence,
  initialStuckIndices,
  initialExplanationMode = EXPLANATION_MODE_IDS.sequenceStrip,
  boards,
  personalImagePreferences,
  identity,
  intl,
  speech,
  onSpeak,
  onCancelSpeech,
  onPatientConfirm,
  onPatientOverturn,
  onRecordStuckWord,
  onEmergency,
  onClose
}) {
  const [flipped, setFlipped] = useState(false);
  const [stuckIndex, setStuckIndex] = useState(null);
  const wholeSentence = stuckIndex === null;
  const [partnerInput, setPartnerInput] = useState('');
  const [options, setOptions] = useState([]);
  const [pickedIndex, setPickedIndex] = useState(null);
  const [contrastGate, setContrastGate] = useState(() =>
    createExplicitConfirmationState({
      turnId: 'dual-clarify-contrast-init',
      clarificationLimit: Number.MAX_SAFE_INTEGER,
      snapshot: { candidates: [], requiredFields: [] }
    })
  );
  const [modeSession, setModeSession] = useState(null);
  const [status, setStatus] = useState('waiting');
  const [confirmedItem, setConfirmedItem] = useState(null);
  const [notice, setNotice] = useState('');
  const [partnerExpanded, setPartnerExpanded] = useState(false);
  const compactScreen = useMediaQuery('(max-height: 620px)');
  const canAutoCollapsePartner =
    compactScreen ||
    status === 'confirmed' ||
    (flipped && (options.length > 0 || Boolean(modeSession)));
  const shouldCollapsePartner = canAutoCollapsePartner && !partnerExpanded;
  const [showFlipPager, setShowFlipPager] = useState(false);
  const [canPageUp, setCanPageUp] = useState(false);
  const [canPageDown, setCanPageDown] = useState(false);

  const mainRef = useRef(null);
  const patientSectionRef = useRef(null);
  const confirmationKeysRef = useRef(null);
  const confirmedBoxRef = useRef(null);
  const overturnRef = useRef(null);
  const beforeFlipScrollRef = useRef(null);
  const prevNoticeRef = useRef('');
  const partnerInputRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const isComposingRef = useRef(false);
  const sessionTokenRef = useRef(0);
  const optionBatchSeqRef = useRef(0);
  const contrastEventSeqRef = useRef(0);
  const contrastGateRef = useRef(contrastGate);
  const activeSessionIdRef = useRef('');
  const confirmationIdRef = useRef('');
  const confirmedActiveRef = useRef(false);
  const voiceOwnedRef = useRef(false);
  const isOpenRef = useRef(false);
  const lastSessionKeyRef = useRef(null);
  const recordedStuckIndicesRef = useRef(new Set());
  const emitStuckWordRef = useRef(null);
  const audioRef = useRef(null);

  const catalog = useMemo(
    () => buildCommunicationTileCatalog(boards || [], intl),
    [boards, intl]
  );

  const personalPersonTerms = useMemo(
    () => getPersonalPersonTerms(catalog),
    [catalog]
  );

  const emitStuckWord = useCallback(
    label => {
      if (!label) return;
      if (typeof onRecordStuckWord === 'function') {
        onRecordStuckWord(label, 'clarify_mark');
        return;
      }
      recordStuckWord({
        word: label,
        source: 'clarify_mark',
        blockedWords: personalPersonTerms
      });
    },
    [onRecordStuckWord, personalPersonTerms]
  );

  useLayoutEffect(() => {
    emitStuckWordRef.current = emitStuckWord;
  });

  // Preserve original sourceIndex before filtering empty labels so preMarked never drifts.
  const normalizedOriginal = useMemo(
    () =>
      (Array.isArray(originalItems) ? originalItems : [])
        .map((item, idx) => ({
          ...item,
          sourceIndex: idx,
          id: item?.id || `orig-${idx}`,
          label: String(item?.label || '').trim(),
          image: item?.textOnly ? '' : item?.image || ''
        }))
        .filter(item => item.label),
    [originalItems]
  );

  const derivedSentenceItems = useMemo(
    () =>
      normalizedOriginal.length === 0 && String(originalSentence || '').trim()
        ? deriveItemsFromSentence(originalSentence)
        : [],
    [normalizedOriginal.length, originalSentence]
  );

  const effectiveOriginalItems =
    normalizedOriginal.length > 0 ? normalizedOriginal : derivedSentenceItems;

  const sourceSentence = originalSentence || effectiveOriginalItems.map(item => item.label).join('');
  const sessionKey = JSON.stringify([
    sessionId, sourceSentence,
    effectiveOriginalItems.map(({ sourceIndex, id, label, image }) => [sourceIndex, id, label, image])
  ]);
  const requiredHighRiskFields = useMemo(
    () =>
      detectClarificationHighRiskFields(
        originalSentence,
        effectiveOriginalItems
      ).filter(field => HIGH_RISK_FIELDS.includes(field)),
    [originalSentence, effectiveOriginalItems]
  );

  const commitContrastGate = useCallback(nextGate => {
    contrastGateRef.current = nextGate;
    setContrastGate(nextGate);
    return nextGate;
  }, []);

  const nextContrastEventId = useCallback(
    tag =>
      `${confirmationIdRef.current ||
        'dual-clarify'}-contrast-ev-${++contrastEventSeqRef.current}-${tag}`,
    []
  );

  const syncContrastCandidates = useCallback(
    (candidateList, fields = requiredHighRiskFields) => {
      const currentGate = contrastGateRef.current;
      return commitContrastGate(
        reduceExplicitConfirmation(currentGate, {
          type: 'UPDATE_INPUT_OR_CANDIDATES',
          turnId: currentGate.turnId,
          revision: currentGate.revision,
          eventId: nextContrastEventId('candidates'),
          snapshot: {
            originalSentence: sourceSentence,
            candidates: candidateList,
            requiredFields: fields
          }
        })
      );
    },
    [commitContrastGate, nextContrastEventId, requiredHighRiskFields, sourceSentence]
  );

  const clearContrastFocus = useCallback(
    () => {
      const currentGate = contrastGateRef.current;
      if (!currentGate.focusedCandidateId && !currentGate.confirmation) {
        return currentGate;
      }
      return commitContrastGate(
        reduceExplicitConfirmation(currentGate, {
          type: 'UPDATE_INPUT_OR_CANDIDATES',
          turnId: currentGate.turnId,
          revision: currentGate.revision,
          eventId: nextContrastEventId('clear-focus'),
          snapshot: {
            originalSentence: currentGate.originalSentence,
            candidates: currentGate.candidates.map(candidate => ({
              id: candidate.id,
              text: candidate.text,
              presentedFields: candidate.presentedFields
            })),
            requiredFields: currentGate.requiredFields
          }
        })
      );
    },
    [commitContrastGate, nextContrastEventId]
  );

  const buildModeSessionForStuck = useCallback(
    (targetStuckIndex, preferredMode = initialExplanationMode) => {
      if (targetStuckIndex === null || targetStuckIndex === undefined) {
        return null;
      }
      return createClarificationModeSession({
        turnId: `${confirmationIdRef.current ||
          'dual-clarify'}-slot-${targetStuckIndex}`,
        initialMode: preferredMode,
        originalSentence,
        originalItems:
          Array.isArray(originalItems) && originalItems.length > 0
            ? originalItems
            : derivedSentenceItems,
        stuckIndex: targetStuckIndex,
        boards,
        catalog,
        personalImagePreferences,
        identity
      });
    },
    [
      boards,
      catalog,
      derivedSentenceItems,
      identity,
      initialExplanationMode,
      originalItems,
      originalSentence,
      personalImagePreferences
    ]
  );

  useLayoutEffect(() => {
    audioRef.current = { speech, onCancelSpeech };
  });

  const invalidateVoice = useCallback((stopSharedSpeech = false) => {
    sessionTokenRef.current += 1;
    const activeSpeech = audioRef.current?.speech;
    if (
      voiceOwnedRef.current ||
      (stopSharedSpeech && activeSpeech?.isListening)
    ) {
      voiceOwnedRef.current = false;
      if (activeSpeech?.abortListening) activeSpeech.abortListening();
      else activeSpeech?.stopListening?.();
    }
  }, []);

  const stopLocalAudioAndVoice = useCallback(
    () => {
      invalidateVoice(true);
      audioRef.current?.onCancelSpeech?.();
    },
    [invalidateVoice]
  );

  useLayoutEffect(
    () => {
      isOpenRef.current = Boolean(open);
      if (!open) {
        if (lastSessionKeyRef.current !== null) stopLocalAudioAndVoice();
        lastSessionKeyRef.current = null;
        return;
      }
      const nextSessionKey = sessionKey;
      if (lastSessionKeyRef.current === nextSessionKey) return;
      if (lastSessionKeyRef.current !== null) {
        if (confirmedActiveRef.current) revokeActiveConfirmation('source_changed');
        stopLocalAudioAndVoice();
      }
      lastSessionKeyRef.current = nextSessionKey;
      const resolvedSessionId =
        sessionId || `session-${++fallbackSessionCounter}`;
      activeSessionIdRef.current = resolvedSessionId;
      confirmationIdRef.current = `dual-clarify-${resolvedSessionId}`;
      confirmedActiveRef.current = false;
      isComposingRef.current = false;
      optionBatchSeqRef.current = 0;
      contrastEventSeqRef.current = 0;

      commitContrastGate(
        createExplicitConfirmationState({
          turnId: `${confirmationIdRef.current}-contrast`,
          clarificationLimit: Number.MAX_SAFE_INTEGER,
          snapshot: {
            candidates: [],
            requiredFields: requiredHighRiskFields
          }
        })
      );

      setFlipped(false);
      const marked = Array.isArray(initialStuckIndices)
        ? initialStuckIndices
        : [];
      const validMarked = [...new Set(marked)].filter(index =>
        effectiveOriginalItems.some(item => item.sourceIndex === index)
      );
      recordedStuckIndicesRef.current = new Set(validMarked);
      validMarked.forEach(markedIndex => {
        const target = effectiveOriginalItems.find(
          item => item.sourceIndex === markedIndex
        );
        if (target && target.label) {
          emitStuckWordRef.current?.(target.label);
        }
      });
      const nextStuckIndex = validMarked.length === 1 ? validMarked[0] : null;
      setStuckIndex(nextStuckIndex);
      setModeSession(
        nextStuckIndex !== null
          ? buildModeSessionForStuck(nextStuckIndex, initialExplanationMode)
          : null
      );
      setPartnerInput('');
      setOptions([]);
      setPickedIndex(null);
      setStatus('waiting');
      setConfirmedItem(null);
      setNotice('');
      setPartnerExpanded(false);
      beforeFlipScrollRef.current = null;
      if (mainRef.current) mainRef.current.scrollTop = 0;
    },
    [
      open,
      sessionId,
      sessionKey,
      initialStuckIndices,
      initialExplanationMode,
      effectiveOriginalItems,
      requiredHighRiskFields,
      commitContrastGate,
      buildModeSessionForStuck,
      stopLocalAudioAndVoice
    ]
  );

  // Sync scoped private photo / identity updates without ever auto-confirming.
  const prevScopeSignatureRef = useRef(null);
  useEffect(
    () => {
      if (!open || stuckIndex === null) {
        prevScopeSignatureRef.current = null;
        return;
      }
      const sig = JSON.stringify([
        identity?.patientId || '',
        identity?.workspaceId || '',
        Array.isArray(personalImagePreferences)
          ? personalImagePreferences.map(pref => [
              pref?.patientId || '',
              pref?.workspaceId || '',
              pref?.boardId || '',
              pref?.tileId || '',
              pref?.image || '',
              pref?.updatedAt || 0
            ])
          : []
      ]);
      if (prevScopeSignatureRef.current === null) {
        prevScopeSignatureRef.current = sig;
        return;
      }
      if (prevScopeSignatureRef.current !== sig) {
        prevScopeSignatureRef.current = sig;
        if (contrastGateRef.current?.confirmation) {
          const currentGate = contrastGateRef.current;
          commitContrastGate(
            reduceExplicitConfirmation(currentGate, {
              type: 'WITHDRAW_CONFIRMATION',
              turnId: currentGate.turnId,
              revision: currentGate.revision,
              eventId: nextContrastEventId('withdraw-scope-change')
            })
          );
        } else {
          clearContrastFocus();
        }
        if (confirmedActiveRef.current) {
          confirmedActiveRef.current = false;
          setConfirmedItem(null);
          setStatus('waiting');
          onPatientOverturn?.({
            confirmationId: confirmationIdRef.current,
            sessionId: activeSessionIdRef.current,
            source,
            reason: 'scope_change'
          });
        }
        setPickedIndex(null);
        setModeSession(curr =>
          buildModeSessionForStuck(
            stuckIndex,
            curr?.mode || initialExplanationMode
          )
        );
      }
    },
    [
      open,
      stuckIndex,
      identity,
      personalImagePreferences,
      initialExplanationMode,
      buildModeSessionForStuck,
      clearContrastFocus,
      commitContrastGate,
      nextContrastEventId,
      onPatientOverturn,
      source
    ]
  );

  // Gentle idle guidance timer: timeout NEVER auto-selects or auto-confirms (CM-T07).
  useEffect(
    () => {
      if (!open || status !== 'waiting') return undefined;
      const timerId = setTimeout(() => {
        if (!isOpenRef.current || confirmedActiveRef.current) return;
        setModeSession(curr =>
          curr
            ? reduceClarificationModeSession(curr, { type: 'TIMEOUT_ELAPSED' })
            : curr
        );
        setNotice('还没想好没关系，可以换一种方式或先停一下。');
      }, CLARIFY_IDLE_GUIDANCE_MS);
      return () => clearTimeout(timerId);
    },
    [open, status, stuckIndex, modeSession?.mode]
  );

  useLayoutEffect(
    () => () => {
      isOpenRef.current = false;
      if (lastSessionKeyRef.current !== null) stopLocalAudioAndVoice();
    },
    [stopLocalAudioAndVoice]
  );

  const syncFlipPager = useCallback(
    () => {
      const el = mainRef.current;
      if (!el || !flipped) {
        setShowFlipPager(false);
        setCanPageUp(false);
        setCanPageDown(false);
        return;
      }
      const overflow = el.scrollHeight > el.clientHeight + 4;
      setShowFlipPager(overflow);
      if (overflow) {
        setCanPageUp(el.scrollTop > 2);
        setCanPageDown(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
      } else {
        setCanPageUp(false);
        setCanPageDown(false);
      }
    },
    [flipped]
  );

  useEffect(
    () => {
      if (!open || !flipped) return undefined;
      let frame;
      const schedulePagerUpdate = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(syncFlipPager);
      };
      const el = mainRef.current;
      const observer =
        el && typeof ResizeObserver === 'function'
          ? new ResizeObserver(schedulePagerUpdate)
          : null;
      syncFlipPager();
      if (observer) observer.observe(el);
      window.addEventListener('resize', schedulePagerUpdate);
      return () => {
        cancelAnimationFrame(frame);
        if (observer) observer.disconnect();
        window.removeEventListener('resize', schedulePagerUpdate);
      };
    },
    [
      open,
      flipped,
      options,
      modeSession,
      shouldCollapsePartner,
      stuckIndex,
      status,
      notice,
      syncFlipPager
    ]
  );

  useLayoutEffect(
    () => {
      const main = mainRef.current;
      const patientSection = patientSectionRef.current;
      const keys = confirmationKeysRef.current;
      if (!open || !main || !patientSection || !keys) return;
      if (flipped) {
        // Both offsets use the scroll container and are independent of its rotation.
        const keysScrollTop = Math.max(
          patientSection.offsetTop - 8,
          keys.offsetTop + keys.offsetHeight - main.clientHeight + 8
        );
        const overturn = overturnRef.current;
        main.scrollTop = Math.max(
          0,
          overturn
            ? Math.min(keysScrollTop, overturn.offsetTop - 8)
            : keysScrollTop
        );
      } else if (beforeFlipScrollRef.current !== null) {
        main.scrollTop = beforeFlipScrollRef.current;
        beforeFlipScrollRef.current = null;
      } else if (status === 'confirmed' && confirmedBoxRef.current) {
        const box = confirmedBoxRef.current;
        const safeBottom = box.offsetTop + box.offsetHeight + 20;
        if (safeBottom > main.scrollTop + main.clientHeight) {
          main.scrollTop = Math.max(0, safeBottom - main.clientHeight);
        }
      }
    },
    [open, flipped, showFlipPager, options, status]
  );

  useLayoutEffect(
    () => {
      const wasEmpty = !prevNoticeRef.current;
      prevNoticeRef.current = String(notice || '');
      if (!open || !notice || flipped || status === 'confirmed') return;
      const main = mainRef.current;
      if (wasEmpty && main && main.scrollTop > 0 && main.scrollTop <= 80) {
        main.scrollTop = 0;
      }
    },
    [open, notice, flipped, status]
  );

  function revokeActiveConfirmation(reason) {
    if (contrastGateRef.current?.confirmation) {
      const currentGate = contrastGateRef.current;
      commitContrastGate(
        reduceExplicitConfirmation(currentGate, {
          type: 'WITHDRAW_CONFIRMATION',
          turnId: currentGate.turnId,
          revision: currentGate.revision,
          eventId: nextContrastEventId(`withdraw-${reason || 'revoke'}`)
        })
      );
    }
    if (
      !confirmedActiveRef.current &&
      status !== 'confirmed' &&
      !confirmedItem
    ) {
      return;
    }
    confirmedActiveRef.current = false;
    setConfirmedItem(null);
    if (typeof onPatientOverturn === 'function') {
      onPatientOverturn({
        confirmationId: confirmationIdRef.current,
        sessionId: activeSessionIdRef.current,
        source,
        reason
      });
    }
  }

  function handleStopSpeech() {
    stopLocalAudioAndVoice();
    if (
      typeof window !== 'undefined' &&
      window.speechSynthesis &&
      typeof window.speechSynthesis.cancel === 'function'
    ) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {
        // Offline or restricted Web Speech environments must never throw.
      }
    }
    if (
      !flipped &&
      status !== 'confirmed' &&
      mainRef.current &&
      mainRef.current.scrollTop > 0 &&
      mainRef.current.scrollTop <= 80
    ) {
      mainRef.current.scrollTop = 0;
    }
    setNotice('已停止播报，当前原句与核对进度保持不变。');
  }

  function handleRequestClose() {
    isOpenRef.current = false;
    stopLocalAudioAndVoice();
    if (onClose?.() === false) {
      isOpenRef.current = true;
      setNotice('句序回填未保存，请重试返回。');
      return;
    }
    lastSessionKeyRef.current = null;
  }

  function changeStuckTarget(nextIndex, reason) {
    stopLocalAudioAndVoice();
    revokeActiveConfirmation(reason);
    syncContrastCandidates([]);
    setStuckIndex(nextIndex);
    setModeSession(
      nextIndex !== null
        ? buildModeSessionForStuck(nextIndex, initialExplanationMode)
        : null
    );
    setOptions([]);
    setPickedIndex(null);
    setPartnerInput('');
    setStatus('waiting');
    const target = effectiveOriginalItems.find(
      item => item.sourceIndex === nextIndex
    );
    if (
      reason === 'mark_stuck' &&
      nextIndex !== null &&
      target &&
      target.label &&
      !recordedStuckIndicesRef.current.has(nextIndex)
    ) {
      recordedStuckIndicesRef.current.add(nextIndex);
      emitStuckWord(target.label);
    }
    setNotice(
      target
        ? `已标出卡在这里：「${target.label}」`
        : '请家属说出两个完整的猜测。'
    );
  }

  function handleSwitchExplanationMode(modeId) {
    stopLocalAudioAndVoice();
    if (status === 'confirmed' || confirmedActiveRef.current) {
      revokeActiveConfirmation('mode_switch');
    }
    syncContrastCandidates([]);
    setOptions([]);
    setPickedIndex(null);
    setModeSession(curr =>
      curr
        ? reduceClarificationModeSession(curr, {
            type: 'SWITCH_EXPLANATION_MODE',
            modeId
          })
        : curr
    );
    setStatus('waiting');
    setNotice('已切换解释方式，先前选择已清空，请本人点选后再点「就是这个」。');
  }

  function handleStillUnclear() {
    stopLocalAudioAndVoice();
    if (status === 'confirmed' || confirmedActiveRef.current) {
      revokeActiveConfirmation('still_unclear');
    }
    syncContrastCandidates([]);
    setOptions([]);
    setPickedIndex(null);
    setModeSession(curr =>
      curr
        ? reduceClarificationModeSession(curr, {
            type: 'STILL_UNCLEAR'
          })
        : curr
    );
    setStatus('waiting');
    setNotice('还没明白没关系，原句已完整保留，已换一种解释方式。');
  }

  function handleFocusModeCandidate(candidateId) {
    if (confirmedActiveRef.current) return;
    invalidateVoice();
    clearContrastFocus();
    setPickedIndex(null);
    const next = modeSession
      ? reduceClarificationModeSession(modeSession, {
          type: 'FOCUS_MODE_CANDIDATE',
          candidateId
        })
      : null;
    setModeSession(next);
    setStatus('waiting');
    const focused = getFocusedModeCandidate(next);
    if (focused) {
      setNotice(`TA 指到了「${focused.label}」，请再点「就是这个」。`);
    }
  }

  function handleSelectCalendarPart({ day, period }) {
    if (confirmedActiveRef.current) return;
    invalidateVoice();
    clearContrastFocus();
    setPickedIndex(null);
    const next = modeSession
      ? reduceClarificationModeSession(modeSession, {
          type: 'SELECT_CALENDAR_PART',
          day,
          period
        })
      : null;
    setModeSession(next);
    setStatus('waiting');
    if (next?.temporalComparison?.hint) {
      setNotice(next.temporalComparison.hint);
    }
  }

  function handlePartnerGenerate(candidateText = partnerInput) {
    if (confirmedActiveRef.current || isComposingRef.current) return;
    invalidateVoice();
    const parsed = parsePartnerContrastTerms(candidateText, wholeSentence);
    if (!wholeSentence && parsed.terms.length > 0) {
      setModeSession(curr =>
        curr
          ? reduceClarificationModeSession(curr, {
              type: 'RECORD_PARTNER_GUESS',
              terms: parsed.terms
            })
          : curr
      );
    }
    const expected = wholeSentence ? '两个完整的猜测' : '2 到 3 个不同的对比词';
    if (parsed.error) {
      syncContrastCandidates([]);
      setOptions([]);
      setPickedIndex(null);
      setStatus('waiting');
      setNotice(
        parsed.error === 'too_long'
          ? `最多 ${MAX_CLARIFY_INPUT_LENGTH} 字，请精简成${expected}。`
          : `请用「还是」隔开${expected}。`
      );
      return;
    }

    const roundSeq = ++optionBatchSeqRef.current;
    const baseItems =
      normalizedOriginal.length > 0 ? originalItems : derivedSentenceItems;
    const built = parsed.terms.map((term, index) => {
      const id = `cl-opt-${activeSessionIdRef.current ||
        's'}-${roundSeq}-${index}`;
      if (wholeSentence) {
        const items = buildSentenceContrast(term, boards || [], intl);
        const presentedFields = detectClarificationHighRiskFields(term, items);
        return {
          id,
          items,
          label: term,
          needsPicture: items.some(item => !item.image),
          resolvedOutput: items,
          resolvedSentence: term,
          presentedFields
        };
      }
      const { needsPicture, ...visual } = resolveOptionVisual(
        term,
        boards,
        intl,
        catalog
      );
      const item = {
        id,
        ...visual,
        vocalization: term,
        textOnly: !visual.image
      };
      const resolvedOutput = baseItems.map((baseItem, idx) => {
        const sIdx =
          typeof baseItem?.sourceIndex === 'number'
            ? baseItem.sourceIndex
            : idx;
        return sIdx === stuckIndex ? item : baseItem;
      });
      const resolvedSentence = resolvedOutput
        .map(it => it?.label)
        .filter(Boolean)
        .join(' ');
      const presentedFields = detectClarificationHighRiskFields(
        resolvedSentence,
        resolvedOutput
      );
      return {
        id,
        items: [item],
        label: term,
        needsPicture,
        resolvedOutput,
        resolvedSentence,
        presentedFields
      };
    });
    const complete = built.every(option => option.items.length > 0);
    const nextOptions = complete ? built : [];
    syncContrastCandidates(
      nextOptions.map(option => ({
        id: option.id,
        text: option.resolvedSentence,
        presentedFields: option.presentedFields
      }))
    );
    setOptions(nextOptions);
    setPickedIndex(null);
    setStatus('waiting');
    setNotice(
      complete
        ? '请 TA 本人点选，再点「就是这个」确认。'
        : `请说出${expected}。`
    );
  }

  function handleSelectOption(index) {
    const targetOption = options[index];
    if (!targetOption || confirmedActiveRef.current) return;
    invalidateVoice();
    setModeSession(curr =>
      curr
        ? reduceClarificationModeSession(curr, { type: 'CLEAR_MODE_FOCUS' })
        : curr
    );
    const currentGate = contrastGateRef.current;
    commitContrastGate(
      reduceExplicitConfirmation(currentGate, {
        type: 'FOCUS_CANDIDATE',
        turnId: currentGate.turnId,
        revision: currentGate.revision,
        eventId: nextContrastEventId('focus'),
        candidateId: targetOption.id
      })
    );
    setPickedIndex(index);
    setStatus('waiting');
    setNotice(`TA 指到了「${targetOption.label}」，请再点「就是这个」。`);
  }

  const pickedOption =
    pickedIndex !== null &&
    options[pickedIndex] &&
    contrastGate.focusedCandidateId === options[pickedIndex].id
      ? options[pickedIndex]
      : null;
  const focusedModeCandidate = !pickedOption
    ? getFocusedModeCandidate(modeSession)
    : null;
  const activePendingChoice = pickedOption || focusedModeCandidate;

  function handleConfirmYes() {
    if (lastSessionKeyRef.current !== sessionKey || !activePendingChoice || confirmedActiveRef.current) return;
    stopLocalAudioAndVoice();

    if (pickedOption) {
      // Gate partner contrast selection through persistent explicitConfirmationStateMachine
      // with cross-step revision/snapshotHash and high-risk field completeness checks.
      const currentGate = contrastGateRef.current;
      const confirmedGate = reduceExplicitConfirmation(currentGate, {
        type: 'EXPLICIT_CONFIRM',
        turnId: currentGate.turnId,
        revision: currentGate.revision,
        eventId: nextContrastEventId('confirm'),
        candidateId: pickedOption.id,
        confirmedAt: Date.now()
      });
      const gateResult = assertCanExecuteConfirmedOutput(confirmedGate, {
        ...(confirmedGate.confirmation || {}),
        trigger: 'explicit'
      });
      if (!gateResult.allowed) {
        setNotice(
          gateResult.reason === 'high_risk_fields_incomplete'
            ? '对比选项漏掉了原话中的否定、用药、数量或时间关键信息，请补全后再确认。'
            : '确认未通过安全核对，请重新点选后再试。'
        );
        return;
      }

      const baseItems =
        normalizedOriginal.length > 0 ? originalItems : derivedSentenceItems;
      const output =
        pickedOption.resolvedOutput ||
        (wholeSentence
          ? pickedOption.items
          : baseItems.map((item, index) =>
              index === stuckIndex ? pickedOption.items[0] : item
            ));
      const sentence =
        pickedOption.resolvedSentence ||
        (wholeSentence
          ? pickedOption.label
          : output
              .map(item => item?.label)
              .filter(Boolean)
              .join(' '));
      const target = {
        confirmationId: confirmationIdRef.current,
        sessionId: activeSessionIdRef.current,
        source,
        label: pickedOption.label,
        sentence,
        output,
        originalSentence: String(originalSentence || ''),
        originalItems,
        stuckIndices: wholeSentence ? [] : [stuckIndex],
        confirmationReceipt: confirmedGate.confirmation
      };
      if (onPatientConfirm?.(target) === false) {
        setNotice('确认未保存，请再点一次「就是这个」。');
        return;
      }
      commitContrastGate(confirmedGate);
      confirmedActiveRef.current = true;
      setConfirmedItem(target);
      setStatus('confirmed');
      setPartnerExpanded(false);
      setNotice('TA 本人已锁定确认，随时可点「用这句返回」或「改口」。');
      return;
    }

    // Mode candidate explicit confirmation gated by clarificationModes + explicitConfirmationStateMachine
    if (!modeSession || !focusedModeCandidate) return;
    const confirmedModeSession = reduceClarificationModeSession(modeSession, {
      type: 'EXPLICIT_CONFIRM_MODE',
      trigger: 'explicit',
      confirmedAt: Date.now()
    });
    const gateCheck = canExecuteClarificationConfirmation(
      confirmedModeSession,
      { trigger: 'explicit' }
    );
    if (!gateCheck.allowed) {
      setNotice('确认未通过安全核对，请重新点选后再试。');
      return;
    }

    const target = {
      confirmationId: confirmationIdRef.current,
      sessionId: activeSessionIdRef.current,
      source,
      label: focusedModeCandidate.label,
      sentence: focusedModeCandidate.sentence,
      output: [...focusedModeCandidate.output],
      originalSentence: String(originalSentence || ''),
      originalItems,
      stuckIndices: wholeSentence ? [] : [stuckIndex],
      explanationMode: confirmedModeSession.mode,
      confirmationReceipt: confirmedModeSession.lastConfirmReceipt
    };
    if (onPatientConfirm?.(target) === false) {
      setNotice('确认未保存，请再点一次「就是这个」。');
      return;
    }
    setModeSession(confirmedModeSession);
    confirmedActiveRef.current = true;
    setConfirmedItem(target);
    setStatus('confirmed');
    setPartnerExpanded(false);
    setNotice('TA 本人已锁定确认，随时可点「用这句返回」或「改口」。');
  }

  function handleRejectNo() {
    stopLocalAudioAndVoice();
    if (status === 'confirmed' || confirmedActiveRef.current) {
      revokeActiveConfirmation('rejected');
    }
    const currentGate = contrastGateRef.current;
    commitContrastGate(
      reduceExplicitConfirmation(currentGate, {
        type: 'REJECT_ALL',
        turnId: currentGate.turnId,
        revision: currentGate.revision,
        eventId: nextContrastEventId('reject-all')
      })
    );
    setModeSession(curr =>
      curr
        ? reduceClarificationModeSession(curr, { type: 'REJECT_EXPLANATION' })
        : curr
    );
    setPickedIndex(null);
    setOptions([]);
    setStatus('rejected');
    setConfirmedItem(null);
    setNotice('TA 标出「不对」，原句完整保留，绝不删除。');
  }

  function handleSwapOther() {
    stopLocalAudioAndVoice();
    if (status === 'confirmed' || confirmedActiveRef.current) {
      revokeActiveConfirmation('swap_other');
    }
    syncContrastCandidates([]);
    setModeSession(curr =>
      curr ? reduceClarificationModeSession(curr, { type: 'SWAP_OTHER' }) : curr
    );
    setPickedIndex(null);
    setOptions([]);
    setStatus('needOther');
    setConfirmedItem(null);
    setPartnerInput('');
    setNotice('请家属再说一组。');
  }

  function handleRepeat() {
    const optLabels = options.map(opt => opt.label);
    const speakContent = optLabels.length
      ? `是${optLabels.join('，还是')}？`
      : originalSentence ||
        effectiveOriginalItems.map(item => item.label).join(' ');
    if (speakContent && typeof onSpeak === 'function') {
      onSpeak(speakContent);
      setNotice(`正在再说一次：${speakContent}`);
    } else {
      setNotice('当前暂无可朗读内容，请直接看图或文字核对。');
    }
  }

  function handleOverturn() {
    stopLocalAudioAndVoice();
    revokeActiveConfirmation('overturn');
    setModeSession(curr =>
      curr
        ? reduceClarificationModeSession(curr, {
            type: 'OVERTURN_CONFIRMATION'
          })
        : curr
    );
    setStatus('waiting');
    setPickedIndex(null);
    setNotice('已改口撤回锁定与确认记录，可重新指选或换一组图卡。');
  }

  function handlePartnerVoice() {
    if (confirmedActiveRef.current) return;
    if (!speech?.isAvailable || !speech.startListening) {
      setNotice('可以在下面打字出图。');
      partnerInputRef.current?.focus();
      return;
    }
    if (speech.isListening) {
      speech.stopListening?.();
      return;
    }
    stopLocalAudioAndVoice();
    const capturedToken = sessionTokenRef.current;
    voiceOwnedRef.current = true;
    speech.startListening(
      finalText => {
        if (capturedToken !== sessionTokenRef.current || !isOpenRef.current)
          return false;
        voiceOwnedRef.current = false;
        const text = String(finalText || '').trim();
        if (!text) return undefined;
        setPartnerInput(text);
        handlePartnerGenerate(text);
        return undefined;
      },
      { language: 'zh-CN' }
    );
  }

  function handleToggleFlip() {
    if (!flipped && mainRef.current) {
      beforeFlipScrollRef.current = mainRef.current.scrollTop;
    }
    dragRef.current = null;
    suppressClickRef.current = false;
    const nextFlipped = !flipped;
    if (nextFlipped && (options.length > 0 || Boolean(modeSession))) {
      setPartnerExpanded(false);
    }
    setModeSession(curr =>
      curr
        ? reduceClarificationModeSession(curr, { type: 'TOGGLE_FLIP' })
        : curr
    );
    setFlipped(nextFlipped);
  }

  function handleWheel(event) {
    if (!flipped || !mainRef.current) return;
    const el = mainRef.current;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    if (maxScroll <= 2) return;
    event.preventDefault();
    el.scrollTop = Math.min(
      maxScroll,
      Math.max(0, el.scrollTop - event.deltaY)
    );
    syncFlipPager();
  }

  function handlePointerDown(event) {
    suppressClickRef.current = false;
    if (!flipped || !mainRef.current) return;
    if (mainRef.current.scrollHeight <= mainRef.current.clientHeight + 2)
      return;
    dragRef.current = {
      id: event.pointerId,
      startY: event.clientY,
      startScroll: mainRef.current.scrollTop,
      moved: false,
      captured: false
    };
  }

  function handlePointerMove(event) {
    const drag = dragRef.current;
    const el = mainRef.current;
    if (!drag || drag.id !== event.pointerId || !flipped || !el) {
      return;
    }
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) > 6) {
      drag.moved = true;
      if (
        !drag.captured &&
        typeof event.currentTarget?.setPointerCapture === 'function'
      ) {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.captured = true;
        } catch (_) {
          // Synthetic events without active pointers can skip capture safely.
        }
      }
    }
    if (drag.moved) {
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      el.scrollTop = Math.min(maxScroll, Math.max(0, drag.startScroll + dy));
      syncFlipPager();
    }
  }

  function handlePointerEnd(event) {
    const drag = dragRef.current;
    if (
      !drag ||
      (event && event.pointerId !== undefined && event.pointerId !== drag.id)
    ) {
      return;
    }
    if (
      drag.captured &&
      typeof event?.currentTarget?.releasePointerCapture === 'function'
    ) {
      try {
        event.currentTarget.releasePointerCapture(drag.id);
      } catch (_) {
        // Already released.
      }
    }
    suppressClickRef.current = drag.moved;
    dragRef.current = null;
  }

  function handleLostPointerCapture() {
    dragRef.current = null;
  }

  function handleMainClickCapture(event) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      event.preventDefault();
      event.stopPropagation();
    }
  }

  const stuckLabel = effectiveOriginalItems.find(
    item => item.sourceIndex === stuckIndex
  )?.label;
  const routeHint = wholeSentence
    ? '说两个完整的猜测'
    : `说 2–3 个词替换「${stuckLabel}」`;
  const promptExample = wholeSentence
    ? '想去洗手间，还是想回房间？'
    : '热水、温水还是冷水？';

  const partnerInputLength = Array.from(partnerInput.trim()).length;

  useEffect(() => {
    if (!open) return undefined;
    return attachExternalInputLifecycle({ onSafeSuspend: stopLocalAudioAndVoice });
  }, [open, stopLocalAudioAndVoice]);

  const handleDialogKeyDown = event =>
    handleDialogInput(event, {
      onBack: handleRequestClose,
      onReject: status !== 'confirmed' ? handleRejectNo : undefined,
      onStop: handleStopSpeech
    });

  if (!open) return null;

  return (
    <Dialog
      {...instantBoardDialog}
      fullScreen
      open={open}
      onClose={handleRequestClose}
      PaperProps={{
        className: 'DualClarification__paper',
        style: { backgroundColor: '#f4f7f6', opacity: 1 }
      }}
      aria-labelledby="dual-clarification-title"
      disableEscapeKeyDown
      onKeyDown={handleDialogKeyDown}
    >
      <div className="DualClarification__root">
        {/* Segment 0: Fixed 56px Topbar */}
        <header className="DualClarification__head">
          <button
            type="button"
            className="DualClarification__headBtn"
            onClick={handleRequestClose}
            aria-label="返回原页面"
          >
            <PatientVisualIcon kind="back" size={18} />
            <span>
              {status === 'confirmed' && (
                <span className="DualClarification__backDonePrefix">完成</span>
              )}
              返回
            </span>
          </button>
          <h2
            id="dual-clarification-title"
            className="DualClarification__title"
          >
            <PatientVisualIcon kind="clarify" size={24} />
            <span>一起澄清</span>
          </h2>
          <button
            type="button"
            className="DualClarification__headBtn DualClarification__stopBtn"
            data-testid="dual-clarify-stop-speech"
            aria-label="停止播报"
            style={{ minWidth: 48, minHeight: 48 }}
            onClick={handleStopSpeech}
          >
            <PatientVisualIcon kind="stop" size={18} />
            <span>停播</span>
          </button>
          <button
            type="button"
            className={`DualClarification__flipBtn${
              flipped ? ' is-active' : ''
            }`}
            aria-pressed={flipped}
            aria-label="面对面翻转患者视图"
            onClick={handleToggleFlip}
          >
            <PatientVisualIcon kind="flip" size={18} />
            <span>面对面</span>
          </button>
          {onEmergency && (
            <button
              type="button"
              className="DualClarification__headBtn ExpressImeTopBtn--sos"
              aria-label="紧急求助"
              onClick={onEmergency}
            >
              <PatientVisualIcon kind="sos" size={20} />
              <span>求助</span>
            </button>
          )}
        </header>

        {/* Safe Non-Occluding Status Banner (never overlaps topbar or bottom partner bar) */}
        {notice && (
          <div
            className="DualClarification__safeNotice"
            role="status"
            aria-live="polite"
          >
            <PatientVisualIcon
              kind={
                status === 'confirmed'
                  ? 'yes'
                  : status === 'rejected'
                  ? 'warn'
                  : 'info'
              }
              size={18}
            />
            <span>{notice}</span>
          </div>
        )}

        {/* Single Vertical Scroll Container (rotates as a whole in 180° mode; single scroll owner) */}
        <div
          ref={mainRef}
          className={`DualClarification__main${flipped ? ' is-flipped' : ''}`}
          data-flipped={flipped ? 'true' : 'false'}
          onScroll={syncFlipPager}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onLostPointerCapture={handleLostPointerCapture}
          onClickCapture={handleMainClickCapture}
        >
          {/* Segment 1: Original Sentence Picture Sequence (Locked, Tap to Mark "卡这里") */}
          <section
            className="DualClarification__section"
            aria-label="当前待澄清原句区"
          >
            <div className="DualClarification__secHead">
              <span className="DualClarification__secTitle">
                <PatientVisualIcon kind="lock" size={18} />
                <span>刚才那句 · 点哪张不对就标哪张</span>
              </span>
            </div>
            {normalizedOriginal.length > 0 ? (
              <div
                className="DualClarification__origCards"
                role="group"
                aria-label="原句大图卡序列"
              >
                {normalizedOriginal.map(item => {
                  const isStuck = stuckIndex === item.sourceIndex;
                  return (
                    <button
                      key={`${item.id}-${item.sourceIndex}`}
                      type="button"
                      aria-label={item.label}
                      className={`DualClarification__origCard${
                        isStuck ? ' is-stuck' : ''
                      }`}
                      aria-pressed={isStuck}
                      onClick={() =>
                        changeStuckTarget(
                          isStuck ? null : item.sourceIndex,
                          'mark_stuck'
                        )
                      }
                    >
                      {isStuck && (
                        <span className="DualClarification__stuckBadge">
                          <PatientVisualIcon kind="pin" size={13} />
                          <span>卡这里</span>
                        </span>
                      )}
                      {item.image ? (
                        <LocalSnapshotImage
                          src={item.image}
                          allowPackaged
                          className="DualClarification__cardImg"
                          fallback={
                            <PatientVisualIcon kind="textCard" size={38} />
                          }
                        />
                      ) : (
                        <PatientVisualIcon kind="textCard" size={38} />
                      )}
                      <span className="DualClarification__cardLabel">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : derivedSentenceItems.length > 0 ? (
              <div
                className="DualClarification__derivedSlots"
                role="group"
                aria-label="原句拆解片段选择"
              >
                {derivedSentenceItems.map(item => {
                  const isStuck = stuckIndex === item.sourceIndex;
                  const isNegSlot = isNegationSlotLabel(item.label);
                  return (
                    <button
                      key={`${item.id}-${item.sourceIndex}`}
                      type="button"
                      data-derived-slot={item.label}
                      className={`DualClarification__derivedSlotBtn${
                        isStuck ? ' is-stuck' : ''
                      }`}
                      aria-pressed={isStuck}
                      disabled={isNegSlot}
                      onClick={() =>
                        changeStuckTarget(
                          isStuck ? null : item.sourceIndex,
                          'mark_stuck'
                        )
                      }
                    >
                      {isStuck ? `卡这里：${item.label}` : item.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="DualClarification__emptyHint">
                <PatientVisualIcon kind="info" size={24} />
                <span>家属可说两个完整的猜测，请 TA 本人选择</span>
              </div>
            )}
            {stuckLabel && (
              <div
                className="DualClarification__stuckBar"
                role="status"
                aria-live="polite"
              >
                <PatientVisualIcon kind="pin" size={18} />
                <span>TA 标出卡在这里：{stuckLabel}</span>
              </div>
            )}
            {normalizedOriginal.length > 0 && (
              <button
                type="button"
                className="DualClarification__wholeBtn"
                aria-pressed={wholeSentence}
                onClick={() => changeStuckTarget(null, 'whole_sentence')}
              >
                <PatientVisualIcon kind="swap" size={20} />
                <span>整句不对</span>
              </button>
            )}
          </section>

          {/* Segment 2: Patient Main Pointing & Confirmation Zone */}
          <section
            className="DualClarification__section DualClarification__section--patient"
            ref={patientSectionRef}
            aria-label="患者主指认确认区"
          >
            <div className="DualClarification__secHead">
              <span className="DualClarification__secTitle DualClarification__secTitle--patient">
                <PatientVisualIcon kind="clarify" size={18} />
                <span>请 TA 本人点选确认</span>
              </span>
              <span
                className={`DualClarification__statusPill DualClarification__statusPill--${status}`}
                role="status"
                aria-live="polite"
              >
                <PatientVisualIcon
                  kind={
                    status === 'confirmed'
                      ? 'yes'
                      : status === 'rejected'
                      ? 'warn'
                      : status === 'needOther'
                      ? 'swap'
                      : 'info'
                  }
                  size={15}
                />
                <span>
                  {status === 'confirmed'
                    ? 'TA 已锁定确认'
                    : status === 'rejected'
                    ? 'TA 标出不对'
                    : status === 'needOther'
                    ? '请家属换一组'
                    : activePendingChoice
                    ? `已指「${activePendingChoice.label}」· 点「就是这个」确认`
                    : '先点 1 张图卡，再点确认'}
                </span>
              </span>
            </div>

            {!wholeSentence && modeSession && (
              <ExplanationModeSwitcher
                session={modeSession}
                disabled={status === 'confirmed'}
                onSwitchMode={handleSwitchExplanationMode}
                onFocusCandidate={handleFocusModeCandidate}
                onSelectCalendarPart={handleSelectCalendarPart}
                onChangeStuckIndex={changeStuckTarget}
                onStillUnclear={handleStillUnclear}
              />
            )}

            {/* 2–3 Real Contrast Picture Cards (no fake "换一个" filler card) */}
            {options.length > 0 ? (
              <div
                className={`DualClarification__contrastGrid${
                  options.length === 2 ? ' is-two' : ''
                }`}
                role="group"
                aria-label={wholeSentence ? '整句图序选项' : '对比大图选项'}
              >
                {options.map((opt, idx) => {
                  const picked = pickedIndex === idx;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`DualClarification__optCard${
                        picked ? ' is-picked' : ''
                      }${opt.needsPicture ? ' is-pending-picture' : ''}`}
                      aria-pressed={picked}
                      aria-label={opt.label}
                      disabled={status === 'confirmed'}
                      onClick={() => handleSelectOption(idx)}
                    >
                      {picked && (
                        <span
                          className="DualClarification__optTag"
                          aria-hidden="true"
                        >
                          <PatientVisualIcon kind="yes" size={14} />
                        </span>
                      )}
                      {wholeSentence ? (
                        <span className="DualClarification__sequence">
                          {opt.items.map((item, index) => (
                            <span
                              key={index}
                              className="DualClarification__sequenceItem"
                            >
                              <ClarificationCardPicture
                                item={item}
                                className="DualClarification__sequenceImg"
                              />
                              <span>{item.label}</span>
                            </span>
                          ))}
                        </span>
                      ) : (
                        <ClarificationCardPicture
                          item={opt.items[0]}
                          className="DualClarification__optImg"
                        />
                      )}
                      <span>{opt.label}</span>
                      {opt.needsPicture && (
                        <span className="DualClarification__pendingPicBadge">
                          <PatientVisualIcon kind="warn" size={12} />
                          <span>待补图</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="DualClarification__emptyHint">
                <PatientVisualIcon kind="info" size={24} />
                <span>家属说或输入后，TA 可以在这里看图选择</span>
              </div>
            )}

            {/* Locked Confirmation Banner + Explicit Overturn Button */}
            {status === 'confirmed' && confirmedItem && (
              <div
                ref={confirmedBoxRef}
                className="DualClarification__confirmedBox"
                data-testid="dual-clarify-confirmed"
              >
                <div className="DualClarification__confirmedTop">
                  <PatientVisualIcon kind="yes" size={36} />
                  <div>
                    <strong>TA 本人已确认：{confirmedItem.sentence}</strong>
                    <small>点「改口」可撤回确认</small>
                  </div>
                </div>
                <div
                  className="DualClarification__sequence"
                  aria-label="确认后的图卡序列"
                >
                  {confirmedItem.output
                    .filter(item => item?.label)
                    .map((item, index) => (
                      <span
                        key={index}
                        className="DualClarification__sequenceItem"
                      >
                        <ClarificationCardPicture
                          item={item}
                          className="DualClarification__sequenceImg"
                        />
                        <span>{item.label}</span>
                      </span>
                    ))}
                </div>
                <div className="DualClarification__confirmedActs">
                  <button
                    type="button"
                    className="DualClarification__returnConfirmBtn"
                    onClick={handleRequestClose}
                  >
                    <PatientVisualIcon kind="yes" size={20} />
                    <span>用这句返回</span>
                  </button>
                  <button
                    type="button"
                    className="DualClarification__speakBtn"
                    onClick={() =>
                      onSpeak?.(
                        confirmedItem.stuckIndices.length
                          ? confirmedItem.output
                              .map(item => item?.vocalization || item?.label)
                              .filter(Boolean)
                              .join(' ')
                          : confirmedItem.sentence
                      )
                    }
                  >
                    <PatientVisualIcon kind="speak" size={20} />
                    <span>朗读确认</span>
                  </button>
                  <button
                    type="button"
                    className="DualClarification__overturnBtn"
                    ref={overturnRef}
                    aria-label="改口重来"
                    onClick={handleOverturn}
                  >
                    <PatientVisualIcon kind="overturn" size={20} />
                    <span>改口</span>
                  </button>
                </div>
              </div>
            )}

            {/* Four Big-Icon Patient Confirmation Keys */}
            <div
              className="DualClarification__fourKeys"
              ref={confirmationKeysRef}
              role="group"
              aria-label="患者确认四键"
            >
              <button
                type="button"
                className="DualClarification__keyBtn DualClarification__keyBtn--yes"
                disabled={status === 'confirmed' || !activePendingChoice}
                aria-label={
                  activePendingChoice
                    ? `就是这个：${activePendingChoice.label}`
                    : '就是这个（请先选图卡）'
                }
                onClick={handleConfirmYes}
              >
                <PatientVisualIcon kind="yes" size={26} />
                <span>就是这个</span>
              </button>
              <button
                type="button"
                className="DualClarification__keyBtn DualClarification__keyBtn--no"
                disabled={status === 'confirmed'}
                onClick={handleRejectNo}
              >
                <PatientVisualIcon kind="no" size={26} />
                <span>不对</span>
              </button>
              <button
                type="button"
                className="DualClarification__keyBtn DualClarification__keyBtn--other"
                disabled={status === 'confirmed'}
                onClick={handleSwapOther}
              >
                <PatientVisualIcon kind="swap" size={26} />
                <span>换别的</span>
              </button>
              <button
                type="button"
                className="DualClarification__keyBtn DualClarification__keyBtn--repeat"
                onClick={handleRepeat}
              >
                <PatientVisualIcon kind="repeat" size={26} />
                <span>再说一次</span>
              </button>
            </div>

            {/* Pure Visual Gesture Legend (non-button styling to prevent mis-taps) */}
            <div
              className="DualClarification__gestureStrip"
              aria-label="手势示意：点头、摇头、指一指"
            >
              <span className="DualClarification__gestureChip">
                <PatientVisualIcon kind="gestureNod" size={18} />
                <span>点头=是</span>
              </span>
              <span className="DualClarification__gestureChip">
                <PatientVisualIcon kind="gestureShake" size={18} />
                <span>摇头=不对</span>
              </span>
              <span className="DualClarification__gestureChip">
                <PatientVisualIcon kind="gesturePoint" size={18} />
                <span>指一指=选图</span>
              </span>
            </div>
          </section>
        </div>

        {/* External Flip Pager: sits OUTSIDE scroll container so toggling never changes scrollHeight */}
        {flipped && showFlipPager && (
          <div
            className="DualClarification__flipPager DualClarification__flipPager--external"
            role="group"
            aria-label="面对面翻页辅助"
          >
            <button
              type="button"
              className="DualClarification__pagerBtn"
              disabled={!canPageUp}
              onClick={() => {
                if (!mainRef.current) return;
                mainRef.current.scrollTop = Math.max(
                  0,
                  mainRef.current.scrollTop -
                    Math.max(48, mainRef.current.clientHeight - 48)
                );
                syncFlipPager();
              }}
            >
              <PatientVisualIcon kind="chevronUp" size={18} />
              <span>看上面</span>
            </button>
            <button
              type="button"
              className="DualClarification__pagerBtn"
              disabled={!canPageDown}
              onClick={() => {
                if (!mainRef.current) return;
                const maxScroll = Math.max(
                  0,
                  mainRef.current.scrollHeight - mainRef.current.clientHeight
                );
                mainRef.current.scrollTop = Math.min(
                  maxScroll,
                  mainRef.current.scrollTop +
                    Math.max(48, mainRef.current.clientHeight - 48)
                );
                syncFlipPager();
              }}
            >
              <PatientVisualIcon kind="chevronDown" size={18} />
              <span>看下面</span>
            </button>
          </div>
        )}

        {/* Segment 3: Compact Bottom Caregiver Assist Area (zero canned phrases, zero patient keyboard) */}
        <footer
          className={`DualClarification__partnerBar${
            shouldCollapsePartner ? ' is-collapsed' : ''
          }`}
          data-collapsed={shouldCollapsePartner ? 'true' : 'false'}
          aria-label="家属协助出对比图区"
        >
          {shouldCollapsePartner && (
            <div className="DualClarification__partnerCollapsedRow">
              <button
                type="button"
                className="DualClarification__partnerToggleBtn"
                aria-expanded="false"
                onClick={() => setPartnerExpanded(true)}
              >
                <PatientVisualIcon kind="clarify" size={18} />
                <span>
                  {status === 'confirmed'
                    ? '展开家属区'
                    : '家属换一组 / 输入'}
                </span>
              </button>
            </div>
          )}
          <div
            className="DualClarification__partnerBody"
            hidden={shouldCollapsePartner}
          >
            <div className="DualClarification__partnerHead">
              <PatientVisualIcon kind="clarify" size={16} />
              <span>家属协助 · {routeHint}</span>
              {partnerInputLength > MAX_CLARIFY_INPUT_LENGTH && (
                <span
                  className="DualClarification__partnerLimitWarn"
                  data-testid="dual-clarify-char-count"
                >
                  {partnerInputLength} / {MAX_CLARIFY_INPUT_LENGTH}
                </span>
              )}
              {canAutoCollapsePartner && (
                <button
                  type="button"
                  className="DualClarification__partnerCollapseBtn"
                  aria-expanded="true"
                  onClick={() => setPartnerExpanded(false)}
                >
                  <PatientVisualIcon kind="chevronDown" size={16} />
                  <span>收起</span>
                </button>
              )}
            </div>
            <button
              type="button"
              className={`DualClarification__partnerMic${
                speech?.isListening ? ' is-listening' : ''
              }`}
              onClick={handlePartnerVoice}
              disabled={status === 'confirmed'}
            >
              <PatientVisualIcon
                kind={speech?.isListening ? 'stop' : 'mic'}
                size={30}
              />
              <span>
                {speech?.isListening ? '正在听 · 停止' : '按一下，对着说'}
              </span>
            </button>
            {speech?.error && (
              <span role="status">语音暂不可用，可以在下面打字出图。</span>
            )}
            <div className="DualClarification__partnerRow">
              <input
                ref={partnerInputRef}
                type="text"
                className="DualClarification__partnerInput"
                value={partnerInput}
                placeholder={promptExample}
                disabled={status === 'confirmed'}
                aria-label={routeHint}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  isComposingRef.current = false;
                }}
                onChange={event => {
                  invalidateVoice();
                  if (
                    options.length > 0 ||
                    pickedIndex !== null ||
                    contrastGateRef.current.candidates.length > 0
                  ) {
                    syncContrastCandidates([]);
                  }
                  setPartnerInput(event.target.value);
                  setOptions([]);
                  setPickedIndex(null);
                }}
                onKeyDown={event => {
                  if (
                    event.key === 'Enter' &&
                    !isComposingRef.current &&
                    !event.nativeEvent?.isComposing &&
                    event.keyCode !== 229
                  ) {
                    event.preventDefault();
                    handlePartnerGenerate();
                  }
                }}
              />
              <button
                type="button"
                className="DualClarification__partnerSend"
                disabled={status === 'confirmed'}
                onClick={() => handlePartnerGenerate()}
              >
                <PatientVisualIcon kind="cardsPair" size={18} />
                <span>出图</span>
              </button>
            </div>
          </div>
        </footer>
      </div>
    </Dialog>
  );
}

DualClarificationDialog.propTypes = {
  open: PropTypes.bool,
  sessionId: PropTypes.string,
  source: PropTypes.string,
  originalItems: PropTypes.arrayOf(PropTypes.object),
  originalSentence: PropTypes.string,
  initialStuckIndices: PropTypes.arrayOf(PropTypes.number),
  initialExplanationMode: PropTypes.string,
  boards: PropTypes.arrayOf(PropTypes.object),
  personalImagePreferences: PropTypes.arrayOf(PropTypes.object),
  identity: PropTypes.shape({
    patientId: PropTypes.string,
    workspaceId: PropTypes.string
  }),
  intl: PropTypes.object,
  speech: PropTypes.object,
  onSpeak: PropTypes.func,
  onCancelSpeech: PropTypes.func,
  onPatientConfirm: PropTypes.func,
  onPatientOverturn: PropTypes.func,
  onRecordStuckWord: PropTypes.func,
  onEmergency: PropTypes.func,
  onClose: PropTypes.func.isRequired
};

DualClarificationDialog.defaultProps = {
  open: false,
  sessionId: '',
  source: 'express',
  originalItems: [],
  originalSentence: '',
  initialStuckIndices: [],
  initialExplanationMode: EXPLANATION_MODE_IDS.sequenceStrip,
  boards: [],
  personalImagePreferences: [],
  identity: null,
  intl: null,
  speech: null,
  onSpeak: null,
  onCancelSpeech: null,
  onPatientConfirm: null,
  onPatientOverturn: null,
  onRecordStuckWord: null
};
