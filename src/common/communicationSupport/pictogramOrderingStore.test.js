import {
  PICTOGRAM_ORDERING_STORAGE_KEY,
  createPictogramOrderingStore
} from './pictogramOrderingStore';

function createMemoryStorage(initial = {}) {
  const values = { ...initial };
  return {
    getItem: key =>
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null,
    setItem: (key, value) => {
      values[key] = value;
    }
  };
}

describe('pictogram ordering store', () => {
  test('persists manual order, usage, and confirmed co-occurrence transitions in schema v3', () => {
    const storage = createMemoryStorage();
    const store = createPictogramOrderingStore(storage);
    const tiles = [{ id: 'water', label: '水' }, { id: 'rice', label: '米饭' }];

    store.moveManualOrder(tiles, 'food', 'rice', 'up');
    store.recordUsage('food', 'water', 123);
    store.recordConfirmedSequence(
      [{ id: 'drink', label: '喝' }, { id: 'hot', label: '热水' }],
      456
    );

    expect(store.load()).toEqual({
      schemaVersion: 3,
      manualOrderByBoard: { food: ['rice', 'water'] },
      usageByTileKey: {
        'food:water': { count: 1, lastUsedAt: 123 }
      },
      transitions: {
        bigrams: {
          'pos:label:喝->label:热水': { count: 1, lastUsedAt: 456 }
        },
        trigrams: {}
      }
    });
  });

  test('upgrades legacy schemaVersion 1 storage seamlessly without losing existing order or counts', () => {
    const store = createPictogramOrderingStore(
      createMemoryStorage({
        [PICTOGRAM_ORDERING_STORAGE_KEY]: JSON.stringify({
          schemaVersion: 1,
          manualOrderByBoard: { root: ['yes', 'no'] },
          usageByTileKey: { 'root:yes': { count: 5, lastUsedAt: 999 } }
        })
      })
    );

    expect(store.load()).toEqual({
      schemaVersion: 3,
      manualOrderByBoard: { root: ['yes', 'no'] },
      usageByTileKey: { 'root:yes': { count: 5, lastUsedAt: 999 } },
      transitions: {
        bigrams: {},
        trigrams: {}
      }
    });
  });

  test('falls back safely when persisted JSON is corrupt', () => {
    const store = createPictogramOrderingStore(
      createMemoryStorage({
        [PICTOGRAM_ORDERING_STORAGE_KEY]: '{broken'
      })
    );

    expect(store.load()).toEqual({
      schemaVersion: 3,
      manualOrderByBoard: {},
      usageByTileKey: {},
      transitions: {
        bigrams: {},
        trigrams: {}
      }
    });
  });
});
