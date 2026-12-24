import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import {
  buildCommunicationTileCatalog,
  matchTextToCommunicationTiles
} from '../../../common/communicationSupport/symbolMatching';
import { isReceiverPunctuation } from '../../../common/communicationSupport/receiverContract';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import PatientVisualIcon from './PatientVisualIcons';

export const MAX_CLARIFY_INPUT_LENGTH = 80;

const EXPLICIT_CONTRAST_SEPARATOR_RE = /\s*(?:还是|或者说|或者|或|vs|VS|\/|／|、|,|，|；|;|\|)\s*/;
const NEGATION_OR_QUALIFIER_RE = /(?:不要|不想|不能|不是|没有|没|别|不|唔|冇|非|无|[零一二两三四五六七八九十百千0-9]+[个杯块片碗口次只张瓶份双])/u;

let fallbackSessionCounter = 0;

function stripLeadingQuestionFrame(part) {
  const trimmed = String(part || '').trim();
  if (!trimmed) return '';
  // Preserve negation/qualifier prefixes instead of stripping meaning.
  if (trimmed.length > 2 && /^(?:你是|你要|你想)/.test(trimmed)) {
    return trimmed.replace(/^(?:你是|你要|你想)/, '').trim();
  }
  return trimmed;
}

export function parsePartnerContrastTerms(raw) {
  const rawText = String(raw || '').trim();
  if (!rawText) {
    return { error: 'empty', terms: [] };
  }
  if (Array.from(rawText).length > MAX_CLARIFY_INPUT_LENGTH) {
    return { error: 'too_long', terms: [] };
  }

  const cleaned = rawText
    .replace(/[？?！!。]+/g, ' ')
    .trim()
    .replace(/[吗呢吧]+$/g, '')
    .trim();
  if (!cleaned) {
    return { error: 'empty', terms: [] };
  }

  // Prefer explicit contrast separators so spaces inside a single phrase are not torn apart.
  let rawParts = cleaned
    .split(EXPLICIT_CONTRAST_SEPARATOR_RE)
    .map(stripLeadingQuestionFrame)
    .filter(Boolean);

  if (rawParts.length <= 1 && /\s+/.test(cleaned)) {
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
  if (unique.length > 3) {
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
    return { image: direct.tile.image, label: cleanTerm, needsPicture: false };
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
      !meaningful[0].tile.textOnly &&
      meaningful[0].tile.tile?.image
    ) {
      return {
        image: meaningful[0].tile.tile.image,
        label: cleanTerm,
        needsPicture: false
      };
    }
  } catch (_) {
    // Fallback to explicit text-card + pending-picture badge below.
  }
  return { image: '', label: cleanTerm, needsPicture: true };
}

export default function DualClarificationDialog({
  open,
  sessionId,
  source = 'express',
  originalItems,
  originalSentence,
  initialStuckIndices,
  boards,
  intl,
  speech,
  onSpeak,
  onCancelSpeech,
  onPatientConfirm,
  onPatientOverturn,
  onEmergency,
  onClose
}) {
  const [flipped, setFlipped] = useState(false);
  const [stuckIndices, setStuckIndices] = useState([]);
  const [partnerInput, setPartnerInput] = useState('');
  const [options, setOptions] = useState([]);
  const [pickedIndex, setPickedIndex] = useState(null);
  const [status, setStatus] = useState('waiting');
  const [confirmedItem, setConfirmedItem] = useState(null);
  const [notice, setNotice] = useState('');
  const [showFlipPager, setShowFlipPager] = useState(false);
  const [canPageUp, setCanPageUp] = useState(false);
  const [canPageDown, setCanPageDown] = useState(false);

  const mainRef = useRef(null);
  const patientSectionRef = useRef(null);
  const confirmationKeysRef = useRef(null);
  const beforeFlipScrollRef = useRef(null);
  const partnerInputRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const isComposingRef = useRef(false);
  const sessionTokenRef = useRef(0);
  const activeSessionIdRef = useRef('');
  const confirmationIdRef = useRef('');
  const confirmedActiveRef = useRef(false);
  const voiceOwnedRef = useRef(false);
  const isOpenRef = useRef(false);
  const lastSessionKeyRef = useRef(null);

  const catalog = useMemo(
    () => buildCommunicationTileCatalog(boards || [], intl),
    [boards, intl]
  );

  // Preserve original sourceIndex before filtering empty labels so preMarked never drifts.
  const normalizedOriginal = useMemo(
    () =>
      (Array.isArray(originalItems) ? originalItems : [])
        .map((item, idx) => ({
          sourceIndex: idx,
          id: item?.id || `orig-${idx}`,
          label: String(item?.label || '').trim(),
          image: item?.textOnly ? '' : item?.image || ''
        }))
        .filter(item => item.label),
    [originalItems]
  );

  const stopLocalAudioAndVoice = useCallback(() => {
    sessionTokenRef.current += 1;
    if (typeof onCancelSpeech === 'function') {
      onCancelSpeech();
    }
    if (voiceOwnedRef.current || speech?.isListening) {
      if (typeof speech?.abortListening === 'function') {
        speech.abortListening();
      } else if (typeof speech?.stopListening === 'function') {
        speech.stopListening();
      }
      voiceOwnedRef.current = false;
    }
  }, [onCancelSpeech, speech]);

  useEffect(() => {
    isOpenRef.current = Boolean(open);
    if (!open) {
      if (lastSessionKeyRef.current !== null) {
        stopLocalAudioAndVoice();
        lastSessionKeyRef.current = null;
      }
      return;
    }
    const nextSessionKey = sessionId || '__opened__';
    if (lastSessionKeyRef.current === nextSessionKey) {
      return;
    }
    lastSessionKeyRef.current = nextSessionKey;
    sessionTokenRef.current += 1;
    const resolvedSessionId =
      sessionId || `session-${++fallbackSessionCounter}`;
    activeSessionIdRef.current = resolvedSessionId;
    confirmationIdRef.current = `dual-clarify-${resolvedSessionId}`;
    confirmedActiveRef.current = false;
    voiceOwnedRef.current = false;
    isComposingRef.current = false;

    setFlipped(false);
    const validSourceIndices = new Set(
      normalizedOriginal.map(item => item.sourceIndex)
    );
    const validStuck = (Array.isArray(initialStuckIndices)
      ? initialStuckIndices
      : []
    ).filter(idx => validSourceIndices.has(idx));
    setStuckIndices(validStuck);
    setPartnerInput('');
    setOptions([]);
    setPickedIndex(null);
    setStatus('waiting');
    setConfirmedItem(null);
    setNotice('');
    beforeFlipScrollRef.current = null;
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [open, sessionId, initialStuckIndices, normalizedOriginal, stopLocalAudioAndVoice]);

  useEffect(() => {
    return () => {
      isOpenRef.current = false;
      sessionTokenRef.current += 1;
      if (voiceOwnedRef.current) {
        if (typeof speech?.abortListening === 'function') {
          speech.abortListening();
        } else if (typeof speech?.stopListening === 'function') {
          speech.stopListening();
        }
        voiceOwnedRef.current = false;
      }
    };
  }, [speech]);

  const syncFlipPager = useCallback(() => {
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
  }, [flipped]);

  useEffect(() => {
    if (!open || !flipped) return undefined;
    let frame;
    const schedulePagerUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(syncFlipPager);
    };
    const el = mainRef.current;
    const observer = el && typeof ResizeObserver === 'function'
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
  }, [open, flipped, options.length, stuckIndices.length, status, notice, syncFlipPager]);

  useLayoutEffect(() => {
    const main = mainRef.current;
    const patientSection = patientSectionRef.current;
    const keys = confirmationKeysRef.current;
    if (!open || !main || !patientSection || !keys) return;
    if (flipped) {
      // Both offsets use the scroll container and are independent of its rotation.
      main.scrollTop = Math.max(
        0,
        patientSection.offsetTop - 8,
        keys.offsetTop + keys.offsetHeight - main.clientHeight + 8
      );
    } else if (beforeFlipScrollRef.current !== null) {
      main.scrollTop = beforeFlipScrollRef.current;
      beforeFlipScrollRef.current = null;
    }
  }, [open, flipped, showFlipPager]);

  function revokeActiveConfirmation(reason) {
    if (!confirmedActiveRef.current && status !== 'confirmed' && !confirmedItem) {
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

  function handleRequestClose() {
    stopLocalAudioAndVoice();
    onClose?.();
  }

  function handleToggleStuck(sourceIndex) {
    setStuckIndices(current => {
      const exists = current.includes(sourceIndex);
      const next = exists
        ? current.filter(val => val !== sourceIndex)
        : [...current, sourceIndex];
      const target = normalizedOriginal.find(
        item => item.sourceIndex === sourceIndex
      );
      const label = target?.label || '';
      setNotice(
        exists
          ? `已取消标记「${label}」`
          : `已标出卡在这里：「${label}」（原句保留）`
      );
      return next;
    });
    if (status === 'confirmed' || confirmedActiveRef.current) {
      revokeActiveConfirmation('mark_stuck');
      setStatus('waiting');
    }
  }

  function handlePartnerGenerate(rawText) {
    const candidateText = rawText !== undefined ? rawText : partnerInput;
    const parsed = parsePartnerContrastTerms(candidateText);
    if (parsed.error === 'too_long') {
      setNotice(
        `输入太长（最多 ${MAX_CLARIFY_INPUT_LENGTH} 字），请精简为 2 到 3 个对比词，原文已保留。`
      );
      return;
    }
    if (parsed.error === 'too_many') {
      setNotice('一次最多放 3 个对比选项，请精简后再出图（原文已保留）。');
      return;
    }
    if (parsed.error || parsed.terms.length < 2) {
      setNotice('请输入 2 到 3 个不同的对比词，例如「热水 还是 温水」。');
      return;
    }

    if (status === 'confirmed' || confirmedActiveRef.current) {
      revokeActiveConfirmation('regenerate_options');
    }

    const built = parsed.terms.map((term, idx) => {
      const visual = resolveOptionVisual(term, boards, intl, catalog);
      return {
        id: `cl-opt-${idx}-${term}`,
        label: visual.label,
        image: visual.image,
        needsPicture: Boolean(visual.needsPicture),
        isOther: false
      };
    });
    setOptions(built);
    setPickedIndex(null);
    setStatus('waiting');
    setConfirmedItem(null);
    setNotice(
      built.some(item => item.needsPicture)
        ? '已出对比选项（部分语义暂为待补图文字卡），请由 TA 本人指选并点「就是这个」确认。'
        : '已出对比大图，请由 TA 本人指选并点「就是这个」确认。'
    );
  }

  function handleSelectOption(index) {
    const opt = options[index];
    if (!opt || opt.isOther) return;
    if (status === 'confirmed' || confirmedActiveRef.current) {
      revokeActiveConfirmation('reselect_option');
    }
    // Selecting a card ONLY stages the choice; patient must tap "就是这个" to lock confirmation.
    setPickedIndex(index);
    setStatus('waiting');
    setConfirmedItem(null);
    setNotice(`TA 指到了「${opt.label}」，请再点绿色「就是这个」锁定确认。`);
  }

  const pickedOption =
    pickedIndex !== null && options[pickedIndex] && !options[pickedIndex].isOther
      ? options[pickedIndex]
      : null;

  function handleConfirmYes() {
    if (!pickedOption) {
      setNotice('请先让 TA 点选上方 1 张对比图卡，再点绿色「就是这个」确认。');
      return;
    }
    const target = {
      confirmationId: confirmationIdRef.current,
      sessionId: activeSessionIdRef.current,
      source,
      label: pickedOption.label,
      image: pickedOption.image,
      pickedItem: {
        id: pickedOption.id,
        label: pickedOption.label,
        image: pickedOption.image,
        textOnly: !pickedOption.image
      },
      originalSentence: String(originalSentence || ''),
      originalItems: normalizedOriginal.map(item => ({
        id: item.id,
        label: item.label,
        image: item.image,
        textOnly: !item.image
      })),
      stuckIndices: stuckIndices.slice()
    };
    confirmedActiveRef.current = true;
    setConfirmedItem(target);
    setStatus('confirmed');
    setNotice(`TA 本人已锁定确认：「${target.label}」（随时可点「改口」）`);
    if (typeof onPatientConfirm === 'function') {
      onPatientConfirm(target);
    }
  }

  function handleRejectNo() {
    if (typeof onCancelSpeech === 'function') onCancelSpeech();
    if (status === 'confirmed' || confirmedActiveRef.current) {
      revokeActiveConfirmation('rejected');
    }
    setPickedIndex(null);
    setStatus('rejected');
    setConfirmedItem(null);
    setNotice('TA 标出「不对」，原句完整保留，绝不删除。');
  }

  function handleSwapOther() {
    if (typeof onCancelSpeech === 'function') onCancelSpeech();
    if (status === 'confirmed' || confirmedActiveRef.current) {
      revokeActiveConfirmation('swap_other');
    }
    setPickedIndex(null);
    setOptions([]);
    setStatus('needOther');
    setConfirmedItem(null);
    setNotice('已清空当前对比图，请家属换一组二选一。');
    partnerInputRef.current?.focus();
  }

  function handleRepeat() {
    const optLabels = options
      .filter(opt => !opt.isOther)
      .map(opt => opt.label);
    const speakContent = optLabels.length
      ? `是${optLabels.join('，还是')}？`
      : originalSentence ||
        normalizedOriginal.map(item => item.label).join(' ');
    if (speakContent && typeof onSpeak === 'function') {
      onSpeak(speakContent);
      setNotice(`正在再说一次：${speakContent}`);
    } else {
      setNotice('当前暂无可朗读内容，请先输入对比词。');
    }
  }

  function handleOverturn() {
    if (typeof onCancelSpeech === 'function') onCancelSpeech();
    revokeActiveConfirmation('overturn');
    setStatus('waiting');
    setConfirmedItem(null);
    setNotice('已改口撤回锁定与确认记录，可重新指选或换一组图卡。');
  }

  function handlePartnerVoice() {
    if (!speech || !speech.isAvailable) {
      setNotice('当前环境暂不支持语音输入，请直接打字输入对比词。');
      partnerInputRef.current?.focus();
      return;
    }
    if (speech.isListening) {
      voiceOwnedRef.current = false;
      speech.stopListening?.();
      return;
    }
    const capturedToken = sessionTokenRef.current;
    voiceOwnedRef.current = true;
    speech.startListening?.(
      finalText => {
        voiceOwnedRef.current = false;
        if (capturedToken !== sessionTokenRef.current || !isOpenRef.current) {
          return false;
        }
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
    setFlipped(!flipped);
  }

  function handleWheel(event) {
    if (!flipped || !mainRef.current) return;
    const el = mainRef.current;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    if (maxScroll <= 2) return;
    event.preventDefault();
    el.scrollTop = Math.min(maxScroll, Math.max(0, el.scrollTop - event.deltaY));
    syncFlipPager();
  }

  function handlePointerDown(event) {
    suppressClickRef.current = false;
    if (!flipped || !mainRef.current) return;
    if (mainRef.current.scrollHeight <= mainRef.current.clientHeight + 2) return;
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
      if (!drag.captured && typeof event.currentTarget?.setPointerCapture === 'function') {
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
    if (!drag || (event && event.pointerId !== undefined && event.pointerId !== drag.id)) {
      return;
    }
    if (drag.captured && typeof event?.currentTarget?.releasePointerCapture === 'function') {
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

  const stuckLabels = stuckIndices
    .map(idx => normalizedOriginal.find(item => item.sourceIndex === idx)?.label)
    .filter(Boolean);

  const partnerInputLength = Array.from(partnerInput.trim()).length;

  if (!open) return null;

  return (
    <Dialog
      fullScreen
      open={open}
      onClose={handleRequestClose}
      PaperProps={{
        className: 'DualClarification__paper',
        style: { backgroundColor: '#f4f7f6', opacity: 1 }
      }}
      aria-labelledby="dual-clarification-title"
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
            <span>返回</span>
          </button>
          <h2 id="dual-clarification-title" className="DualClarification__title">
            <PatientVisualIcon kind="clarify" size={24} />
            <span>一起澄清</span>
          </h2>
          <button
            type="button"
            className={`DualClarification__flipBtn${flipped ? ' is-active' : ''}`}
            aria-pressed={flipped}
            aria-label="面对面翻转患者视图"
            onClick={handleToggleFlip}
          >
            <PatientVisualIcon kind="flip" size={18} />
            <span>面对面</span>
          </button>
          {onEmergency && (
            <button type="button" className="DualClarification__headBtn ExpressImeTopBtn--sos"
              aria-label="紧急求助" onClick={onEmergency}>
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
                role="list"
                aria-label="原句大图卡序列"
              >
                {normalizedOriginal.map(item => {
                  const isStuck = stuckIndices.includes(item.sourceIndex);
                  return (
                    <button
                      key={`${item.id}-${item.sourceIndex}`}
                      type="button"
                      role="listitem"
                      className={`DualClarification__origCard${
                        isStuck ? ' is-stuck' : ''
                      }`}
                      aria-pressed={isStuck}
                      onClick={() => handleToggleStuck(item.sourceIndex)}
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
                          fallback={<PatientVisualIcon kind="textCard" size={38} />}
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
            ) : (
              <div className="DualClarification__emptyHint">
                <PatientVisualIcon kind="info" size={24} />
                <span>当前未选原句，家属可在底部输入 2 个词出对比大图</span>
              </div>
            )}
            {stuckLabels.length > 0 && (
              <div
                className="DualClarification__stuckBar"
                role="status"
                aria-live="polite"
              >
                <PatientVisualIcon kind="pin" size={18} />
                <span>TA 标出卡在这里：{stuckLabels.join('、')}</span>
              </div>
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
                    : pickedOption
                    ? `已指「${pickedOption.label}」· 点「就是这个」确认`
                    : '先点 1 张图卡，再点确认'}
                </span>
              </span>
            </div>

            {/* Locked Confirmation Banner + Explicit Overturn Button */}
            {status === 'confirmed' && confirmedItem && (
              <div
                className="DualClarification__confirmedBox"
                data-testid="dual-clarify-confirmed"
              >
                <div className="DualClarification__confirmedTop">
                  {confirmedItem.image ? (
                    <LocalSnapshotImage
                      src={confirmedItem.image}
                      allowPackaged
                      className="DualClarification__confirmedImg"
                      fallback={<PatientVisualIcon kind="yes" size={40} />}
                    />
                  ) : (
                    <PatientVisualIcon kind="yes" size={40} />
                  )}
                  <div>
                    <strong>TA 本人已确认：{confirmedItem.label}</strong>
                    <small>原句已完整保留；随时可点右侧「改口」推翻重来</small>
                  </div>
                </div>
                <div className="DualClarification__confirmedActs">
                  <button
                    type="button"
                    className="DualClarification__speakBtn"
                    onClick={() => onSpeak?.(confirmedItem.label)}
                  >
                    <PatientVisualIcon kind="speak" size={20} />
                    <span>朗读确认</span>
                  </button>
                  <button
                    type="button"
                    className="DualClarification__overturnBtn"
                    aria-label="改口重来"
                    onClick={handleOverturn}
                  >
                    <PatientVisualIcon kind="overturn" size={20} />
                    <span>改口</span>
                  </button>
                </div>
              </div>
            )}

            {/* 2–3 Real Contrast Picture Cards (no fake "换一个" filler card) */}
            {options.length > 0 ? (
              <div
                className={`DualClarification__contrastGrid${
                  options.length === 2 ? ' is-two' : ''
                }`}
                role="group"
                aria-label="对比大图选项"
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
                      {opt.image ? (
                        <LocalSnapshotImage
                          src={opt.image}
                          allowPackaged
                          className="DualClarification__optImg"
                          fallback={<PatientVisualIcon kind="textCard" size={40} />}
                        />
                      ) : (
                        <PatientVisualIcon kind="textCard" size={40} />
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
                <span>家属在底部说或输「A 还是 B」，这里立即出 2–3 张大图给 TA 选</span>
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
                disabled={status === 'confirmed' || !pickedOption}
                aria-label={
                  pickedOption
                    ? `就是这个：${pickedOption.label}`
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
                onClick={handleRejectNo}
              >
                <PatientVisualIcon kind="no" size={26} />
                <span>不对</span>
              </button>
              <button
                type="button"
                className="DualClarification__keyBtn DualClarification__keyBtn--other"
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
                  mainRef.current.scrollTop - 180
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
                  mainRef.current.scrollTop + 180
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
          className="DualClarification__partnerBar"
          aria-label="家属协助出对比图区"
        >
          <div className="DualClarification__partnerHead">
            <PatientVisualIcon kind="clarify" size={16} />
            <span>家属给 2–3 个对比图（仅出选项，由 TA 本人点确认）</span>
            {partnerInputLength > MAX_CLARIFY_INPUT_LENGTH && (
              <span
                className="DualClarification__partnerLimitWarn"
                data-testid="dual-clarify-char-count"
              >
                {partnerInputLength} / {MAX_CLARIFY_INPUT_LENGTH}
              </span>
            )}
          </div>
          <div className="DualClarification__partnerRow">
            <button
              type="button"
              className={`DualClarification__partnerMic${
                speech?.isListening ? ' is-listening' : ''
              }`}
              aria-label="家属语音说二选一"
              onClick={handlePartnerVoice}
            >
              <PatientVisualIcon
                kind={speech?.isListening ? 'stop' : 'mic'}
                size={22}
              />
            </button>
            <input
              ref={partnerInputRef}
              type="text"
              className="DualClarification__partnerInput"
              value={partnerInput}
              placeholder="说或输：热水 还是 温水"
              aria-label="输入二选一或三选一对比词"
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                isComposingRef.current = false;
              }}
              onChange={event => setPartnerInput(event.target.value)}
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
              onClick={() => handlePartnerGenerate()}
            >
              <PatientVisualIcon kind="cardsPair" size={18} />
              <span>出图</span>
            </button>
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
  boards: PropTypes.arrayOf(PropTypes.object),
  intl: PropTypes.object,
  speech: PropTypes.object,
  onSpeak: PropTypes.func,
  onCancelSpeech: PropTypes.func,
  onPatientConfirm: PropTypes.func,
  onPatientOverturn: PropTypes.func,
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
  boards: [],
  intl: null,
  speech: null,
  onSpeak: null,
  onCancelSpeech: null,
  onPatientConfirm: null,
  onPatientOverturn: null
};
