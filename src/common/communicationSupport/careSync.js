/* Shared Web/WeChat collaboration engine. Storage contains patient data: never log it. */
import { careMediaIds } from './careMediaValues.js';
import {
  GENERAL_PICTURE_BOARD_ID,
  areTilesDuplicate,
  isFolderTile,
  isManualMultiEntityTile
} from './tileDeduplication.cjs';
import { ensureTilePastelBackgroundColor } from './pastelColorGate';
const copy = value => JSON.parse(JSON.stringify(value));
const resourceKey = r => `${r.kind}:${r.id || r.resourceId}`;
const storageQueues = new WeakMap();
const libraryKind = kind => kind === 'board' || kind === 'tile';

function acceptResource(resources, resource) {
  const key = resourceKey(resource);
  const known = resources[key];
  if (
    !known ||
    resource.version > known.version ||
    (resource.version === known.version && !known.deleted && resource.deleted)
  )
    resources[key] = resource;
}

// Only re-key a new, unsubmitted family photo whose ID demonstrably belongs
// to another live card. Never retry a tombstone, private asset or ambiguous
// reference under a different identity. The content-derived ID bounds retries.
function separateNewPhoto(state, mediaId) {
  const asset = state.media[mediaId];
  if (asset.visibility === 'private' || !/^[a-f0-9]{64}$/.test(asset.sha256))
    return;
  const replacement = 'photo-' + asset.sha256;
  const resources = Object.values(state.resources);
  const ambiguous = op =>
    careMediaIds(op.value).some(id => id === mediaId || id === replacement);
  if (
    state.media[replacement] ||
    !resources.some(
      r => r.kind === 'tile' && !r.deleted && r.value?.mediaId === mediaId
    ) ||
    resources.some(r => careMediaIds(r).includes(replacement)) ||
    state.conflicts.some(c => ambiguous(c.operation)) ||
    state.originalUpdates?.some(ambiguous)
  )
    return;

  // Follow each new card from its first put, even across edits without a
  // photo. A broken chain stays ineligible. Stage all references together.
  const queue = state.queue.slice();
  let changed = false;
  const parents = new Map();
  for (const [index, op] of state.queue.entries()) {
    const ids = careMediaIds(op.value);
    if (ids.includes(replacement)) return;
    const key = resourceKey(op);
    const parent = parents.get(key);
    const local =
      op.kind === 'tile' &&
      op.action === 'put' &&
      !op.resolveAlternatives &&
      !state.resources[key] &&
      (parent === undefined
        ? op.baseVersion === 0 && op.libraryParent == null
        : parent &&
          op.libraryParent === parent.operationId &&
          op.baseVersion === parent.baseVersion + 1);
    parents.set(key, local ? op : null);
    if (!ids.includes(mediaId)) continue;
    if (!local || op.value.mediaId !== mediaId) return;
    const value = { ...op.value, mediaId: replacement };
    if (careMediaIds(value).includes(mediaId)) return;
    queue[index] = { ...op, value };
    changed = true;
  }
  if (!changed) return;
  const { uploadFailure, ...photo } = asset;
  const renamed = { ...photo, mediaId: replacement };
  const media = { ...state.media, [replacement]: renamed };
  delete media[mediaId];
  return { queue, media, renamed };
}

function checkReceipt(op, result) {
  const item = result?.conflict ? result.current : result?.resource;
  if (
    (!result?.conflict && !item) ||
    (result?.operationId != null && result.operationId !== op.operationId) ||
    (item &&
      (item.id !== op.resourceId ||
        (item.kind && item.kind !== op.kind) ||
        !Number.isSafeInteger(item.version) ||
        (!result.conflict && item.version <= op.baseVersion)))
  ) {
    throw new Error('同步结果未核对成功，已保留本机修改。');
  }
}

export function createCareSync({
  accountId,
  familyId,
  profileId,
  storage,
  request,
  newId,
  currentAccount,
  personalFavorites = false,
  changed = () => {}
}) {
  const key = `care-v1:${accountId}:${familyId}:${profileId}`;
  let state = {
    cursor: -1,
    resources: {},
    queue: [],
    conflicts: [],
    media: {},
    permissions: [],
    locked: false
  };
  if (!storageQueues.has(storage)) storageQueues.set(storage, new Map());
  const queues = storageQueues.get(storage);
  const serial = fn => {
    const run = async () => {
      checkAccount();
      const raw = await storage.get(key);
      if (raw) state = JSON.parse(raw);
      return fn();
    };
    const job = (queues.get(key) || Promise.resolve()).then(() =>
      storage.exclusive ? storage.exclusive(key, run) : run()
    );
    queues.set(key, job.catch(() => {}));
    return job;
  };
  const checkAccount = () => {
    if (currentAccount() !== accountId) {
      const e = new Error('账号已切换，请重新打开档案');
      e.status = 401;
      throw e;
    }
  };
  async function persist(next) {
    checkAccount();
    await storage.set(key, JSON.stringify(next));
    state = next;
    changed();
  }
  function checkEdit(kind) {
    checkAccount();
    const p = ['favorite', 'personalFavorite'].includes(kind)
      ? 'read'
      : kind === 'preference'
      ? 'preferences.edit'
      : 'library.edit';
    if (state.locked || (!state.localArchive && !state.permissions.includes(p)))
      throw new Error('当前档案未授予编辑权限');
  }
  function visible() {
    checkAccount();
    if (state.locked)
      return {
        ...copy(state),
        resources: {},
        media: {},
        queue: [],
        conflicts: []
      };
    const result = copy(state);
    for (const op of result.queue) {
      // Keep unsent edits for recovery, but never display them over a tombstone.
      if (result.resources[resourceKey(op)]?.deleted) continue;
      const alternatives = result.resources[resourceKey(op)]?.alternatives;
      result.resources[resourceKey(op)] = {
        id: op.resourceId,
        kind: op.kind,
        value: op.value,
        deleted: op.action === 'delete',
        version: op.baseVersion + 1,
        ...(alternatives && !op.resolveAlternatives ? { alternatives } : {}),
        pending: true
      };
    }
    return result;
  }
  async function queueEdit(
    next,
    kind,
    resourceId,
    value,
    action = 'put',
    options = {}
  ) {
    checkEdit(kind);
    const k = `${kind}:${resourceId}`;
    if (next.conflicts.some(c => resourceKey(c.operation) === k))
      throw new Error('请先处理此内容的同步冲突');
    const current = visible().resources[k];
    if (kind === 'handoff' && (current || action !== 'put'))
      throw new Error('交接留言需要单独新增，不能覆盖。');
    if (current && current.deleted)
      throw new Error('已删除内容不能恢复，请新建图卡');
    const operationId = await newId();
    if (next.queue.some(op => op.operationId === operationId))
      throw new Error('操作编号重复，请重试。');
    const previous = next.queue.filter(op => resourceKey(op) === k).pop();
    if (
      previous &&
      options.baseVersion != null &&
      options.baseVersion !== current.version
    )
      throw new Error('本机图板已有新修改，请核对后重试。');
    const collaborative =
      libraryKind(kind) &&
      action === 'put' &&
      (!previous || previous.libraryParent !== undefined);
    if (options.updateOriginal) {
      if (!state.owner || kind !== 'favorite' || !current?.source)
        throw new Error('仅家庭管理员可更新关联原收藏');
      next.originalUpdates = [
        ...(next.originalUpdates || []),
        {
          sharedOperationId: operationId,
          operationId: await newId(),
          action,
          sharedId: resourceId,
          baseVersion: current.source.version,
          ...(action === 'put' ? { value } : {})
        }
      ];
    }
    next.queue.push({
      operationId,
      kind,
      resourceId,
      action,
      baseVersion: options.baseVersion ?? current?.version ?? 0,
      ...(collaborative
        ? { libraryParent: previous?.operationId || null }
        : {}),
      ...(collaborative && options.resolveAlternatives
        ? { resolveAlternatives: true }
        : {}),
      ...(action === 'put' ? { value } : {})
    });
  }
  const api = `/care/profiles/${encodeURIComponent(profileId)}`;
  return {
    newMediaId: newId,
    view: visible,
    archive: () => {
      checkAccount();
      if (state.locked) throw new Error('该档案访问已撤销');
      return copy(state);
    },
    importPreview: preview =>
      serial(async () => {
        if (preview.restore) {
          checkAccount();
          if (
            preview.profileId !== profileId ||
            preview.familyId !== familyId ||
            state.locked
          )
            throw new Error('无法恢复到当前档案');
          const next = copy(state);
          for (const r of preview.resources) {
            const k = resourceKey(r);
            if (!next.resources[k]) next.resources[k] = r;
          }
          next.archiveResources = {
            ...(next.archiveResources || {}),
            ...Object.fromEntries(
              preview.resources.map(r => [resourceKey(r), r])
            )
          };
          for (const op of preview.queue) {
            if (!next.queue.some(q => q.operationId === op.operationId))
              next.queue.push(op);
          }
          next.originalUpdates = next.originalUpdates || [];
          for (const job of preview.originalUpdates || [])
            if (
              !next.originalUpdates.some(
                item => item.operationId === job.operationId
              )
            )
              next.originalUpdates.push(job);
          for (const c of preview.conflicts) {
            if (
              !next.conflicts.some(
                v => v.operation.operationId === c.operation.operationId
              )
            )
              next.conflicts.push(c);
          }
          for (const asset of preview.media)
            if (!next.media[asset.mediaId]) next.media[asset.mediaId] = asset;
          next.localArchive = true;
          next.relationship = preview.relationship || next.relationship;
          next.cursor = -1;
          await persist(next);
          return;
        }
        checkEdit('tile');
        const next = copy(state);
        for (const asset of preview.media) {
          if (!next.media[asset.mediaId])
            next.media[asset.mediaId] = { ...asset, pending: true };
        }
        for (const resource of preview.resources) {
          const k = `${resource.kind}:${resource.resourceId}`;
          if (next.resources[k] || next.queue.some(op => resourceKey(op) === k))
            continue;
          next.queue.push({
            ...resource,
            operationId: await newId(),
            action: 'put',
            baseVersion: 0
          });
        }
        next.migrations = {
          ...(next.migrations || {}),
          [preview.fingerprint]: { mapping: preview.mapping, at: Date.now() }
        };
        await persist(next);
      }),
    init: () =>
      serial(async () => {
        checkAccount();
        const raw = await storage.get(key);
        if (raw) {
          const loaded = JSON.parse(raw);
          state = loaded;
        }
        changed();
        return visible();
      }),
    edit: (kind, resourceId, value, action, options) =>
      serial(async () => {
        const next = copy(state);
        await queueEdit(next, kind, resourceId, value, action, options);
        await persist(next);
      }),
    // A single storage write makes the image, card and board link durable
    // together. Read the board inside the same profile lock as the writes.
    addBoardTile: (boardId, tileId, value, media) =>
      serial(async () => {
        checkEdit('tile');
        const { resources, media: visibleMedia } = visible();
        const board = resources['board:' + boardId]?.value || {
          name: '常用图板',
          tileIds: []
        };
        if (resources['tile:' + tileId] || board.tileIds.includes(tileId))
          throw new Error('图卡或图片编号重复，请重试。');
        if (media?.mediaId !== value.mediaId || (media && !media.mediaId))
          throw new Error('图片与图卡不匹配，请重新选择。');
        const next = copy(state);
        let card = ensureTilePastelBackgroundColor(value, { boardId });
        let candidateMedia = media || null;
        if (media) {
          // Match the board editor's family image keys before either device
          // goes online. A temporary picker ID must never decide which bytes
          // a shared card displays. Existing private media keeps its own key.
          const addressed =
            !media.localOnly && media.visibility !== 'private' &&
            /^[a-f0-9]{64}$/.test(media.sha256);
          const mediaId = addressed ? `image-${media.sha256}` : media.mediaId;
          const cached = next.media[mediaId];
          if (
            cached &&
            (!addressed ||
              cached.visibility === 'private' ||
              cached.sha256 !== media.sha256 ||
              cached.type !== media.type ||
              cached.data !== media.data)
          )
            throw new Error('图片编号重复，请重新选择。');
          candidateMedia = cached || { ...media, mediaId };
          card = { ...value, mediaId };
        } else if (card?.mediaId) {
          candidateMedia = visibleMedia?.[card.mediaId] || next.media[card.mediaId] || null;
        }
        if (card && !isFolderTile(card) && !isManualMultiEntityTile(card)) {
          const boardsToCheck = [
            { id: boardId, tileIds: Array.isArray(board.tileIds) ? board.tileIds : [] }
          ];
          if (boardId === GENERAL_PICTURE_BOARD_ID) {
            for (const resource of Object.values(resources)) {
              if (
                resource &&
                resource.kind === 'board' &&
                !resource.deleted &&
                resource.id !== boardId &&
                Array.isArray(resource.value?.tileIds)
              ) {
                boardsToCheck.push({
                  id: resource.id,
                  tileIds: resource.value.tileIds
                });
              }
            }
          }
          for (const candidateBoard of boardsToCheck) {
            for (const existingId of candidateBoard.tileIds) {
              const existing = resources['tile:' + existingId];
              if (!existing || existing.deleted || !existing.value) continue;
              const existingMedia = existing.value.mediaId
                ? visibleMedia?.[existing.value.mediaId] ||
                  next.media[existing.value.mediaId] ||
                  null
                : null;
              if (
                areTilesDuplicate(card, existing.value, {
                  aMedia: candidateMedia,
                  bMedia: existingMedia
                })
              ) {
                return {
                  reused: true,
                  tileId: existing.id,
                  boardId: candidateBoard.id
                };
              }
            }
          }
        }
        if (media && !next.media[card.mediaId]) {
          next.media[card.mediaId] = {
            ...media,
            mediaId: card.mediaId,
            pending: true
          };
        }
        await queueEdit(next, 'tile', tileId, card);
        await queueEdit(next, 'board', boardId, {
          ...board,
          tileIds: [...board.tileIds, tileId]
        });
        await persist(next);
      }),
    resolveOriginal: (operationId, choice) =>
      serial(async () => {
        checkEdit('favorite');
        const next = copy(state);
        const job = (next.originalUpdates || []).find(
          item => item.operationId === operationId
        );
        if (!job) return;
        if (choice === 'server')
          next.originalUpdates = next.originalUpdates.filter(
            item => item !== job
          );
        else if (choice === 'local' && job.current && !job.current.deleted) {
          job.baseVersion = job.current.version;
          job.operationId = await newId();
          delete job.error;
          delete job.current;
        } else
          throw new Error('原收藏已删除或共享版本已变化，请核对后重新编辑');
        await persist(next);
      }),
    addMedia: media =>
      serial(async () => {
        checkEdit('favorite');
        const next = copy(state);
        next.media[media.mediaId] = { ...media, pending: true };
        await persist(next);
      }),
    resolve: (operationId, choice) =>
      serial(async () => {
        const conflict = state.conflicts.find(
          c => c.operation.operationId === operationId
        );
        if (!conflict) return;
        checkEdit(conflict.operation.kind);
        const next = copy(state);
        const k = resourceKey(conflict.operation);
        const current = next.resources[k] || conflict.current;
        if (choice === 'local' && current?.deleted)
          throw new Error('云端已删除，请另建图卡');
        if (!['local', 'server'].includes(choice))
          throw new Error('请选择保留哪一版');
        next.conflicts = next.conflicts.filter(
          c => c.operation.operationId !== operationId
        );
        // Later edits of this same resource depend on the conflicting base.
        const dependents = next.queue.filter(op => resourceKey(op) === k);
        if (
          choice === 'server' &&
          libraryKind(conflict.operation.kind) &&
          dependents.length
        ) {
          // The caregiver only saw this one conflicting edit. Surface the
          // successor separately instead of discarding an unseen photo/edit.
          const [operation] = dependents;
          next.queue = next.queue.filter(op => op !== operation);
          next.conflicts.push({ operation, current });
          await persist(next);
          return;
        }
        next.queue = next.queue.filter(op => resourceKey(op) !== k);
        if (choice === 'local') {
          const latest =
            dependents[dependents.length - 1] || conflict.operation;
          const note = latest.kind === 'handoff';
          // A stale selection must not confirm a different set of choices.
          const { resolveAlternatives, ...retry } = latest;
          next.queue.push({
            ...retry,
            operationId: await newId(),
            ...(note ? { resourceId: await newId() } : {}),
            ...(latest.libraryParent !== undefined
              ? { libraryParent: null }
              : {}),
            baseVersion: note ? 0 : conflict.current?.version || 0
          });
        }
        await persist(next);
      }),
    sync: ({ skipMediaUploads = false, automatic = false } = {}) =>
      serial(async () => {
        checkAccount();
        try {
          // Every delta response includes current grants. A restored server can
          // invalidate a cursor; recover once with a full snapshot, retaining edits.
          let full = state.cursor < 0;
          let snapshot;
          try {
            snapshot = await request(
              full ? api : `${api}?since=${state.cursor}`,
              'GET'
            );
          } catch (e) {
            if (e.status !== 400 || e.data?.code !== 'INVALID_CURSOR') throw e;
            full = true;
            snapshot = await request(api, 'GET');
          }
          checkAccount();
          if (
            snapshot.familyId !== familyId ||
            (snapshot.id && snapshot.id !== profileId)
          )
            throw new Error('档案空间不匹配');
          // Only an explicit INVALID_CURSOR followed by a full read may rewind.
          if (!full && snapshot.cursor < state.cursor) return visible();
          let next = copy(state);
          next.permissions = snapshot.permissions;
          next.owner = snapshot.owner === true;
          next.localArchive = false;
          next.locked = false;
          next.status = 'ready';
          next.entitlements = snapshot.entitlements || null;
          next.relationship = snapshot.relationship || null;
          next.cursor = snapshot.cursor;
          if (full) next.resources = {};
          if (full && next.archiveResources)
            next.resources = { ...next.archiveResources };
          snapshot.resources.forEach(r => acceptResource(next.resources, r));
          await persist(next);
          if (personalFavorites) {
            const own = await request(`${api}/favorites`, 'GET');
            checkAccount();
            next = copy(state);
            for (const r of own.items || [])
              acceptResource(next.resources, {
                ...r,
                kind: 'personalFavorite'
              });
            await persist(next);
          }
          const canUpload = !next.entitlements || next.entitlements.syncWrite;
          let mediaUploadError;
          const quotaPaused = automatic && state.mediaQuotaPaused;
          const uploads = Object.entries(state.media);
          const retryCollision = async mediaId => {
            const change = separateNewPhoto(state, mediaId);
            if (!change) return false;
            const { queue, media, renamed } = change;
            await persist({ ...state, queue, media });
            uploads.push([renamed.mediaId, renamed]);
            return true;
          };
          for (const [mediaId, asset] of uploads) {
            if (asset.localOnly) continue;
            if (skipMediaUploads || quotaPaused) break;
            if (!canUpload) break;
            if (!asset.pending) continue;
            checkEdit('favorite');
            if (automatic && asset.uploadFailure) {
              // A later snapshot can prove ownership after an older client
              // paused this ID. Never automatically resubmit the rejected ID.
              const { status, code } = asset.uploadFailure;
              if (
                status === 409 &&
                code === 'MEDIA_ID_REUSED' &&
                (await retryCollision(mediaId))
              )
                continue;
              mediaUploadError = Object.assign(new Error(code), {
                status,
                data: { code }
              });
              continue;
            }
            try {
              const { uploadFailure, ...upload } = asset;
              const receipt = await request(`${api}/media`, 'POST', upload);
              if (receipt?.id !== mediaId)
                throw new Error('图片同步未确认，已保留本机图片。');
            } catch (error) {
              const collision =
                error.status === 409 && error.data?.code === 'MEDIA_ID_REUSED';
              if (collision && (await retryCollision(mediaId))) continue;
              if (
                collision ||
                (error.status === 400 &&
                  [
                    'INVALID_MEDIA',
                    'INVALID_IMAGE',
                    'MEDIA_CHECKSUM_MISMATCH'
                  ].includes(error.data?.code))
              ) {
                next = copy(state);
                next.media[mediaId].uploadFailure = {
                  status: error.status,
                  code: error.data.code
                };
                await persist(next);
                mediaUploadError = error;
                continue;
              }
              if (error.data?.code !== 'FAMILY_MEDIA_QUOTA_EXCEEDED')
                throw error;
              mediaUploadError = error;
              await persist({ ...copy(state), mediaQuotaPaused: true });
              break;
            }
            checkAccount();
            next = copy(state);
            next.media[mediaId].pending = false;
            delete next.media[mediaId].uploadFailure;
            await persist(next);
          }
          const blocked = new Set(
            state.conflicts.map(c => resourceKey(c.operation))
          );
          for (const op of [...state.queue]) {
            if (!canUpload) break;
            if (blocked.has(resourceKey(op))) continue;
            if (
              op.action !== 'delete' &&
              (careMediaIds(op.value).some(id => state.media[id]?.pending) ||
                (op.kind === 'board' &&
                  op.value.tileIds.some(id => blocked.has('tile:' + id))))
            ) {
              blocked.add(resourceKey(op));
              continue;
            }
            checkEdit(op.kind);
            let result;
            try {
              result = await request(
                op.kind === 'personalFavorite'
                  ? `${api}/favorites`
                  : `${api}/commands`,
                'POST',
                op
              );
              if (result.resource && op.kind === 'personalFavorite')
                result.resource.kind = 'personalFavorite';
            } catch (error) {
              if (error.status === 409 && error.data && error.data.conflict)
                result = error.data;
              else if (
                [400, 413].includes(error.status) ||
                (error.status === 409 &&
                  error.data?.code === 'OPERATION_ID_REUSED') ||
                (error.status === 403 &&
                  error.data?.code === 'FAVORITE_ADMIN_REQUIRED')
              ) {
                result = {
                  conflict: true,
                  current: state.resources[resourceKey(op)] || null,
                  reason: error.data?.code || 'INVALID_OPERATION'
                };
              } else throw error;
            }
            checkAccount();
            checkReceipt(op, result);
            next = copy(state);
            next.queue = next.queue.filter(
              q => q.operationId !== op.operationId
            );
            if (result.conflict) {
              if (result.current) {
                const current = {
                  ...result.current,
                  kind: op.kind
                };
                acceptResource(next.resources, current);
              }
              next.conflicts.push({
                operation: op,
                current: result.current,
                reason: result.reason
              });
              blocked.add(resourceKey(op));
            } else if (result.resource) {
              for (const job of next.originalUpdates || [])
                if (job.sharedOperationId === op.operationId)
                  job.sharedVersion = result.resource.version;
              acceptResource(next.resources, result.resource);
            }
            await persist(next);
          }
          for (const job of [...(state.originalUpdates || [])]) {
            if (!canUpload) break;
            if (!job.sharedVersion || job.error) continue;
            checkEdit('favorite');
            try {
              const result = await request(
                `${api}/favorite-original`,
                'POST',
                job
              );
              if (result.conflict)
                throw Object.assign(new Error('FAVORITE_CONFLICT'), {
                  status: 409,
                  data: result
                });
              next = copy(state);
              next.originalUpdates = next.originalUpdates.filter(
                v => v.operationId !== job.operationId
              );
            } catch (error) {
              if (
                ![400, 403, 404, 409].includes(error.status) ||
                error.data?.code === 'PROFILE_ACCESS_DENIED'
              )
                throw error;
              next = copy(state);
              const pending = next.originalUpdates.find(
                v => v.operationId === job.operationId
              );
              pending.error = error.data?.code || 'ORIGINAL_UPDATE_CONFLICT';
              pending.current = error.data?.current || null;
            }
            await persist(next);
          }
          // Download authorized assets for offline use; never use permanent public URLs.
          const mediaIds = new Set(
            Object.values(state.resources)
              .filter(r => !r.deleted)
              .flatMap(r => [
                ...careMediaIds(r.value),
                ...(r.alternatives || []).flatMap(careMediaIds)
              ])
          );
          for (const mediaId of mediaIds) {
            if (!mediaId || state.media[mediaId]) continue;
            const asset = await request(
              `${api}/media/${encodeURIComponent(mediaId)}`,
              'GET'
            );
            checkAccount();
            next = copy(state);
            next.media[mediaId] = { ...asset, mediaId, pending: false };
            await persist(next);
          }
          if (mediaUploadError) throw mediaUploadError;
          if (quotaPaused)
            throw Object.assign(new Error('FAMILY_MEDIA_QUOTA_EXCEEDED'), {
              status: 413,
              data: { code: 'FAMILY_MEDIA_QUOTA_EXCEEDED' }
            });
          if (!automatic && !skipMediaUploads && state.mediaQuotaPaused)
            await persist({ ...copy(state), mediaQuotaPaused: false });
          return visible();
        } catch (error) {
          if (currentAccount() === accountId) {
            const code = error.data?.code || error.code;
            if (error.status === 401) {
              await persist({ ...copy(state), status: 'login_required' });
            } else if (
              ['SUBSCRIPTION_EXPIRED', 'DOWNLOAD_PERIOD_ENDED'].includes(code)
            ) {
              await persist({
                ...copy(state),
                status: code,
                entitlements: {
                  ...(state.entitlements || {}),
                  syncWrite: false
                }
              });
            } else if (
              error.status === 403 &&
              code === 'PROFILE_ACCESS_DENIED'
            ) {
              await persist({
                ...copy(state),
                locked: true,
                status: 'access_revoked'
              });
            }
          }
          throw error;
        }
      })
  };
}
