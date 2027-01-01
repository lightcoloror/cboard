import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import LocalDrink from '@material-ui/icons/LocalDrink';
import Healing from '@material-ui/icons/Healing';
import Wc from '@material-ui/icons/Wc';
import Phone from '@material-ui/icons/Phone';
import PhotoCamera from '@material-ui/icons/PhotoCamera';
import ExpressImeIcon from '../ExpressImeIcons';
import { prepareGuidePhoto, saveGuidePhoto } from './photoCard';
import prompts from './prompts.json';

const choices = [['喝水', LocalDrink], ['疼', Healing], ['上厕所', Wc], ['呼叫家人', Phone]];

export default function PhotoStep({ boardId, allowed, onSaved, onTry, announce }) {
  const picker = useRef();
  const camera = useRef();
  const [saved, setSaved] = useState([]);
  const [tryPhoto, setTryPhoto] = useState(false);
  const currentPermission = useRef(allowed);
  currentPermission.current = allowed;
  const revision = useRef(0);
  const saving = useRef(false);
  const [draft, setDraft] = useState(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!allowed) {
      setDraft(null);
      setSaved([]);
      setTryPhoto(false);
      setBusy(false);
    }
    return () => { revision.current++; };
  }, [allowed, boardId]);

  const failed = message => {
    setError(message);
    announce(prompts.photoError);
  };

  async function choose(event) {
    const file = event.target.files?.[0];
    if (!file || !allowed || saved.length >= 3) return;
    event.target.value = '';
    const turn = ++revision.current;
    setError('');
    setBusy(true);
    setDraft(null);
    setTryPhoto(false);
    try {
      const next = await prepareGuidePhoto(file, boardId, () => turn === revision.current && currentPermission.current);
      if (turn !== revision.current) return;
      setDraft(next);
      announce(prompts.choose);
    } catch (_) {
      if (turn === revision.current) failed('请重新选一张清晰的照片，大小不超过 12 MB。');
    } finally {
      if (turn === revision.current) setBusy(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (busy || saving.current || !allowed || !draft || !label.trim()) return;
    const turn = revision.current;
    saving.current = true;
    setBusy(true);
    const commit = () => currentPermission.current && turn === revision.current &&
      saveGuidePhoto(draft, boardId, label);
    try {
      const persisted = navigator.locks
        ? await navigator.locks.request('tuyujia-personal-photo-write', commit)
        : commit();
      if (turn !== revision.current || !currentPermission.current) return;
      if (persisted) {
        setSaved(previous => previous.some(entry => entry.tileId === draft.entry.tileId)
          ? previous : [...previous, draft.entry]);
        setDraft(null);
        setLabel('');
        onSaved(draft.entry);
        announce('照片已保存。现在就可以试用。');
        return;
      }
    } catch (error) {
      if (error instanceof RangeError) {
        failed('本机照片卡已满。请家属先整理熟悉图片，再试一次。');
        return;
      }
    } finally {
      saving.current = false;
      if (turn === revision.current) setBusy(false);
    }
    failed('没能确认保存。请检查本机空间和当前图板，再试一次。');
  }

  if (!allowed) return <p role="alert">请家属先解锁编辑，回到可添加照片的首页。</p>;
  return (
    <form className="BoardTour__photo" onSubmit={save}>
      <input ref={picker} type="file" hidden aria-label="常用照片"
        accept="image/jpeg,image/png,image/webp" onChange={choose} />
      <input ref={camera} type="file" hidden aria-label="拍摄常用照片"
        capture="environment" accept="image/*" onChange={choose} />
      {!!saved.length && !draft && (
        tryPhoto ? (
          <>
            <button type="button" className="BoardTour__primary"
              onClick={() => announce(saved[0].labelSnapshot)}>
              <img src={saved[0].image} alt="" />{saved[0].labelSnapshot}
            </button>
            <button type="button" onClick={onTry}>
              <ExpressImeIcon kind="check" size={32} />回常用图板
            </button>
          </>
        ) : (
          <button type="button" className="BoardTour__primary" onClick={() => setTryPhoto(true)}>
            <ExpressImeIcon kind="check" size={32} />现在试
          </button>
        )
      )}
      {saved.length < 3 && <>
      <button type="button" disabled={busy} onClick={() => camera.current.click()}>
        <PhotoCamera aria-hidden="true" />拍一张照片
      </button>
      <button type="button" className={draft || saved.length ? '' : 'BoardTour__primary'}
        disabled={busy} onClick={() => picker.current.click()}>
        {draft ? <img src={draft.entry.image} alt="选中的照片" /> : <PhotoCamera aria-hidden="true" />}
        {busy ? '正在看照片' : draft ? '换一张照片' : saved.length ? '再加一张（' + saved.length + '/3）' : '选一张照片'}
      </button>
      {draft && <>
        <label htmlFor="guide-caption">点这张照片时，说什么？</label>
        <div className="BoardTour__words">
          {choices.map(([word, Icon]) => (
            <button key={word} type="button" aria-pressed={label === word}
              onClick={() => setLabel(word)}><Icon aria-hidden="true" />{word}</button>
          ))}
        </div>
        <input placeholder="也可以自己输入" id="guide-caption" autoComplete="off" maxLength={40}
          value={label} onChange={event => setLabel(event.target.value)} />
        <button className="BoardTour__primary" type="submit" disabled={busy || !label.trim()}>
          <ExpressImeIcon kind="check" size={38} />保存到常用图卡
        </button>
      </>}
      </>}
      <p>照片只存本机，放在首页常用图卡后面。</p>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

PhotoStep.propTypes = {
  boardId: PropTypes.string.isRequired,
  allowed: PropTypes.bool.isRequired,
  onSaved: PropTypes.func.isRequired,
  onTry: PropTypes.func.isRequired,
  announce: PropTypes.func.isRequired
};
