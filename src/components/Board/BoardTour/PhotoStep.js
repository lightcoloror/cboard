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

export default function PhotoStep({ boardId, allowed, onSaved, announce }) {
  const picker = useRef();
  const revision = useRef(0);
  const [draft, setDraft] = useState(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => { revision.current++; }, []);

  const failed = message => {
    setError(message);
    announce(prompts.photoError);
  };

  async function choose(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    const turn = ++revision.current;
    setError('');
    setBusy(true);
    setDraft(null);
    try {
      const next = await prepareGuidePhoto(file, boardId);
      if (turn !== revision.current) return;
      setDraft(next);
      announce(prompts.choose);
    } catch (_) {
      if (turn === revision.current) failed('请重新选一张清晰的照片，大小不超过 12 MB。');
    } finally {
      if (turn === revision.current) setBusy(false);
    }
  }

  function save(event) {
    event.preventDefault();
    if (busy || !allowed || !draft || !label.trim()) return;
    try {
      if (saveGuidePhoto(draft, boardId, label)) {
        onSaved(draft.entry);
        return;
      }
    } catch (error) {
      if (error instanceof RangeError) {
        failed('本机照片卡已满。请家属先整理熟悉图片，再试一次。');
        return;
      }
    }
    failed('没能确认保存。请检查本机空间和当前图板，再试一次。');
  }

  if (!allowed) return <p role="alert">请家属先解锁编辑，回到可添加照片的首页。</p>;
  return (
    <form className="BoardTour__photo" onSubmit={save}>
      <input ref={picker} type="file" hidden aria-label="常用照片"
        accept="image/jpeg,image/png,image/webp" onChange={choose} />
      <button type="button" className={draft ? '' : 'BoardTour__primary'}
        disabled={busy} onClick={() => picker.current.click()}>
        {draft ? <img src={draft.entry.image} alt="选中的照片" /> : <PhotoCamera aria-hidden="true" />}
        {busy ? '正在看照片' : draft ? '换一张照片' : '选一张照片'}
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
        <button className="BoardTour__primary" type="submit" disabled={!label.trim()}>
          <ExpressImeIcon kind="check" size={38} />保存到常用图卡
        </button>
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
  announce: PropTypes.func.isRequired
};
