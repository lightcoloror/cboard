import React, {
  forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState
} from 'react';
import PropTypes from 'prop-types';
import { Scannable } from 'react-scannable';
import ActionScene from '../ActionScene';
import ExpressImeIcon from '../ExpressImeIcons';
import { useGuideVoice } from './guideVoice';
import { learning } from './guideState';
import PhotoStep from './PhotoStep';
import { TapHand } from './GuideArt';
import water from './illustrations/want.svg';
import prompts from './prompts.json';
import './BoardTour.css';

export function GuideControls({ replay, close, blocked, skip }) {
  return (
    <div className="BoardTour__controls">
      <Scannable>
        <button type="button" className={blocked ? 'BoardTour__retry' : undefined} onClick={replay} aria-label="再听一遍">
          <span className="GuideActionIcon GuideActionIcon--sound"><ActionScene kind="sound" width={42} /></span>
          <span>再听一遍</span>
        </button>
      </Scannable>
      {skip && (
        <Scannable>
          <button type="button" onClick={skip}>
            <span className="GuideActionIcon"><ExpressImeIcon kind="forward" size={42} /></span>
            <span>跳过这一步</span>
          </button>
        </Scannable>
      )}
      <Scannable>
        <button type="button" onClick={close}>
          <span className="GuideActionIcon"><ExpressImeIcon kind="handStop" size={42} /></span>
          <span>先不用了</span>
        </button>
      </Scannable>
      {blocked && <span className="BoardTour__blocked" role="status">声音未播放，请点再听一遍</span>}
    </div>
  );
}
GuideControls.propTypes = {
  replay: PropTypes.func.isRequired,
  close: PropTypes.func.isRequired,
  blocked: PropTypes.bool,
  skip: PropTypes.func
};

const titles = {
  first: '轻轻点一下图，我来帮你说',
  family: '家属 30 秒上手 · 点张图，听一听',
  demo: '请看手指点图',
  practice: '轮到你了，点一张图试试',
  photo: '加一张常用照片卡',
  simple: '试试三张大卡'
};

const nextGuideStage = {
  first: 'demo',
  family: 'demo',
  demo: 'practice',
  practice: 'photo',
  photo: 'simple'
};

const BoardTour = forwardRef(function BoardTour({
  stage, boardId, allowPhoto, volume, example, sampleOnly, onStage, onClose,
  onSpoken, onSaved, onSimple, paused
}, ref) {
  const { play, stop, blocked } = useGuideVoice(volume);
  const turn = useRef(0);
  const taps = useRef(new WeakMap());
  const guardTap = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const now = Date.now();
    const last = taps.current.get(button);
    if (last?.stage === stage && now >= last.time && now - last.time < 350) {
      event.preventDefault();
      event.stopPropagation();
    } else taps.current.set(button, { stage, time: now });
  };
  const timer = useRef(null);
  const title = useRef(null);
  const photoPrompt = useRef(null);
  const showSample = learning(stage) && (sampleOnly || (!example && stage === 'demo'));
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [touching, setTouching] = useState(false);
  const prompt = stage === 'photo' && !allowPhoto ? prompts.blocked : prompts[stage];

  const interrupt = useCallback(() => {
    turn.current++;
    clearTimeout(timer.current);
    stop();
  }, [stop]);

  // Only a real activation can obtain this one-use completion callback.
  const beginTap = useCallback(() => {
    interrupt();
    if (!learning(stage) || paused) return null;
    const attempt = turn.current;
    setFailed(false);
    return event => {
      if (turn.current !== attempt) return;
      turn.current++;
      if (event?.error || event?.ok === false || event?.reason === 'stopped' || !(volume > 0)) {
        setFailed(true);
        if (stage === 'demo') onStage('practice');
        return;
      }
      onSpoken(stage);
    };
  }, [interrupt, onSpoken, onStage, paused, stage, volume]);

  useImperativeHandle(ref, () => ({ interrupt, beginTap }), [interrupt, beginTap]);

  useEffect(() => {
    if (!stage || paused) return;
    const active = ++turn.current;
    setFailed(false);
    setTouching(false);
    if (stage !== 'photo' || !allowPhoto) photoPrompt.current = null;
    if (stage !== 'first') title.current?.focus({ preventScroll: true });
    if (stage === 'demo') {
      let hidden = document.hidden;
      const resume = () => {
        if (document.hidden) hidden = true;
        else if (hidden && active === turn.current) {
          interrupt();
          onStage('practice');
        }
      };
      document.addEventListener('visibilitychange', resume);
      // The animated hand travels while the example is introduced. Only
      // pronounce a known, safe stock word. Never synthesize a user's draft.
      let narrated = false;
      let arrived = false;
      const demonstrate = () => {
        if (!narrated || !arrived || active !== turn.current || document.hidden) return;
        setTouching(true);
        play(example || '我要喝水', () => {
          if (active === turn.current) onStage('practice');
        });
      };
      // A slow device or long narration must not be cut short by the hand.
      play(prompt, () => { narrated = true; demonstrate(); });
      timer.current = setTimeout(() => { arrived = true; demonstrate(); }, 3300);
      return () => {
        document.removeEventListener('visibilitychange', resume);
        interrupt();
      };
    } else {
      play(photoPrompt.current || prompt);
    }
    return interrupt;
  }, [stage, paused, round, prompt, interrupt, play, example, onStage, allowPhoto]);

  if (!stage) return null;
  const replay = () => {
    interrupt();
    if (stage === 'demo') {
      title.current?.closest('.Board')?.querySelector('.GuideHand--demo')
        ?.getAnimations?.().forEach(animation => { animation.currentTime = 0; });
      setRound(value => value + 1);
    } else play(failed ? prompts.retry : photoPrompt.current || prompt);
  };

  return (
    <section onClickCapture={guardTap} className="BoardTour" aria-labelledby="board-guide-heading"
      data-step={stage} data-touching={touching || undefined}>
      <h2 id="board-guide-heading" tabIndex={-1} ref={title} aria-live="polite">
        {failed && <ExpressImeIcon kind="muteToPicture" size={44} />}
        {!failed && stage === 'first' && <ActionScene kind="express" width={108} />}
        <span>{failed ? prompts.retry : titles[stage]}</span>
      </h2>
      {stage === 'demo' && (
        <div className="BoardTour__example">
          <ActionScene kind="express" width={146} />
        </div>
      )}
      {stage === 'family' && (
        <Scannable>
          <button type="button" className="BoardTour__demo" onClick={() => onStage('demo')}>
            <ActionScene kind="express" width={128} /><span>示范给他看</span>
          </button>
        </Scannable>
      )}
      <GuideControls replay={replay} close={onClose} blocked={blocked}
        skip={nextGuideStage[stage] ? () => {
          interrupt();
          onStage(nextGuideStage[stage]);
        } : undefined} />
      {showSample && (
        <Scannable>
          <button type="button" className="BoardTour__sample" onClick={() => {
            // Explicitly play a sample, without turning on automatic speech
            // in a quiet board or reading the family's own cards as a demo.
            const finish = beginTap();
            if (finish) play('我要喝水', ok => finish({ ok }));
          }}>
            <img src={water} alt="" />
            <TapHand demo={stage === 'demo'} />
            <ExpressImeIcon kind="speak" size={42} />
            我要喝水
          </button>
        </Scannable>
      )}
      {stage === 'photo' && (
        <PhotoStep key={boardId} boardId={boardId} allowed={allowPhoto}
          onSaved={onSaved} onTry={onClose} announce={message => {
            taps.current = new WeakMap();
            photoPrompt.current = message;
            play(message);
          }} />
      )}
      {stage === 'simple' && (
        <button type="button" className="BoardTour__primary" onClick={onSimple}>
          <ActionScene kind="simple" width={120} />
          打开大字精简版
        </button>
      )}
      {(stage === 'photo' || stage === 'simple') &&
        <button type="button" onClick={() => onStage('family')}>
          <ExpressImeIcon kind="refresh" size={32} />从头再来
        </button>}
    </section>
  );
});

BoardTour.propTypes = {
  stage: PropTypes.oneOf(Object.keys(titles)),
  boardId: PropTypes.string,
  allowPhoto: PropTypes.bool,
  volume: PropTypes.number,
  example: PropTypes.string,
  sampleOnly: PropTypes.bool,
  onStage: PropTypes.func,
  onClose: PropTypes.func,
  onSpoken: PropTypes.func,
  onSaved: PropTypes.func,
  onSimple: PropTypes.func,
  paused: PropTypes.bool
};

export default BoardTour;
