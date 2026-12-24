import React, { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import {
  buildCommunicationTileCatalog,
  matchTextToCommunicationTiles
} from '../../../common/communicationSupport/symbolMatching';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import PatientVisualIcon from './PatientVisualIcons';

function parsePartnerContrastTerms(raw) {
  const cleaned = String(raw || '')
    .replace(/[？?！!。；;]/g, ' ')
    .trim()
    .replace(/[吗呢吧]+$/g, '')
    .trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/\s*(?:还是|或者说|或者|或|vs|VS|\/|／|、|,|，|\s+)\s*/)
    .map(part =>
      part.length > 2
        ? part.replace(/^(?:你是|你要|你想|你|是)/, '').trim()
        : part.trim()
    )
    .filter(Boolean);
  const unique = [];
  parts.forEach(term => {
    if (!unique.includes(term)) unique.push(term);
  });
  return unique.slice(0, 3);
}

function resolveOptionVisual(term, boards, intl, catalog) {
  const direct = catalog.find(
    item =>
      item?.tile?.image &&
      (item.displayLabel === term ||
        (item.labels || []).includes(term) ||
        (item.synonyms || []).includes(term))
  );
  if (direct) {
    return { image: direct.tile.image, label: term };
  }
  try {
    const matched = matchTextToCommunicationTiles(term, boards || [], { intl });
    const firstWithImage = (matched?.matches || []).find(
      item => item?.tile && !item.tile.textOnly && item.tile.tile?.image
    );
    if (firstWithImage) {
      return { image: firstWithImage.tile.tile.image, label: term };
    }
  } catch (_) {
    // Fallback to universal text-card SVG below.
  }
  return { image: '', label: term };
}

export default function DualClarificationDialog({
  open,
  originalItems,
  originalSentence,
  initialStuckIndices,
  boards,
  intl,
  speech,
  onSpeak,
  onCancelSpeech,
  onPatientConfirm,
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
  const partnerInputRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);

  const catalog = useMemo(
    () => buildCommunicationTileCatalog(boards || [], intl),
    [boards, intl]
  );

  const normalizedOriginal = useMemo(
    () =>
      (Array.isArray(originalItems) ? originalItems : [])
        .filter(item => item && String(item.label || '').trim())
        .map((item, idx) => ({
          id: item.id || `orig-${idx}`,
          label: String(item.label || '').trim(),
          image: item.textOnly ? '' : item.image || ''
        })),
    [originalItems]
  );

  useEffect(() => {
    if (!open) return;
    setFlipped(false);
    const validStuck = (Array.isArray(initialStuckIndices)
      ? initialStuckIndices
      : []
    ).filter(idx => idx >= 0 && idx < normalizedOriginal.length);
    setStuckIndices(validStuck);
    setPartnerInput('');
    setOptions([]);
    setPickedIndex(null);
    setStatus('waiting');
    setConfirmedItem(null);
    setNotice('');
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [open, initialStuckIndices, normalizedOriginal.length]);

  function syncFlipPager() {
    const el = mainRef.current;
    if (!el || !flipped) {
      setShowFlipPager(false);
      return;
    }
    const overflow = el.scrollHeight > el.clientHeight + 4;
    setShowFlipPager(overflow);
    if (overflow) {
      setCanPageUp(el.scrollTop > 2);
      setCanPageDown(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
    }
  }

  useEffect(() => {
    if (!open) return;
    syncFlipPager();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, flipped, options.length, stuckIndices.length, status]);

  function handleToggleStuck(index) {
    setStuckIndices(current => {
      const exists = current.includes(index);
      const next = exists
        ? current.filter(val => val !== index)
        : [...current, index];
      const label = normalizedOriginal[index]?.label || '';
      setNotice(
        exists
          ? `已取消标记「${label}」`
          : `已标出卡在这里：「${label}」（原句保留）`
      );
      return next;
    });
    if (status === 'confirmed') {
      setStatus('waiting');
      setConfirmedItem(null);
    }
  }

  function handlePartnerGenerate(rawText) {
    const terms = parsePartnerContrastTerms(
      rawText !== undefined ? rawText : partnerInput
    );
    if (!terms.length) {
      setNotice('请输入 2 到 3 个对比词，例如「热水 还是 温水」。');
      return;
    }
    const built = terms.map((term, idx) => {
      const visual = resolveOptionVisual(term, boards, intl, catalog);
      return {
        id: `cl-opt-${idx}-${term}`,
        label: visual.label,
        image: visual.image,
        isOther: false
      };
    });
    if (built.length <= 2) {
      built.push({
        id: 'cl-opt-other',
        label: '换一个',
        image: '',
        isOther: true
      });
    }
    setOptions(built);
    setPickedIndex(null);
    setStatus('waiting');
    setConfirmedItem(null);
    setNotice('已出对比大图，请由 TA 本人指选并点「就是这个」确认。');
  }

  function handleSelectOption(index) {
    const opt = options[index];
    if (!opt) return;
    if (opt.isOther) {
      setPickedIndex(null);
      setStatus('needOther');
      setConfirmedItem(null);
      setNotice('TA 想换别的，请在底部给新的一组对比图。');
      partnerInputRef.current?.focus();
      return;
    }
    // Selecting a card ONLY stages the choice; patient must tap "就是这个" to lock confirmation.
    setPickedIndex(index);
    setStatus('waiting');
    setConfirmedItem(null);
    setNotice(`TA 指到了「${opt.label}」，请再点绿色「就是这个」锁定确认。`);
  }

  function handleConfirmYes() {
    const picked = pickedIndex !== null ? options[pickedIndex] : null;
    let target = null;
    if (picked && !picked.isOther) {
      target = { label: picked.label, image: picked.image };
    } else if (normalizedOriginal.length > 0) {
      target = {
        label:
          originalSentence ||
          normalizedOriginal.map(item => item.label).join(' · '),
        image: normalizedOriginal[0].image
      };
    } else {
      setNotice('请先在底部输入对比词出图，或先选一张图卡。');
      return;
    }
    setConfirmedItem(target);
    setStatus('confirmed');
    setNotice(`TA 本人已锁定确认：「${target.label}」（随时可点「改口」）`);
    if (typeof onPatientConfirm === 'function') {
      onPatientConfirm(target);
    }
  }

  function handleRejectNo() {
    if (typeof onCancelSpeech === 'function') onCancelSpeech();
    setPickedIndex(null);
    setStatus('rejected');
    setConfirmedItem(null);
    setNotice('TA 标出「不对」，原句完整保留，绝不删除。');
  }

  function handleSwapOther() {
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
    setStatus('waiting');
    setConfirmedItem(null);
    setNotice('已改口撤回锁定，可重新指选或换一组图卡。');
  }

  function handlePartnerVoice() {
    if (!speech || !speech.isAvailable) {
      setNotice('当前环境暂不支持语音输入，请直接打字输入对比词。');
      partnerInputRef.current?.focus();
      return;
    }
    if (speech.isListening) {
      speech.stopListening?.();
      return;
    }
    speech.startListening?.(
      finalText => {
        const text = String(finalText || '').trim();
        if (!text) return;
        setPartnerInput(text);
        handlePartnerGenerate(text);
      },
      { language: 'zh-CN' }
    );
  }

  function handleToggleFlip() {
    setFlipped(prev => {
      const next = !prev;
      if (mainRef.current) mainRef.current.scrollTop = 0;
      setNotice(
        next
          ? '已开启面对面翻转（对面正向阅读，滑动方向已自动对齐）'
          : '已恢复同向视图'
      );
      return next;
    });
  }

  function handleWheel(event) {
    if (!flipped || !mainRef.current) return;
    if (mainRef.current.scrollHeight <= mainRef.current.clientHeight + 2) return;
    event.preventDefault();
    mainRef.current.scrollTop -= event.deltaY;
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
      moved: false
    };
  }

  function handlePointerMove(event) {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId || !flipped || !mainRef.current) {
      return;
    }
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) > 6) {
      drag.moved = true;
    }
    if (drag.moved) {
      mainRef.current.scrollTop = drag.startScroll + dy;
      syncFlipPager();
    }
  }

  function handlePointerEnd(event) {
    const drag = dragRef.current;
    if (!drag || (event && event.pointerId !== drag.id)) return;
    suppressClickRef.current = drag.moved;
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
    .map(idx => normalizedOriginal[idx]?.label)
    .filter(Boolean);

  if (!open) return null;

  return (
    <Dialog
      fullScreen
      open={open}
      onClose={onClose}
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
            onClick={onClose}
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

        {/* Single Vertical Scroll Container (rotates as a whole in 180° mode so scroll direction stays natural) */}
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
          onClickCapture={handleMainClickCapture}
        >
          {flipped && showFlipPager && (
            <div className="DualClarification__flipPager">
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
                  mainRef.current.scrollTop = Math.min(
                    mainRef.current.scrollHeight,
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
                {normalizedOriginal.map((item, idx) => {
                  const isStuck = stuckIndices.includes(idx);
                  return (
                    <button
                      key={`${item.id}-${idx}`}
                      type="button"
                      role="listitem"
                      className={`DualClarification__origCard${
                        isStuck ? ' is-stuck' : ''
                      }`}
                      aria-pressed={isStuck}
                      onClick={() => handleToggleStuck(idx)}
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
                    : pickedIndex !== null && options[pickedIndex]
                    ? `已指「${options[pickedIndex].label}」· 点「就是这个」确认`
                    : '等 TA 点确认'}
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

            {/* 2–3 Big Contrast Picture Cards */}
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
                        opt.isOther ? ' DualClarification__optCard--other' : ''
                      }${picked ? ' is-picked' : ''}`}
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
                      {opt.isOther ? (
                        <PatientVisualIcon kind="swap" size={40} />
                      ) : opt.image ? (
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
              role="group"
              aria-label="患者确认四键"
            >
              <button
                type="button"
                className="DualClarification__keyBtn DualClarification__keyBtn--yes"
                disabled={status === 'confirmed'}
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

        {/* Segment 3: Compact Bottom Caregiver Assist Area (zero canned phrases, zero patient keyboard) */}
        <footer
          className="DualClarification__partnerBar"
          aria-label="家属协助出对比图区"
        >
          <div className="DualClarification__partnerHead">
            <PatientVisualIcon kind="clarify" size={16} />
            <span>家属给 2–3 个对比图（仅出选项，由 TA 本人点确认）</span>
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
              onChange={event => setPartnerInput(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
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
  originalItems: PropTypes.arrayOf(PropTypes.object),
  originalSentence: PropTypes.string,
  initialStuckIndices: PropTypes.arrayOf(PropTypes.number),
  boards: PropTypes.arrayOf(PropTypes.object),
  intl: PropTypes.object,
  speech: PropTypes.object,
  onSpeak: PropTypes.func,
  onCancelSpeech: PropTypes.func,
  onPatientConfirm: PropTypes.func,
  onClose: PropTypes.func.isRequired
};

DualClarificationDialog.defaultProps = {
  open: false,
  originalItems: [],
  originalSentence: '',
  initialStuckIndices: [],
  boards: [],
  intl: null,
  speech: null,
  onSpeak: null,
  onCancelSpeech: null,
  onPatientConfirm: null
};
