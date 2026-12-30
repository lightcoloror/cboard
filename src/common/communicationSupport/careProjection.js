import { createBoardDTO } from './dto';

export function projectCareBoards(
  snapshot,
  image = asset =>
    asset.builtinImage ? '' : `data:${asset.type};base64,${asset.data}`
) {
  if (snapshot.locked) return [];
  const resources = Object.values(snapshot.resources || {}).filter(
    r => !r.deleted
  );
  const tiles = new Map(
    resources.filter(r => r.kind === 'tile').map(r => [r.id, r])
  );
  return resources
    .filter(r => r.kind === 'board')
    .map(board =>
      createBoardDTO({
        id: board.id,
        name: board.value.name || '患者图板',
        tiles: (board.value.tileIds || [])
          .map(id => tiles.get(id))
          .filter(Boolean)
          .map(tile => ({
            id: tile.id,
            label: tile.value.label,
            vocalization: tile.value.vocalization || tile.value.label,
            loadBoardId: tile.value.loadBoardId || '',
            keyPath: tile.value.keyPath || '',
            backgroundColor: tile.value.backgroundColor || '',
            communication: tile.value.communication || {},
            image: snapshot.media[tile.value.mediaId]
              ? image(snapshot.media[tile.value.mediaId])
              : tile.value.builtinImage
              ? image({ builtinImage: tile.value.builtinImage })
              : '',
            pictogramAttribution: tile.value.pictogramAttribution || null
          })),
        orderedTileIds: board.value.tileIds
      })
    );
}

// Persist only the resources the editor actually changed, with the revision
// it saw. A second tab may sync a different board while an image is decoded.
export function careBoardChanges(snapshot, before, after) {
  const index = boards => {
    const result = new Map();
    for (const source of boards) {
      const board = createBoardDTO(source);
      result.set('board:' + board.id, [board.name, board.layout.tileIds]);
      for (const tile of board.tiles) result.set('tile:' + tile.id, tile);
    }
    return result;
  };
  const previous = index(before);
  const next = index(after);
  const changes = {};
  for (const key of new Set([...previous.keys(), ...next.keys()])) {
    if (JSON.stringify(previous.get(key)) === JSON.stringify(next.get(key)))
      continue;
    const resource = snapshot.resources[key];
    changes[key] = { version: resource?.version || 0, value: resource?.value };
  }
  return changes;
}

export async function queueCareBoards(engine, boards, readImage, changes) {
  const wantedBoards = new Set(),
    wantedTiles = new Set();
  for (const sourceBoard of boards) {
    // CBoard UI callbacks return native boards with flat communication hints.
    // Reuse the shared DTO adapter before queuing, so private people retain
    // their category and cannot fall through to public matching after restore.
    const board = createBoardDTO(sourceBoard);
    wantedBoards.add(board.id);
    for (const tile of board.tiles || []) {
      wantedTiles.add(tile.id);
      const key = `tile:${tile.id}`;
      if (changes && !changes[key]) continue;
      const current = engine.view().resources[key];
      const base = changes ? changes[key] : current;
      const value = {
        ...(base?.value || {}),
        label: tile.label || tile.vocalization || '图卡'
      };
      for (const field of [
        'vocalization',
        'loadBoardId',
        'keyPath',
        'backgroundColor',
        'communication'
      ]) {
        if (Object.prototype.hasOwnProperty.call(tile, field))
          value[field] = tile[field];
      }
      if (tile.pictogramAttribution)
        value.pictogramAttribution = tile.pictogramAttribution;
      if (tile.image && readImage) {
        const asset = await readImage(tile.image);
        if (asset) {
          if (asset.builtinImage) {
            value.builtinImage = asset.builtinImage;
            delete value.mediaId;
          } else {
            delete value.builtinImage;
            const existing = Object.values(engine.view().media).find(
              m => m.sha256 === asset.sha256
            );
            const mediaId = existing
              ? existing.mediaId
              : `image-${asset.sha256}`;
            if (!engine.view().media[mediaId])
              await engine.addMedia({ ...asset, mediaId });
            value.mediaId = mediaId;
          }
        }
      }
      if (!current || JSON.stringify(current.value) !== JSON.stringify(value))
        await engine.edit('tile', tile.id, value, 'put', {
          baseVersion: base?.version
        });
    }
    const key = `board:${board.id}`;
    if (changes && !changes[key]) continue;
    const current = engine.view().resources[key];
    const tileIds =
      board.layout?.tileIds ||
      board.orderedTileIds ||
      board.tiles.map(t => t.id);
    const value = { name: board.name || '患者图板', tileIds };
    if (!current || JSON.stringify(current.value) !== JSON.stringify(value))
      await engine.edit('board', board.id, value, 'put', {
        baseVersion: changes?.[key]?.version
      });
  }
  for (const r of Object.values(engine.view().resources)) {
    const key = `${r.kind}:${r.id}`;
    if (r.deleted || !changes?.[key]?.version) continue;
    if (
      (r.kind === 'board' && !wantedBoards.has(r.id)) ||
      (r.kind === 'tile' && !wantedTiles.has(r.id))
    )
      await engine.edit(r.kind, r.id, null, 'delete', {
        baseVersion: changes[key].version
      });
  }
}
