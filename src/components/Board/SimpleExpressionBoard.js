import ActionScene from './ActionScene';
import React from 'react';
import PropTypes from 'prop-types';
import { Scannable } from 'react-scannable';
import ExpressImeIcon from './ExpressImeIcons';
import './SimpleExpressionBoard.css';
import { FamilyIcon } from './BoardTour/GuideArt';
import { GuideControls } from './BoardTour/BoardTour';
import { useGuideVoice } from './BoardTour/guideVoice';
import prompts from './BoardTour/prompts.json';
import restInBed from './BoardTour/illustrations/rest-in-bed.svg';
import turnInBed from './BoardTour/illustrations/turn-in-bed.svg';

const SimpleGuide = React.forwardRef(function SimpleGuide({ open, intro, volume, close }, ref) {
  const { play, stop, blocked } = useGuideVoice(volume);
  const announced = React.useRef(false);
  React.useImperativeHandle(ref, () => ({ stop }), [stop]);
  React.useEffect(() => {
    if (open) play(prompts.simpleHelp);
    else if (intro && !announced.current) play(prompts.saved);
    announced.current = true;
    return stop;
  }, [open, intro, play, stop]);
  return open ? (
    <GuideControls replay={() => play(prompts.simpleHelp)} close={close} blocked={blocked} />
  ) : null;
});
SimpleGuide.propTypes = {
  open: PropTypes.bool, intro: PropTypes.bool, volume: PropTypes.number, close: PropTypes.func
};

// Only these fixed, low-risk phrases can be played on selection. Never read the
// full board's draft, predictions or a caregiver-supplied card in this mode.
const cards = [
  {
    id: 'toilet',
    label: '去厕所',
    sentence: '我要去厕所',
    image: '/symbols/arasaac/picinterpreter-care/37331.png'
  },
  {
    id: 'position',
    label: '换姿势',
    sentence: '我想换个姿势',
    image: turnInBed
  },
  {
    id: 'rest',
    label: '休息',
    sentence: '我想休息',
    image: restInBed
  }
];

export default class SimpleExpressionBoard extends React.PureComponent {
  static propTypes = {
    intro: PropTypes.bool,
    volume: PropTypes.number,
    speak: PropTypes.func,
    cancel: PropTypes.func.isRequired,
    onEmergency: PropTypes.func.isRequired,
    onFullBoard: PropTypes.func.isRequired,
    dropDuplicate: PropTypes.func.isRequired,
    resetTaps: PropTypes.func.isRequired,
    leftHanded: PropTypes.bool,
    highContrast: PropTypes.bool
  };

  state = {
    selected: null,
    history: [],
    correction: null,
    instant: false,
    guideOpen: false,
    failed: false
  };

  // Cancellation can synchronously call onend, or settle after a newer turn.
  pending = null;
  guide = React.createRef();

  closeHelp = () => {
    this.guide.current?.stop();
    if (this.state.guideOpen) this.setState({ guideOpen: false });
  };

  componentWillUnmount() {
    if (this.pending) this.cancel();
    this.props.resetTaps();
  }

  invalidateSpeech = () => {
    this.guide.current?.stop();
    this.pending = null;
  };

  cancel = () => {
    this.invalidateSpeech();
    this.props.cancel();
  };

  say = card => {
    if (!card) return;
    this.closeHelp();
    if (this.pending) this.cancel();
    const request = {};
    this.pending = request;
    this.setState({ failed: false });
    const finish = event => {
      if (this.pending !== request) return;
      this.pending = null;
      if (event?.error && event.reason !== 'stopped') {
        this.setState({ failed: true });
      }
    };
    const fail = () => finish({ error: true });
    try {
      // Keep the original user gesture for browser audio unlock. The shared
      // speech provider owns cached Mandarin, offline voice and consent checks.
      if (!this.props.speak) return fail();
      const result = this.props.speak(card.sentence, finish, { preferStatic: true });
      if (result?.catch) result.catch(fail);
    } catch (_) {
      fail();
    }
  };

  select = card => {
    if (this.props.dropDuplicate('simple-expression', card.id)) return;
    this.closeHelp();
    const { selected, history, instant } = this.state;
    if (selected !== card) {
      if (this.pending) this.cancel();
      this.setState({
        selected: card,
        history: [...history, selected].slice(-20),
        failed: false
      });
    }
    if (instant) this.say(card);
  };

  undo = () => {
    const { history } = this.state;
    if (!history.length) return;
    this.cancel();
    this.props.resetTaps();
    this.setState({
      selected: history[history.length - 1],
      history: history.slice(0, -1),
      failed: false
    });
  };

  reject = () => {
    this.cancel();
    this.props.resetTaps();
    // Never revive a rejected utterance via undo or immediately voice a
    // correction. Keep the previous words only as a visual reference.
    this.setState(({ selected, correction }) => ({
      correction: selected?.sentence || correction || '',
      selected: null,
      history: [],
      failed: false,
      instant: false
    }));
  };

  render() {
    const { selected, history, instant, correction, failed, guideOpen } = this.state;
    const { leftHanded, highContrast, onEmergency, onFullBoard } = this.props;
    const rejected = correction !== null && !selected;
    const prompt = instant ? '点卡就说' : '选卡，再按「说」';

    return (
      <section
        className="SimpleExpression"
        aria-label="极简表达"
        data-left-handed={leftHanded || undefined}
        data-contrast={highContrast || undefined}
      >
        <header className="SimpleExpression__top">
          <Scannable>
            <button
              type="button"
              className="SimpleExpression__help"
              aria-label="紧急求助"
              data-scanner-passthrough
              onClick={onEmergency}
            >
              <ExpressImeIcon kind="sosBell" size={36} />
              <span>求助</span>
            </button>
          </Scannable>
          <Scannable>
            <button type="button" className="SimpleExpression__guide"
              aria-expanded={guideOpen} aria-controls="simple-help"
              onClick={() => {
                if (this.pending) this.cancel();
                this.setState({ guideOpen: !guideOpen });
              }}>
              <FamilyIcon /><span>怎么用</span>
            </button>
          </Scannable>
          <Scannable disabled={!selected}>
            <button
              type="button"
              className="SimpleExpression__say"
              disabled={!selected}
              onClick={() => this.say(selected)}
            >
              <ExpressImeIcon kind="speak" size={36} />
              <span>说</span>
            </button>
          </Scannable>
        </header>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="SimpleExpression__status"
          data-rejected={rejected || undefined}
        >
          {failed && <ExpressImeIcon kind="muteToPicture" size={34} />}
          <span>
            {rejected ? '不对，请停一下' : failed ? '没能出声，请看图' : selected?.sentence || prompt}
          </span>
        </div>
        <div className="SimpleExpression__body">
          <section id="simple-help" hidden={!guideOpen} className="BoardTour SimpleExpression__settings">
            <p>先选图，再点喇叭。红手掌可以让声音停下。</p>
            <SimpleGuide ref={this.guide} intro={this.props.intro} volume={this.props.volume}
              open={guideOpen} close={this.closeHelp} />
            <Scannable disabled={!guideOpen}>
              <button type="button" className="SimpleExpression__instant" role="switch"
                aria-checked={instant} aria-label="点卡即播"
                onClick={() => this.setState({ instant: !instant })}>
                <ActionScene kind="express" width={84} />
                <span>{instant ? '已开启点卡即播' : '开启点卡即播'}</span>
                {instant && <ExpressImeIcon kind="check" size={32} />}
              </button>
            </Scannable>
          </section>
          <div className="SimpleExpression__cards">
            {cards.map(card => (
              <Scannable key={card.id}>
                <button
                  type="button"
                  className="SimpleExpression__card"
                  aria-pressed={selected === card}
                  onClick={() => this.select(card)}
                >
                  <img
                    src={card.image}
                    alt=""
                    onError={event => { event.currentTarget.hidden = true; }}
                  />
                  <span className="SimpleExpression__copy">
                    <span>{card.label}</span>
                    <span aria-hidden={selected !== card}>{card.sentence}</span>
                  </span>
                  <ExpressImeIcon kind="check" size={36} />
                </button>
              </Scannable>
            ))}
          </div>
          <div role="note" className="SimpleExpression__note">
            紧急情况请直接拨打 120。仅辅助沟通，非医疗诊断。
          </div>
          <div className="SimpleExpression__previous">
            {correction && `刚才选了「${correction}」`}
          </div>
        </div>
        <footer className="SimpleExpression__bottom">
          <Scannable>
            <button
              type="button"
              className="SimpleExpression__stop"
              data-scanner-passthrough
              onClick={this.reject}
            >
              <ExpressImeIcon kind="handStop" size={36} />
              <span>不对／停</span>
            </button>
          </Scannable>
          <Scannable disabled={!history.length}>
            <button
              type="button"
              disabled={!history.length}
              onClick={this.undo}
            >
              <ExpressImeIcon kind="undo" size={36} />
              <span>撤销</span>
            </button>
          </Scannable>
          <Scannable>
            <button
              type="button"
              data-scanner-passthrough
              onClick={onFullBoard}
            >
              <ExpressImeIcon kind="galleryGrid" size={36} />
              <span>完整图板</span>
            </button>
          </Scannable>
        </footer>
      </section>
    );
  }
}
