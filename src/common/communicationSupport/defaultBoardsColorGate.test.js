import boardsFixture from '../../api/boards.json';
import zhMessages from '../../translations/zh-CN.communication';
import {
  ALLOWED_PASTEL_CARD_HEX_SET,
  PASTEL_FOLDER_CONTAINER_HEX,
  normalizeHexColor,
  validatePastelOpticalGate
} from './pastelColorGate';

const boards = boardsFixture.advanced;

function tileLabel(tile) {
  return tile.label || zhMessages[tile.labelKey] || '';
}

describe('U6-T02 Default 48 boards full pastel color & folder decoupling gate', () => {
  test('all 48 default boards have 0 missing/white/legacy colors, 100% #E3ECE9 folders, and 100% valid 8-pastel word cards', () => {
    expect(boards).toHaveLength(48);
    let folderCount = 0;
    let cardCount = 0;

    for (const board of boards) {
      for (const tile of board.tiles) {
        const isFolder = Boolean(tile.loadBoard);
        const hex = normalizeHexColor(tile.backgroundColor);
        expect(hex).not.toBe('');
        expect(hex).not.toBe('#FFFFFF');
        expect(hex).not.toBe('#FFF176');
        expect(hex).not.toBe('#BBDEFB');

        const gate = validatePastelOpticalGate(tile.backgroundColor, {
          isFolder
        });
        expect(gate.ok).toBe(true);

        if (isFolder) {
          folderCount += 1;
          expect(hex).toBe(PASTEL_FOLDER_CONTAINER_HEX);
          expect(ALLOWED_PASTEL_CARD_HEX_SET.has(hex)).toBe(false);
        } else {
          cardCount += 1;
          expect(ALLOWED_PASTEL_CARD_HEX_SET.has(hex)).toBe(true);
          expect(hex).not.toBe(PASTEL_FOLDER_CONTAINER_HEX);
        }
      }
    }

    expect(folderCount).toBe(51);
    expect(cardCount).toBe(973);
    const quickChat = boards.find(board => board.id === 'BJgYav2vp-');
    expect(quickChat.tiles).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'quick-call-action', backgroundColor: '#DCF2E1' }),
      expect.objectContaining({ id: 'quick-family', backgroundColor: '#FAF3C0' })
    ]));
  });

  test('enforces distinct polarity colors for affirmative vs modal vs negation on root, quick-chat, and core-words boards', () => {
    for (const boardId of ['root', 'BJgYav2vp-', 'pi-core-words-v1']) {
      const board = boards.find(b => b.id === boardId);
      expect(board).toBeDefined();
      const colorOf = label => {
        const hit = board.tiles.find(
          t => !t.loadBoard && tileLabel(t) === label
        );
        return hit ? normalizeHexColor(hit.backgroundColor) : null;
      };

      const affirm = colorOf('是') || colorOf('好');
      const modal = colorOf('要') || colorOf('我想');
      const neg = colorOf('不') || colorOf('不要');

      if (affirm && neg) expect(affirm).not.toBe(neg);
      if (modal && neg) expect(modal).not.toBe(neg);
      if (affirm && modal) expect(affirm).not.toBe(modal);
    }
  });

  test('uses dedicated folder-supplement.svg on root[43] and groups secondary folders at the top of unlocked subboards', () => {
    const root = boards.find(b => b.id === 'root');
    const supplementFolder = root.tiles.find(
      t => t.id === 'tuyujia-reviewed-common-link'
    );
    expect(supplementFolder).toMatchObject({
      image: '/symbols/tuyujia/folder-supplement.svg',
      backgroundColor: '#E3ECE9'
    });

    for (const boardId of [
      'r1-FTvnvaW',
      'rJ3FTw2D6b',
      'HkclK6DnDTb',
      'S1VlYTPnwTZ',
      'ry1eFpwhDp-',
      'S1uxKpvhPpb',
      'BJ5KawhwTZ'
    ]) {
      const subboard = boards.find(b => b.id === boardId);
      let seenButton = false;
      for (const tile of subboard.tiles) {
        if (!tile.loadBoard) {
          seenButton = true;
        } else {
          expect(seenButton).toBe(false);
        }
      }
    }
  });
});
