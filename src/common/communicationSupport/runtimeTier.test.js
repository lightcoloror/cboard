import { ECONOMY, FULL, OFFLINE, readRuntimeTier, subscribeRuntimeTier } from './runtimeTier';

const tier = signals => readRuntimeTier({ navigator: { onLine: true, ...signals } });

it('W21 covers signal precedence and legacy/unknown hardware without a network probe', () => {
  expect(readRuntimeTier(null)).toBe(FULL);
  for (const onLine of [false, true, undefined]) {
    for (const memory of [undefined, 0, 1, 2, 4, 8]) {
      for (const cores of [undefined, 0, 1, 2, 4, 8]) {
        for (const effectiveType of [undefined, 'slow-2g', '2g', '3g', '4g']) {
          for (const saveData of [false, true]) {
            const connection = { effectiveType, saveData };
            const low = [1, 2].includes(memory) || [1, 2].includes(cores);
            const weak = saveData || ['slow-2g', '2g', '3g'].includes(effectiveType);
            const expected = onLine === false ? OFFLINE : low || weak ? ECONOMY : FULL;
            expect(tier({ onLine, connection, deviceMemory: memory, hardwareConcurrency: cores }))
              .toBe(expected);
          }
        }
      }
    }
  }
  for (const link of [{ rtt: 400 }, { rtt: 900 }, { downlink: 0.74 }])
    expect(tier({ connection: link })).toBe(ECONOMY);
  for (const link of [{ rtt: 399 }, { downlink: 0.75 }, { downlink: 0 }])
    expect(tier({ connection: link })).toBe(FULL);
  expect(readRuntimeTier({ navigator: { get deviceMemory() { throw new Error(); } } })).toBe(ECONOMY);
  expect(readRuntimeTier({ navigator: { get onLine() { throw new Error(); } } })).toBe(ECONOMY);
  expect(tier({ connection: { type: 'none' } })).toBe(OFFLINE);
  expect(tier({ connection: { type: '2g' } })).toBe(ECONOMY);
  expect(tier({ connection: { type: 'wifi' } })).toBe(FULL);
});

it('W21 exhausts all 729 six-event offline, economy and full traces, emitting only changes', () => {
  const prior = Object.getOwnPropertyDescriptor(navigator, 'connection');
  const link = Object.assign(new EventTarget(), { effectiveType: '4g' });
  const add = jest.spyOn(link, 'addEventListener');
  const remove = jest.spyOn(link, 'removeEventListener');
  Object.defineProperty(navigator, 'connection', { value: link, configurable: true });
  const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  let expected = FULL;
  const changes = [];
  const stop = subscribeRuntimeTier((next, last) => changes.push([next, last]));
  const other = jest.fn();
  const stopOther = subscribeRuntimeTier(other);
  try {
    expect(add).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 729; i++) {
      const wanted = [];
      for (const digit of i.toString(3).padStart(6, '0')) {
        const next = Number(digit);
        online.mockReturnValue(next !== OFFLINE);
        link.effectiveType = next === ECONOMY ? '3g' : '4g';
        window.dispatchEvent(new Event(next === OFFLINE ? 'offline' : 'online'));
        link.dispatchEvent(new Event('change'));
        if (next !== expected) wanted.push([next, expected]);
        expected = next;
      }
      expect(changes.splice(0)).toEqual(wanted);
    }
    expect(other).toHaveBeenCalled();
    stopOther();
    expect(remove).not.toHaveBeenCalled();
    stop();
    expect(remove).toHaveBeenCalledTimes(1);
    online.mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(changes).toEqual([]);
  } finally {
    stopOther();
    stop();
    if (prior) Object.defineProperty(navigator, 'connection', prior);
    else delete navigator.connection;
    jest.restoreAllMocks();
  }
});
