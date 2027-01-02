import {
  persistCombineReducers,
  persistReducer,
  REHYDRATE,
  createMigrate,
  createTransform
} from 'redux-persist';

import localForage from 'localforage';
import localStorage from 'redux-persist/lib/storage';
import { appInsights } from './appInsights';
import { createAsyncMemoryStorage } from './demoMode';

import appReducer from './components/App/App.reducer';
import languageProviderReducer from './providers/LanguageProvider/LanguageProvider.reducer';
import scannerProviderReducer from './providers/ScannerProvider/ScannerProvider.reducer';
import speechProviderReducer from './providers/SpeechProvider/SpeechProvider.reducer';
import boardReducer from './components/Board/Board.reducer';
import communicatorReducer from './components/Communicator/Communicator.reducer';
import notificationsReducer from './components/Notifications/Notifications.reducer';
import subscriptionProviderReducer from './providers/SubscriptionProvider/SubscriptionProvider.reducer';
import { DEFAULT_BOARDS } from '../src/helpers';
import {
  defaultsBeforeClinicPack,
  defaultsBeforeGalleryV18,
  defaultsBeforeGalleryV19,
  migrateDefaultGalleryV18,
  migrateDefaultGalleryV19,
  V19_CALL_FAMILY_IMAGE,
  migrateDefaultGalleryV20,
  migrateDefaultGalleryV21,
  defaultsBeforeWave27g,
  migrateWave27gPictures,
  defaultsBeforeBatch18Pictures,
  migrateBatch18Pictures,
  defaultsBeforeBatch2NinePictures,
  migrateBatch2NinePictures,
  defaultsBeforeBatch3FivePictures,
  migrateBatch3FivePictures,
  defaultsBeforeWave10Pictures,
  defaultsBeforeSpokenVocabulary,
  migrateDefaultBodyLink,
  migrateDefaultBodyPainScale,
  migrateDefaultClinicPack,
  migrateV10StockBoards,
  migrateDefaultPastelColorScheme,
  migrateDefaultSpokenVocabulary,
  migrateIceWaterCard,
  migrateDefaultMedicalLink,
  migrateConfirmedPictureChoices,
  migrateReviewedPictures,
  defaultsBeforeReviewedStaticPictures,
  migrateReviewedStaticPictures,
  migrateDownstairsAndColdDrink,
  migrateDefaultNurse,
  migrateReviewedDefaultGallery
} from './common/communicationSupport/defaultGalleryMigration';

localForage.config({
  name: 'cboard',
  storeName: 'cboard_store'
});

/**
 * Creates a storage wrapper that migrates data from old storage to new storage.
 *
 * @param {Object} oldStorage - The legacy storage engine (localStorage)
 * @param {Object} newStorage - The new storage engine (localForage/IndexedDB)
 * @returns {Object} A storage engine compatible with redux-persist
 */
export const createMigratingStorage = (oldStorage, newStorage, protectRoot = false) => ({
  /**
   * Retrieves a value from storage, migrating from old to new if necessary.
   * Called by redux-persist on app initialization.
   */
  async getItem(key) {
    const guardedRoot = protectRoot && key === 'persist:root';
    // redux-persist interprets *any* falsy value as a clean install. Only
    // absence (null/undefined) is evidence that it is safe to initialize.
    const requireSerializedRoot = value => {
      if (guardedRoot && (typeof value !== 'string' || !value.length))
        throw new Error('Invalid persisted root');
    };
    try {
      const newValue = await newStorage.getItem(key);
      if (newValue !== null && newValue !== undefined) {
        requireSerializedRoot(newValue);
        return newValue;
      }
    } catch (err) {
      console.warn('Cboard: IndexedDB read failed', err);
      appInsights.trackException({
        exception: err,
        properties: { key, step: 'indexeddb_read' }
      });
      // Unknown is not empty. A legacy snapshot may predate offline edits.
      if (guardedRoot) throw err;
    }

    try {
      const oldValue = await oldStorage.getItem(key);
      if (oldValue !== null && oldValue !== undefined) {
        requireSerializedRoot(oldValue);
        console.log(
          `Cboard: Migrating ${key} from localStorage to IndexedDB...`
        );
        appInsights.trackEvent({
          name: 'StorageMigration_Started',
          properties: { key }
        });
        try {
          await newStorage.setItem(key, oldValue);
          // A completed migration must leave at least one confirmed copy.
          if (guardedRoot && (await newStorage.getItem(key)) !== oldValue)
            throw new Error('Board migration readback mismatch');
          console.log(`Cboard: Successfully migrated ${key}`);
          appInsights.trackEvent({
            name: 'StorageMigration_Success',
            properties: { key }
          });
          await oldStorage.removeItem(key);
          console.log(`Cboard: Cleaned up ${key} from localStorage`);
          appInsights.trackEvent({
            name: 'StorageMigration_Cleanup',
            properties: { key }
          });
        } catch (writeErr) {
          console.warn('Cboard: Migration write failed', writeErr);
          appInsights.trackException({
            exception: writeErr,
            properties: { key, step: 'migration_write' }
          });
        }
        return oldValue;
      }
    } catch (err) {
      console.warn('Cboard: localStorage read failed', err);
      appInsights.trackException({
        exception: err,
        properties: { key, step: 'localstorage_read' }
      });
      if (guardedRoot) throw err;
    }

    return null;
  },

  /**
   * Saves a value to storage.
   * Called by redux-persist whenever Redux state changes.
   */
  async setItem(key, value) {
    return await newStorage.setItem(key, value);
  },

  /**
   * Removes a value from storage.
   * Called by redux-persist when purging state.
   */
  async removeItem(key) {
    return await newStorage.removeItem(key);
  }
});

// Serialize the existing backend, including removals, so an older root write
// cannot finish after a newer one. Each caller still observes its own failure.
const orderedBackends = new WeakMap();
export function createOrderedStorage(backend) {
  if (orderedBackends.has(backend)) return orderedBackends.get(backend);
  let tail = Promise.resolve();
  const enqueue = operation => {
    const result = tail.then(operation);
    tail = result.catch(() => {});
    return result;
  };
  const storage = {
    getItem: key => enqueue(() => backend.getItem(key)),
    setItem: (key, value) =>
      enqueue(async () => {
        const result = await backend.setItem(key, value);
        if (result === false)
          throw new Error('Persistence backend rejected the write');
        return result;
      }),
    removeItem: key => enqueue(() => backend.removeItem(key))
  };
  orderedBackends.set(backend, storage);
  return storage;
}

const latestGalleryDefaults = [...DEFAULT_BOARDS.advanced, ...DEFAULT_BOARDS.picSeePal];
const galleryDefaultsV25 = defaultsBeforeBatch3FivePictures(latestGalleryDefaults);
const galleryDefaultsV24 = defaultsBeforeBatch2NinePictures(galleryDefaultsV25);
const currentGalleryDefaults = defaultsBeforeBatch18Pictures(galleryDefaultsV24);
const galleryDefaults = defaultsBeforeReviewedStaticPictures(currentGalleryDefaults);
const galleryDefaultsV19 = defaultsBeforeGalleryV19(galleryDefaults, V19_CALL_FAMILY_IMAGE);
const galleryDefaultsV18 = defaultsBeforeGalleryV19(galleryDefaults);
const advancedDefaultsV18 = defaultsBeforeGalleryV19(
  defaultsBeforeReviewedStaticPictures(
    defaultsBeforeBatch18Pictures(
      defaultsBeforeBatch2NinePictures(
        defaultsBeforeBatch3FivePictures(DEFAULT_BOARDS.advanced)
      )
    )
  )
);
const picSeePalDefaultsV18 = defaultsBeforeGalleryV19(DEFAULT_BOARDS.picSeePal);
const advancedDefaultsV17 = defaultsBeforeGalleryV18(advancedDefaultsV18);
const picSeePalDefaultsV17 = defaultsBeforeGalleryV18(picSeePalDefaultsV18);
const advancedDefaultsBeforeWave27g = defaultsBeforeWave27g(advancedDefaultsV17);
const advancedDefaultsBeforeClinicPack = defaultsBeforeClinicPack(
  advancedDefaultsV17
);
const defaultsBeforeWave10 = defaultsBeforeWave10Pictures(
  advancedDefaultsBeforeClinicPack
);
const previousAdvancedDefaults = defaultsBeforeSpokenVocabulary(
  defaultsBeforeWave10
);

export const boardMigrations = {
  0: state => {
    return {
      ...state,
      board: {
        ...state.board,
        boards: [...state.board.boards, ...DEFAULT_BOARDS.picSeePal]
      }
    };
  },
  1: state => ({
    ...state,
    board: {
      ...state.board,
      syncMeta: state.board?.syncMeta ?? {}
    }
  }),
  2: state => migrateReviewedDefaultGallery(state, previousAdvancedDefaults),
  3: state => migrateDefaultNurse(state, previousAdvancedDefaults),
  4: state => migrateDefaultNurse(state, previousAdvancedDefaults),
  5: state =>
    migrateDownstairsAndColdDrink(
      state,
      previousAdvancedDefaults,
      advancedDefaultsV17
    ),
  6: state =>
    migrateReviewedPictures(state, [
      ...previousAdvancedDefaults,
      ...picSeePalDefaultsV17
    ]),
  7: state =>
    migrateReviewedPictures(
      state,
      [...previousAdvancedDefaults, ...picSeePalDefaultsV17],
      7
    ),
  8: state =>
    migrateReviewedPictures(
      state,
      [...previousAdvancedDefaults, ...picSeePalDefaultsV17],
      8
    ),
  9: state =>
    migrateConfirmedPictureChoices(state, [
      ...previousAdvancedDefaults,
      ...picSeePalDefaultsV17
    ]),
  10: state => migrateDefaultMedicalLink(state, previousAdvancedDefaults),
  11: state => migrateReviewedPictures(state, previousAdvancedDefaults, 11),
  12: state => migrateDefaultBodyLink(state, previousAdvancedDefaults),
  13: state => migrateDefaultSpokenVocabulary(state, defaultsBeforeWave10),
  14: state =>
    migrateDefaultPastelColorScheme(
      migrateDefaultBodyPainScale(state, defaultsBeforeWave10),
      defaultsBeforeWave10
    ),
  15: state =>
    migrateReviewedPictures(state, advancedDefaultsBeforeClinicPack, 15),
  // Runs idempotently at v16 so both v14/v15 installations and a2a734ba@v15 installations
  // (which skipped placeholder slot 14) receive spoken polish, cold/ice water distinction,
  // pain scale, pastel scheme, and clinic pack.
  16: state =>
    migrateDefaultClinicPack(
      migrateDefaultPastelColorScheme(
        migrateDefaultBodyPainScale(
          migrateIceWaterCard(
            migrateReviewedPictures(
              migrateDefaultSpokenVocabulary(
                migrateV10StockBoards(state, advancedDefaultsBeforeClinicPack),
                advancedDefaultsBeforeWave27g
              ),
              advancedDefaultsBeforeWave27g,
              16
            ),
            advancedDefaultsBeforeWave27g
          ),
          advancedDefaultsBeforeWave27g
        ),
        advancedDefaultsBeforeWave27g
      ),
      advancedDefaultsBeforeWave27g
    ),
  17: state => migrateWave27gPictures(state, advancedDefaultsV17),
  18: state => migrateDefaultGalleryV18(state, galleryDefaultsV18),
  19: state => migrateDefaultGalleryV19(state, galleryDefaultsV19),
  20: state => migrateDefaultGalleryV20(state, galleryDefaults),
  21: state => migrateDefaultGalleryV21(state),
  22: state => migrateDefaultGalleryV19(state, galleryDefaults, V19_CALL_FAMILY_IMAGE),
  23: state => migrateReviewedStaticPictures(state, currentGalleryDefaults),
  24: state => migrateBatch18Pictures(state, galleryDefaultsV24),
  25: state => migrateBatch2NinePictures(state, galleryDefaultsV25),
  26: state => migrateBatch3FivePictures(state, latestGalleryDefaults)
};

// isSyncing describes a sync in flight in the current JS process, so a
// rehydrated value is stale by definition and must never come back as true.
export const boardSyncTransform = createTransform(
  null,
  outboundState => ({ ...outboundState, isSyncing: false }),
  { whitelist: ['board'] }
);

export function createPersistenceContext({
  demoMode = false,
  storage,
  legacyStorage = localStorage
} = {}) {
  const strictStorage = createOrderedStorage(
    storage || (demoMode ? createAsyncMemoryStorage() : localForage)
  );
  let unavailable = false;
  const protectRoot = () => { unavailable = true; };
  const guarded = {
    ...strictStorage,
    setItem(key, value) {
      if (unavailable && key === 'persist:root')
        return Promise.reject(new Error('Board storage was not restored'));
      return strictStorage.setItem(key, value);
    }
  };
  const persistenceStorage = demoMode
    ? guarded
    : createMigratingStorage(legacyStorage, guarded, true);
  const migrate = createMigrate(boardMigrations, { debug: false });
  const rootConfig = {
    key: 'root',
    storage: persistenceStorage,
    blacklist: ['language'],
    version: 26,
    async migrate(state, version) {
      // redux-persist treats a fulfilled read as safe to write back, even for
      // valid JSON whose board slice cannot be used by the board reducer.
      if (state && (Object.prototype.hasOwnProperty.call(state, 'board') ||
          state._persist?.version >= 16)) {
        const boards = state.board?.boards;
        if (!Array.isArray(boards) ||
            boards.some(board => !board || typeof board !== 'object' || Array.isArray(board) ||
              (board.tiles != null && !Array.isArray(board.tiles)))) {
          throw new Error('Cannot restore persisted boards');
        }
      }
      return migrate(state, version);
    },
    transforms: [boardSyncTransform]
  };
  return { rootConfig, strictStorage, protectRoot, isRootUnavailable: () => unavailable };
}

export default function createReducer(options = {}) {
  const persistence = options.persistence || createPersistenceContext(options);
  const { rootConfig } = persistence;
  const languagePersistConfig = {
    key: 'language',
    storage: rootConfig.storage,
    blacklist: ['langsFetched']
  };

  const reduce = persistCombineReducers(rootConfig, {
    app: appReducer,
    language: persistReducer(languagePersistConfig, languageProviderReducer),
    speech: speechProviderReducer,
    board: boardReducer,
    communicator: communicatorReducer,
    scanner: scannerProviderReducer,
    notification: notificationsReducer,
    subscription: subscriptionProviderReducer
  });
  return (state, action) => {
    // redux-persist also reports parse, migration and its own five-second
    // timeout failures here. Seal this boot before the first automatic write.
    if (action.type === REHYDRATE && action.key === rootConfig.key && action.err)
      persistence.protectRoot?.();
    return reduce(state, action);
  };
}
