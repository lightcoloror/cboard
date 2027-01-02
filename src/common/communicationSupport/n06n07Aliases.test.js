import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

import {
  getBackupHealthState,
  getBackupReminder,
  isNonStandaloneSafari,
  loadDeviceBackupMeta,
  recordDeviceDataMutation,
  recordVerifiedDeviceBackup
} from './storagePersistence';
import {
  PICTURE_LIBRARY_ARCHIVE_INTEGRITY_FAILED,
  buildLocalDeviceDataArchive,
  readPictureLibraryArchive,
  verifyPictureLibraryArchiveZip
} from '../../components/Settings/Export/PictureLibraryArchive.helpers';
import {
  findExistingImageSuggestions,
  isPersonalRealObjectToken
} from './existingImageSuggestions';
import {
  buildMeaningGroups,
  getNextSpotlightGroupIndex
} from './receiverSpotlight';
import {
  buildCommunicationTileCatalog,
  matchTextToCommunicationTiles
} from './symbolMatching';
import { getBundledAliasCandidateLinks } from './pictogramSemantics';
import defaultBoards from '../../api/boards.json';
import corePicSeePal from '../../api/corePicSeePal.json';

const DAY_MS = 24 * 60 * 60 * 1000;

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    snapshot: () => Object.fromEntries(map.entries())
  };
}

function asFile(bytes) {
  const start = bytes.byteOffset;
  const end = start + bytes.byteLength;
  return {
    arrayBuffer: async () => bytes.buffer.slice(start, end)
  };
}

describe('N06 backup 3-state, Safari detection, and isolated ZIP trial-read verification', () => {
  test('computes unbacked / healthy / stale states and feeds getBackupReminder accurately', () => {
    const storage = createMemoryStorage();
    const t0 = 100 * DAY_MS;

    recordDeviceDataMutation(t0, storage);
    const unbacked = getBackupHealthState({
      hasLocalData: true,
      meta: loadDeviceBackupMeta(storage),
      status: { persistence: 'not-granted', estimate: null },
      now: t0 + 1000
    });
    expect(unbacked.state).toBe('unbacked');
    expect(unbacked.label).toBe('未备份');
    expect(unbacked.changedSinceDeviceBackup).toBe(true);

    // Record verified backup -> healthy
    recordVerifiedDeviceBackup(
      { at: t0 + 2000, stats: { pictogramCount: 10 }, verified: true },
      storage
    );
    const healthy = getBackupHealthState({
      hasLocalData: true,
      meta: loadDeviceBackupMeta(storage),
      status: { persistence: 'granted', estimate: null },
      now: t0 + 2 * DAY_MS
    });
    expect(healthy.state).toBe('healthy');
    expect(healthy.label).toBe('正常');
    expect(healthy.changedSinceDeviceBackup).toBe(false);
    expect(
      getBackupReminder({
        status: { persistence: 'granted' },
        hasLocalData: true,
        changedSinceDeviceBackup: healthy.changedSinceDeviceBackup,
        lastBackupAt: healthy.lastVerifiedBackupAt,
        now: t0 + 2 * DAY_MS
      })
    ).toBeNull();

    // Mutate data and pass 7 days -> stale + device-backup-due reminder
    recordDeviceDataMutation(t0 + 3 * DAY_MS, storage);
    const staleNow = t0 + 9 * DAY_MS;
    const stale = getBackupHealthState({
      hasLocalData: true,
      meta: loadDeviceBackupMeta(storage),
      status: { persistence: 'granted', estimate: null },
      now: staleNow
    });
    expect(stale.state).toBe('stale');
    expect(stale.label).toBe('过期提醒');
    expect(stale.changedSinceDeviceBackup).toBe(true);
    expect(
      getBackupReminder({
        status: { persistence: 'granted' },
        hasLocalData: true,
        changedSinceDeviceBackup: stale.changedSinceDeviceBackup,
        lastBackupAt: stale.lastVerifiedBackupAt,
        now: staleNow
      })
    ).toEqual({
      reason: 'device-backup-due',
      actions: ['export-board-obz', 'backup-device-zip']
    });
  });

  test('detects non-standalone Safari/iOS while staying silent on standalone PWA and Chrome', () => {
    const safariUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
    const chromeUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    expect(
      isNonStandaloneSafari(
        { userAgent: safariUa, standalone: false },
        { matchMedia: () => ({ matches: false }) }
      )
    ).toBe(true);
    expect(
      isNonStandaloneSafari(
        { userAgent: safariUa, standalone: true },
        { matchMedia: () => ({ matches: false }) }
      )
    ).toBe(false);
    expect(
      isNonStandaloneSafari(
        { userAgent: safariUa, standalone: false },
        { matchMedia: () => ({ matches: true }) }
      )
    ).toBe(false);
    expect(
      isNonStandaloneSafari(
        { userAgent: chromeUa, standalone: false },
        { matchMedia: () => ({ matches: false }) }
      )
    ).toBe(false);
  });

  test('passes isolated trial-read on valid backup ZIP and rejects corrupt/tampered ZIP without mutating workspace', async () => {
    localStorage.setItem('tuyujia-workspace-sentinel', 'untouched');
    const boards = [
      {
        id: 'food',
        name: '饮食',
        tiles: [{ id: 'water', label: '水', image: 'fixture://water.png' }]
      }
    ];
    const imageBytes = new Uint8Array([1, 2, 3, 4]);
    const built = await buildLocalDeviceDataArchive({
      boards,
      zipType: 'uint8array',
      readImage: async () => ({
        data: imageBytes,
        mediaType: 'image/png',
        size: imageBytes.byteLength
      })
    });

    // 1. Valid archive succeeds in memory without modifying localStorage
    const verified = await verifyPictureLibraryArchiveZip(built.content, {
      expectedScope: 'full'
    });
    expect(verified.ok).toBe(true);
    expect(verified.verifiedAssetCount).toBe(1);
    expect(verified.boardCount).toBe(1);

    // 2. Corrupt non-ZIP bytes rejected
    await expect(
      verifyPictureLibraryArchiveZip(new Uint8Array([0x50, 0x4b, 0xff, 0x00]))
    ).rejects.toMatchObject({ code: PICTURE_LIBRARY_ARCHIVE_INTEGRITY_FAILED });

    // 3. Missing referenced asset rejected
    const missingAssetZip = await JSZip.loadAsync(built.content);
    const assetPath = built.manifest.assets[0].path;
    missingAssetZip.remove(assetPath);
    const missingBytes = await missingAssetZip.generateAsync({
      type: 'uint8array'
    });
    await expect(
      verifyPictureLibraryArchiveZip(missingBytes)
    ).rejects.toMatchObject({ code: PICTURE_LIBRARY_ARCHIVE_INTEGRITY_FAILED });
    await expect(
      readPictureLibraryArchive({ file: asFile(missingBytes) })
    ).rejects.toThrow();

    // 4. Tampered media size rejected
    const tamperedSizeZip = await JSZip.loadAsync(built.content);
    tamperedSizeZip.file(assetPath, new Uint8Array([1, 2]));
    const tamperedSizeBytes = await tamperedSizeZip.generateAsync({
      type: 'uint8array'
    });
    await expect(
      verifyPictureLibraryArchiveZip(tamperedSizeBytes)
    ).rejects.toMatchObject({ code: PICTURE_LIBRARY_ARCHIVE_INTEGRITY_FAILED });

    // 5. Path traversal entry rejected
    const traversalZip = await JSZip.loadAsync(built.content);
    traversalZip.file('../escape.txt', 'bad');
    const traversalBytes = await traversalZip.generateAsync({
      type: 'uint8array'
    });
    await expect(
      verifyPictureLibraryArchiveZip(traversalBytes)
    ).rejects.toMatchObject({ code: PICTURE_LIBRARY_ARCHIVE_INTEGRITY_FAILED });

    // Sentinel proves workspace state was never overwritten
    expect(localStorage.getItem('tuyujia-workspace-sentinel')).toBe(
      'untouched'
    );
    localStorage.removeItem('tuyujia-workspace-sentinel');
  });
});

describe('N07 existing-image triage and fullscreen meaning-group spotlight', () => {
  const catalog = buildCommunicationTileCatalog(defaultBoards.advanced);

  test('prioritizes personal private images and public aliases before photo/AI and flags personal objects', () => {
    const personalPref = {
      boardId: 'root',
      tileId: 'custom-mug',
      label: '爸爸的保温杯',
      image: 'data:image/png;base64,iVBORw0KGgo='
    };
    const result = findExistingImageSuggestions('保温杯', {
      tileCatalog: catalog,
      fallbackCatalog: catalog,
      personalImagePreferences: [personalPref],
      limit: 3
    });
    expect(result.preferPhoto).toBe(true);
    expect(result.suggestions.length).toBeGreaterThan(0);
    expect(result.suggestions.length).toBeLessThanOrEqual(3);
    expect(result.suggestions[0].sourceScope).toBe('personal');
    expect(result.suggestions[0].sourceBadge).toBe('个人私图');
    expect(result.suggestions[0].image).toBe(personalPref.image);

    const aliasResult = findExistingImageSuggestions('指俾我睇', {
      tileCatalog: catalog,
      fallbackCatalog: catalog,
      limit: 3
    });
    expect(aliasResult.suggestions.length).toBeGreaterThan(0);
    expect(aliasResult.suggestions[0].image).toBe(
      '/symbols/arasaac/picinterpreter-care/6612.png'
    );
    expect(isPersonalRealObjectToken('老花镜')).toBe(true);
    expect(isPersonalRealObjectToken('听不懂')).toBe(false);
  });

  test('binds negation + action and degree + sensation into atomic spotlight groups', () => {
    const visibleItems = [
      { index: 0, item: { label: '我' }, row: { originalToken: '我' } },
      { index: 1, item: { label: '不要' }, row: { originalToken: '不要' } },
      { index: 2, item: { label: '喝水' }, row: { originalToken: '喝水' } },
      {
        index: 3,
        item: { label: '，', image: '/symbols/tuyujia/clause-pause.svg' },
        row: { originalToken: '，' }
      },
      { index: 4, item: { label: '很' }, row: { originalToken: '很' } },
      { index: 5, item: { label: '疼' }, row: { originalToken: '疼' } }
    ];
    const { groups, itemIndexToGroup } = buildMeaningGroups(visibleItems);
    expect(groups).toHaveLength(3);
    expect(groups[0].itemIndices).toEqual([0]);
    expect(groups[1].itemIndices).toEqual([1, 2]);
    expect(groups[1].label).toBe('不要喝水');
    expect(groups[2].itemIndices).toEqual([4, 5]);
    expect(groups[2].label).toBe('很疼');
    expect(itemIndexToGroup.get(1)).toBe(itemIndexToGroup.get(2));
    expect(itemIndexToGroup.has(3)).toBe(false);
    expect(getNextSpotlightGroupIndex(0, 1, groups.length)).toBe(1);
    expect(getNextSpotlightGroupIndex(2, 1, groups.length)).toBe(2);
    expect(getNextSpotlightGroupIndex(0, -1, groups.length)).toBe(0);
  });
});

describe('Wave 27 70-item zero-draw ledger closure and 23 alias mappings', () => {
  const fullBoards = [...defaultBoards.advanced, ...corePicSeePal];

  test.each([
    ['指俾我睇', '/symbols/arasaac/picinterpreter-care/6612.png', '/symbols/arasaac/picinterpreter-care/6612.png'],
    ['少少', '/symbols/mulberry/little.svg', '/symbols/mulberry/little.svg'],
    ['唔要', '/symbols/tuyujia/decline.svg', '/symbols/tuyujia/decline.svg'],
    ['加满', '/symbols/tuyujia/fill-up-static.svg', '/symbols/tuyujia/fill-up-static.svg'],
    ['唔啱', '/symbols/arasaac/picinterpreter-care/22198.png', '/symbols/arasaac/picinterpreter-care/22198.png'],
    ['听晚', '/symbols/mulberry/tuyujia-b1-tomorrow-night.png', '/symbols/mulberry/tuyujia-b1-tomorrow-night.png'],
    ['停低', '/symbols/arasaac/picinterpreter-care/7196.png', '/symbols/tuyujia/clinic/clinic-pause.svg'],
    ['等阵', '/symbols/arasaac/picinterpreter-care/36914.png', '/symbols/arasaac/toWait.png'],
    ['写低', '/symbols/arasaac/picinterpreter-care/2380.png', '/symbols/mulberry/pen_and_paper.svg'],
    ['体检', '/symbols/mulberry/stethoscope.svg', '/symbols/mulberry/stethoscope.svg'],
    ['抖吓', '/symbols/arasaac/toRest.png', '/symbols/arasaac/toRest.png'],
    ['唞唔到气', '/symbols/tuyujia/breathing-hard.webp', '/symbols/tuyujia/breathing-hard.webp'],
    ['听唔明', '/symbols/tuyujia/dont-understand.svg', '/symbols/tuyujia/dont-understand.svg'],
    ['好冻', '/symbols/tuyujia/cold.svg', '/symbols/tuyujia/cold.svg'],
    ['拧头', '/symbols/tuyujia/shake-no.webp', '/symbols/tuyujia/shake-no.webp'],
    ['帮吓我', '/symbols/tuyujia/help-me.webp', '/symbols/tuyujia/help-me.webp'],
    ['慢啲讲', '/symbols/tuyujia/slow-down.webp', '/symbols/tuyujia/slow-down.webp'],
    ['讲多一次', '/symbols/tuyujia/say-again.webp', '/symbols/tuyujia/say-again.webp']
  ])(
    'matches zero-draw Cantonese/synonym alias "%s" -> %s',
    (term, expectedMatchImage, expectedCandidateImage) => {
      const matched = matchTextToCommunicationTiles(term, fullBoards);
      const hit = (matched.matches || []).find(
        entry => entry.tile && entry.tile.tile?.image
      );
      expect(hit).toBeTruthy();
      expect(hit.tile.tile.image).toBe(expectedMatchImage);

      const bundled = getBundledAliasCandidateLinks(term);
      expect(
        bundled.some(c => c.item.tile.image === expectedCandidateImage)
      ).toBe(true);
    }
  );

  test('closes exact 47 verified + 23 deprecated-mapped = 70 records in ledger without forging blind scores', () => {
    const ledgerPath = path.resolve(
      __dirname,
      '../../../scripts/aac-symbol-ledger.json'
    );
    const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    const triaged = Object.entries(ledger.records).filter(
      ([, rec]) => rec.triage20270102
    );
    const closed = triaged.filter(
      ([, rec]) => rec.triage20270102.category === 'closed_verified'
    );
    const deprecated = triaged.filter(
      ([, rec]) => rec.triage20270102.category === 'deprecated_mapped'
    );
    expect(closed).toHaveLength(47);
    expect(deprecated).toHaveLength(23);
    expect(triaged).toHaveLength(70);
    expect(ledger.triage20270102Summary.totalZeroDrawClosed).toBe(70);

    for (const [, rec] of triaged) {
      expect(rec.humanReviewed).toBe(false);
      expect(rec.blindScore?.kind).not.toBe('human');
      expect(rec.triage20270102.remakeRequired).toBe(false);
    }
  });
});
