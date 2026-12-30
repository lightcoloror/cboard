import { createStore } from 'redux';
import { persistStore } from 'redux-persist';
import createReducer, { createPersistenceContext } from '../reducers';
import { updateBoard } from '../components/Board/Board.actions';
import { seeds } from '../testProperty';

const key = 'persist:root';
const board = name => ({ id: 'local', name, tiles: [] });
const encode = name => JSON.stringify({
  _persist: JSON.stringify({ version: 16, rehydrated: true }),
  board: JSON.stringify({ boards: [board(name)], syncMeta: {} })
});

const start = persistence => {
  const store = createStore(createReducer({ persistence }), {
    board: { boards: [board('default')], syncMeta: {} }
  });
  let persistor;
  const ready = new Promise(resolve => { persistor = persistStore(store, {}, resolve); });
  return { store, persistor, ready };
};

describe('W21 a failed offline boot may never replace the authoritative board', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each([null, {}, { boards: null }, { boards: [null] }])(
    'refuses to write over a syntactically valid but invalid board slice %j',
    async malformed => {
      const root = JSON.stringify({ ...JSON.parse(encode('x')), board: JSON.stringify(malformed) });
      const storage = {
        getItem: async k => k === key ? root : null,
        setItem: jest.fn(async () => {})
      };
      const persistence = createPersistenceContext({ storage, legacyStorage: { getItem: async () => null } });
      const { ready, persistor } = start(persistence);
      try {
        await ready;
        await persistor.flush();
        expect(storage.setItem.mock.calls.filter(([k]) => k === key)).toHaveLength(0);
        expect(persistence.isRootUnavailable()).toBe(true);
      } finally { persistor.pause(); }
    }
  );

  it.each([
    ['empty string', ''],
    ['false', false],
    ['zero', 0],
    ['missing board', JSON.stringify({ _persist: JSON.parse(encode('x'))._persist })],
    ['invalid tiles', JSON.stringify({
      ...JSON.parse(encode('x')),
      board: JSON.stringify({ boards: [{ id: 'local', tiles: { damaged: true } }] })
    })]
  ])('keeps the last good disk value after a transient %s read', async (_, damaged) => {
    const original = encode('saved');
    let stored = original;
    const storage = {
      getItem: async k => k === key ? damaged : null,
      setItem: async (k, value) => { if (k === key) stored = value; }
    };
    const legacyStorage = { getItem: async k => k === key ? encode('stale') : null };
    const persistence = createPersistenceContext({ storage, legacyStorage });
    const { ready, persistor, store } = start(persistence);
    try {
      await ready;
      store.dispatch(updateBoard(board('newer')));
      await persistor.flush();
      expect(stored === original).toBe(true);
      expect(persistence.isRootUnavailable()).toBe(true);
    } finally { persistor.pause(); }
    storage.getItem = async k => k === key ? stored : null;
    const retry = start(createPersistenceContext({ storage, legacyStorage }));
    await retry.ready;
    retry.persistor.pause();
    expect(retry.store.getState().board.boards[0].name).toBe('saved');
  });

  it.each(['missing', 'stale', 'verified'])(
    'checks the migrated root before removing its legacy copy (%s readback)',
    async readback => {
      const original = encode('saved');
      const legacyStorage = {
        getItem: async k => k === key ? original : null,
        removeItem: jest.fn()
      };
      const storage = {
        getItem: jest.fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValue(readback === 'verified' ? original :
            readback === 'stale' ? encode('stale') : null),
        setItem: jest.fn(async () => {})
      };
      const { rootConfig } = createPersistenceContext({ storage, legacyStorage });
      expect(await rootConfig.storage.getItem(key)).toBe(original);
      expect(storage.setItem).toHaveBeenCalledWith(key, original);
      expect(legacyStorage.removeItem).toHaveBeenCalledTimes(readback === 'verified' ? 1 : 0);
    }
  );

  it('protects failed, malformed, timed out and late reads across flush and restart', () =>
    seeds(211000, 128, pick => [[
      ['read', 'timeout', 'invalid', 'invalid-board', 'ok'][pick(5)],
      Boolean(pick(2)), pick(1000)
    ]], async trace => {
      for (const [fault, stale, suffix] of trace) {
        const disk = new Map([[key, encode('saved-' + suffix)]]);
        const saved = disk.get(key);
        const writes = [];
        let release;
        const backend = {
          async getItem(k) {
            if (k !== key) return null;
            if (fault === 'read') throw new Error('synthetic read failure');
            if (fault === 'timeout') return new Promise(resolve => { release = resolve; });
            if (fault === 'invalid') return '{';
            if (fault === 'invalid-board') return JSON.stringify({ board: '{' });
            return disk.get(k);
          },
          async setItem(k, value) { disk.set(k, value); if (k === key) writes.push(k); }
        };
        const legacy = {
          getItem: async k => k === key && stale ? encode('stale') : null,
          removeItem: jest.fn()
        };
        const persistence = createPersistenceContext({ storage: backend, legacyStorage: legacy });
        const { store, persistor, ready } = start(persistence);
        try {
          if (fault === 'timeout') {
            await Promise.resolve();
            jest.advanceTimersByTime(5100);
            await ready;
            release(saved);
          }
          await ready;
          if (fault === 'ok') expect(store.getState().board.boards).toEqual([board('saved-' + suffix)]);
          store.dispatch(updateBoard(board('newer')));
          await persistor.flush();
          if (fault !== 'ok') {
            expect(writes).toEqual([]);
            expect(disk.get(key)).toBe(saved);
            expect(legacy.removeItem).not.toHaveBeenCalled();
            expect(persistence.isRootUnavailable()).toBe(true);
          } else {
            expect(writes.length).toBeGreaterThan(0);
          }
        } finally { persistor.pause(); }
        backend.getItem = async k => disk.get(k) ?? null;
        const retry = start(createPersistenceContext({ storage: backend, legacyStorage: legacy }));
        await retry.ready;
        retry.persistor.pause();
        expect(retry.store.getState().board.boards[0].name)
          .toBe(fault === 'ok' ? 'newer' : 'saved-' + suffix);
      }
    }));
});
