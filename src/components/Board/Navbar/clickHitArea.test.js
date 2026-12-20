const { inspectActionLabel } = require('../../../../e2e/helpers/click-hit-area.cjs');

describe('click hit-area regression guard', () => {
  let host;
  let label;
  const box = { left: 60, top: 20, width: 40, height: 16 };
  const elementFromPoint = jest.fn();
  const originalElementFromPoint = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');

  beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = '<button><svg></svg><span> 设置 </span></button>';
    label = host.querySelector('span');
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: elementFromPoint });
    jest.spyOn(document, 'createRange').mockReturnValue({
      setStart: jest.fn(), setEnd: jest.fn(), getClientRects: () => [box]
    });
    elementFromPoint.mockReset().mockReturnValue(label);
  });

  afterEach(() => {
    host.remove();
    if (originalElementFromPoint) Object.defineProperty(document, 'elementFromPoint', originalElementFromPoint);
    else delete document.elementFromPoint;
    jest.restoreAllMocks();
  });

  test('hit-tests the visible text center inside its shared icon button', () => {
    expect(inspectActionLabel(label, '设置')).toEqual({ x: 80, y: 28 });
    expect(elementFromPoint).toHaveBeenCalledWith(80, 28);
  });

  test('checks a disabled control without expecting it to receive events', () => {
    host.querySelector('button').disabled = true;
    expect(inspectActionLabel(label, '设置')).toEqual({ x: 80, y: 28, disabled: true });
    expect(elementFromPoint).not.toHaveBeenCalled();
  });

  test('rejects a visible label beside an icon-only button', () => {
    host.append(label);
    expect(inspectActionLabel(label, '设置')).toEqual({ error: '文字在可操作容器外' });
    expect(elementFromPoint).not.toHaveBeenCalled();
  });

  test('rejects a label whose graphic is a separate target', () => {
    host.append(host.querySelector('svg'));
    expect(inspectActionLabel(label, '设置')).toEqual({ error: '图标与文字未共用可操作容器' });
  });

  test.each(['a separate overlay', 'the control icon'])('rejects text covered by %s', cover => {
    elementFromPoint.mockReturnValue(cover === 'the control icon' ? host.querySelector('svg') : host);
    expect(inspectActionLabel(label, '设置')).toEqual({ error: '文字中心被其他元素遮挡' });
  });
});
