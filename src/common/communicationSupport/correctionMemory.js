import { getCommunicationMatchingVocalization } from './resolvers';
import { isAutomaticCommunicationCandidateAllowed } from './chineseLexicon';
import { extractSpokenNumbers } from './spokenNumbers';

export const RECEIVER_CORRECTION_MEMORY_CONTRACT_VERSION = 2;
export const RECEIVER_CORRECTION_RECENCY_HALF_LIFE_MS =
  30 * 24 * 60 * 60 * 1000;
export const RECEIVER_CORRECTION_TOMBSTONE_RETENTION_MS =
  90 * 24 * 60 * 60 * 1000;

const REPLACEMENT_ACTIONS = new Set(['replace_pictogram']);
// Critical negation and numeric utterances must retain their exact wording.
const NEGATION = /^(?:不|没|未|无|别|勿|唔|冇|咪)/u;
const QUANTITY_TOKEN = /^(?:[零〇一二两三四五六七八九十百千万亿半\d.]+|毫升|升|毫克|克|公斤|千克|片|粒|杯|次|瓶)$/u;
const DELETION_ACTIONS = new Set(['delete_pictogram', 'remove_pictogram']);

export function normalizeReceiverCorrectionToken(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

function resolveNow(now) {
  const value = typeof now === 'function' ? now() : now;
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : Date.now();
}

function normalizePictogramId(value) {
  return String(value || '').trim();
}

function getCorrectionToken(entry) {
  if (DELETION_ACTIONS.has(entry.action)) {
    return normalizeReceiverCorrectionToken(
      entry.originalToken || entry.normalizedToken
    );
  }

  return normalizeReceiverCorrectionToken(
    entry.normalizedToken || entry.originalToken
  );
}

function getRuleState(rulesByToken, token) {
  if (!rulesByToken.has(token)) {
    rulesByToken.set(token, {
      token,
      preferredPictogramId: null,
      preferredAt: null,
      tombstones: new Map(),
      lastCorrectedAt: 0
    });
  }

  return rulesByToken.get(token);
}

function getPairKey(token, pictogramId) {
  return `${token}\u0000${pictogramId}`;
}

function learningStatus(entry) {
  if (entry.isUsedForLearning === false) return null;
  if (entry.learningStatus) return entry.learningStatus;
  return entry.isUsedForLearning === true ? 'legacy_pending_confirmation' : null;
}

function isVersion(version) {
  return Number.isSafeInteger(version) && version >= 0;
}

function validateRevocations(payload, workspaceId) {
  if (
    !payload ||
    !workspaceId ||
    payload.workspaceId !== workspaceId ||
    !isVersion(payload.scopeVersion) ||
    !Array.isArray(payload.tombstones)
  ) {
    throw new TypeError('Invalid correction revocation scope');
  }

  const keys = new Set();
  return payload.tombstones.map(item => {
    if (
      !item ||
      !['rule', 'token'].includes(item.kind) ||
      typeof item.target !== 'string' ||
      !item.target ||
      item.target !== item.target.trim() ||
      (item.kind === 'token' &&
        normalizeReceiverCorrectionToken(item.target) !== item.target) ||
      !isVersion(item.scopeVersion) ||
      item.scopeVersion === 0 ||
      item.scopeVersion > payload.scopeVersion
    ) {
      throw new TypeError('Invalid correction tombstone');
    }
    const { kind, target, scopeVersion } = item;
    const key = getPairKey(kind, target);
    if (keys.has(key)) throw new TypeError('Duplicate correction tombstone');
    keys.add(key);
    return { kind, target, scopeVersion };
  });
}

export function mergeRemoteCorrectionRevocations(localState, remoteSyncPayload) {
  const { workspaceId, corrections, generatedAt, tombstoneRetentionMs } = localState;
  const localTombstones = validateRevocations(localState, workspaceId);
  const remoteTombstones = validateRevocations(remoteSyncPayload, workspaceId);
  const byTarget = new Map();
  for (const item of [...localTombstones, ...remoteTombstones]) {
    const key = getPairKey(item.kind, item.target);
    if (!byTarget.has(key) || byTarget.get(key).scopeVersion < item.scopeVersion) {
      byTarget.set(key, item);
    }
  }
  // A stale peer can still carry a concurrent revocation. Only merge its
  // tombstones. Remote approvals, rules and caches never enter this projection.
  return buildWorkspaceCorrectionMemory(corrections, {
    workspaceId,
    now: generatedAt,
    tombstoneRetentionMs,
    revocations: {
      workspaceId,
      scopeVersion: Math.max(localState.scopeVersion, remoteSyncPayload.scopeVersion),
      tombstones: [...byTarget.values()]
    }
  });
}

// A care snapshot carries server-approved rules and proposal IDs. A local
// proposal supplies the original token, which is deliberately absent from
// the server's pictogram-only contract.
export function applyCareCorrectionSnapshot(
  localProposals,
  snapshot,
  { workspaceId, profileId, previous, now } = {}
) {
  if (
    !workspaceId || !profileId ||
    snapshot?.workspaceId !== workspaceId || snapshot.profileId !== profileId ||
    !isVersion(snapshot.scopeVersion) || !Array.isArray(snapshot.rules) ||
    !Array.isArray(snapshot.tombstones) ||
    (previous && (previous.workspaceId !== workspaceId || previous.profileId !== profileId))
  ) {
    throw new TypeError('Invalid care correction snapshot scope');
  }
  if (previous && previous.scopeVersion > snapshot.scopeVersion) return previous;

  const tombstones = snapshot.tombstones.map(item => ({
    kind: 'rule', target: item?.sourceProposalId, scopeVersion: item?.scopeVersion
  }));
  const ledger = { workspaceId, scopeVersion: snapshot.scopeVersion, tombstones };
  const base = previous || buildWorkspaceCorrectionMemory([], { workspaceId, now });
  const revocations = mergeRemoteCorrectionRevocations(base, ledger);
  const rulesByProposal = new Map(snapshot.rules.map(rule => [rule.sourceProposalId, rule]));
  const entries = localProposals.filter(entry => entry?.workspaceId === workspaceId).map(entry => {
    const rule = rulesByProposal.get(entry.id);
    const action = REPLACEMENT_ACTIONS.has(entry.action) ? 'replace' :
      DELETION_ACTIONS.has(entry.action) ? 'remove' : null;
    const approved = rule && action && rule.proposedAction === action &&
      rule.beforePictogramId === entry.pictogramIdBefore &&
      (action === 'remove' || rule.afterPictogramId === entry.pictogramIdAfter) &&
      isVersion(rule.scopeVersion) && rule.scopeVersion > 0 &&
      rule.scopeVersion <= snapshot.scopeVersion;
    return {
      ...entry,
      learningStatus: approved ? 'approved' : 'pending_review',
      scopeVersion: approved ? rule.scopeVersion : entry.scopeVersion
    };
  });
  return {
    ...buildWorkspaceCorrectionMemory(entries, { workspaceId, now, revocations }),
    profileId
  };
}

export function revokeWorkspaceCorrectionRule(state, ruleId) {
  if (!state.approvedRules.some(rule => rule.id === ruleId)) return state;
  return addRevocation(state, 'rule', ruleId);
}

export function forgetWorkspaceCorrectionToken(state, token) {
  const target = normalizeReceiverCorrectionToken(token);
  if (!target) return state;
  return addRevocation(state, 'token', target);
}

export function versionWorkspaceCorrectionProposal(entry, ledger) {
  if (!ledger) return { ...entry, scopeVersion: 0, tokenScopeVersion: 0 };
  const token = getCorrectionToken(entry);
  const tombstone = validateRevocations(ledger, entry.workspaceId).find(
    item => item.kind === 'token' && item.target === token
  );
  return {
    ...entry,
    scopeVersion: ledger.scopeVersion,
    tokenScopeVersion: tombstone ? tombstone.scopeVersion : 0
  };
}

function addRevocation(state, kind, target) {
  const scopeVersion = state.scopeVersion + 1;
  return mergeRemoteCorrectionRevocations(state, {
    workspaceId: state.workspaceId,
    scopeVersion,
    tombstones: [{ kind, target, scopeVersion }]
  });
}

export function buildWorkspaceCorrectionMemory(
  corrections,
  {
    workspaceId,
    now = Date.now,
    revocations,
    tombstoneRetentionMs = RECEIVER_CORRECTION_TOMBSTONE_RETENTION_MS
  } = {}
) {
  const normalizedWorkspaceId = String(workspaceId || '').trim();
  const currentTime = resolveNow(now);
  const safeRetention =
    typeof tombstoneRetentionMs === 'number' &&
    Number.isFinite(tombstoneRetentionMs) &&
    tombstoneRetentionMs >= 0
      ? tombstoneRetentionMs
      : RECEIVER_CORRECTION_TOMBSTONE_RETENTION_MS;
  const scopeVersion = revocations ? revocations.scopeVersion : 0;
  const tombstones = revocations
    ? validateRevocations(revocations, normalizedWorkspaceId).sort((left, right) => {
        const a = getPairKey(left.kind, left.target);
        const b = getPairKey(right.kind, right.target);
        return a < b ? -1 : Number(a > b);
      })
    : [];
  const revoked = new Map(
    tombstones.map(item => [getPairKey(item.kind, item.target), item.scopeVersion])
  );
  const sourceCorrections = (Array.isArray(corrections) ? corrections : []).filter(
    entry => entry && normalizedWorkspaceId &&
      String(entry.workspaceId || '').trim() === normalizedWorkspaceId
  );
  const eligible = sourceCorrections.filter(entry => {
    const token = getCorrectionToken(entry);
    const target = REPLACEMENT_ACTIONS.has(entry.action)
      ? entry.pictogramIdAfter
      : DELETION_ACTIONS.has(entry.action) && entry.pictogramIdBefore;
    const version = entry.scopeVersion === undefined ? 0 : entry.scopeVersion;
    const observedForget = entry.tokenScopeVersion ?? 0;
    return Boolean(
      entry.id &&
        token &&
        normalizePictogramId(target) &&
        isVersion(version) &&
        version <= scopeVersion &&
        !revoked.has(getPairKey('rule', entry.id)) &&
        observedForget <= version &&
        observedForget === (revoked.get(getPairKey('token', token)) || 0)
    );
  });
  const reviewRows = eligible.map(entry => ({
    id: entry.id,
    token: getCorrectionToken(entry),
    status:
      learningStatus(entry) === 'approved' && !isVersion(entry.scopeVersion)
        ? null
        : learningStatus(entry),
    action: entry.action,
    pictogramId: normalizePictogramId(
      REPLACEMENT_ACTIONS.has(entry.action)
        ? entry.pictogramIdAfter
        : entry.pictogramIdBefore
    )
  }));
  const approvedRules = reviewRows.filter(row => row.status === 'approved');
  const pendingProposals = reviewRows.filter(row => row.status === 'pending_review');
  const legacyMigration = reviewRows.filter(
    row => row.status === 'legacy_pending_confirmation'
  );
  const events = eligible
    .filter(entry => learningStatus(entry) === 'approved' && isVersion(entry.scopeVersion))
    .map((entry, index) => ({
      entry,
      index,
      createdAt:
        entry &&
        typeof entry.createdAt === 'number' &&
        Number.isFinite(entry.createdAt)
          ? entry.createdAt
          : 0
    }))
    .sort((left, right) => {
      return left.createdAt - right.createdAt || right.index - left.index;
    });
  const pairFrequency = new Map();
  const rulesByToken = new Map();

  events.forEach(({ entry }) => {
    if (!REPLACEMENT_ACTIONS.has(entry.action)) return;
    const token = getCorrectionToken(entry);
    const pictogramId = normalizePictogramId(entry.pictogramIdAfter);
    if (!token || !pictogramId) return;
    const key = getPairKey(token, pictogramId);
    pairFrequency.set(key, (pairFrequency.get(key) || 0) + 1);
  });

  events.forEach(({ entry, createdAt }) => {
    const token = getCorrectionToken(entry);
    if (!token) return;

    if (REPLACEMENT_ACTIONS.has(entry.action)) {
      const pictogramId = normalizePictogramId(entry.pictogramIdAfter);
      if (!pictogramId) return;
      const state = getRuleState(rulesByToken, token);
      state.preferredPictogramId = pictogramId;
      state.preferredAt = createdAt;
      state.tombstones.delete(pictogramId);
      state.lastCorrectedAt = Math.max(state.lastCorrectedAt, createdAt);
      return;
    }

    if (DELETION_ACTIONS.has(entry.action)) {
      const pictogramId = normalizePictogramId(entry.pictogramIdBefore);
      const expiresAt = createdAt + safeRetention;
      if (!pictogramId || expiresAt <= currentTime) return;
      const state = getRuleState(rulesByToken, token);
      state.tombstones.set(pictogramId, {
        pictogramId,
        createdAt,
        expiresAt
      });
      if (
        state.preferredPictogramId === pictogramId &&
        createdAt >= (state.preferredAt || 0)
      ) {
        state.preferredPictogramId = null;
        state.preferredAt = null;
      }
      state.lastCorrectedAt = Math.max(state.lastCorrectedAt, createdAt);
    }
  });

  const rules = Array.from(rulesByToken.values())
    .map(state => {
      const preferredAt = state.preferredAt;
      const frequencyCount = state.preferredPictogramId
        ? pairFrequency.get(
            getPairKey(state.token, state.preferredPictogramId)
          ) || 0
        : 0;
      const age =
        preferredAt === null ? 0 : Math.max(0, currentTime - preferredAt);
      const recencyWeight =
        preferredAt === null
          ? 0
          : Math.pow(0.5, age / RECEIVER_CORRECTION_RECENCY_HALF_LIFE_MS);
      const tombstones = Array.from(state.tombstones.values()).sort(
        (left, right) =>
          right.createdAt - left.createdAt ||
          left.pictogramId.localeCompare(right.pictogramId)
      );

      return {
        token: state.token,
        preferredPictogramId: state.preferredPictogramId,
        blockedPictogramIds: tombstones.map(item => item.pictogramId),
        tombstones,
        frequencyCount,
        recencyWeight,
        score: frequencyCount * recencyWeight,
        lastCorrectedAt: state.lastCorrectedAt
      };
    })
    .filter(
      rule =>
        Boolean(rule.preferredPictogramId) ||
        rule.blockedPictogramIds.length > 0
    )
    .sort((left, right) => left.token.localeCompare(right.token));

  return {
    contractVersion: RECEIVER_CORRECTION_MEMORY_CONTRACT_VERSION,
    scope: 'workspace-local',
    workspaceId: normalizedWorkspaceId,
    generatedAt: currentTime,
    tombstoneRetentionMs: safeRetention,
    scopeVersion,
    tombstones,
    corrections: sourceCorrections,
    approvedRules,
    pendingProposals,
    legacyMigration,
    rules
  };
}

export function disableWorkspaceCorrectionMemoryToken(
  corrections,
  { workspaceId, token } = {}
) {
  const normalizedWorkspaceId = String(workspaceId || '').trim();
  const normalizedToken = normalizeReceiverCorrectionToken(token);
  let disabledCount = 0;
  const items = (Array.isArray(corrections) ? corrections : []).map(entry => {
    const isLearnedAction =
      entry &&
      (REPLACEMENT_ACTIONS.has(entry.action) ||
        DELETION_ACTIONS.has(entry.action));
    const shouldDisable =
      isLearnedAction &&
      Boolean(learningStatus(entry)) &&
      normalizedWorkspaceId &&
      String(entry.workspaceId || '').trim() === normalizedWorkspaceId &&
      getCorrectionToken(entry) === normalizedToken;

    if (!shouldDisable) return entry;
    disabledCount += 1;
    return {
      ...entry,
      isUsedForLearning: false,
      learningStatus: null
    };
  });

  return {
    changed: disabledCount > 0,
    disabledCount,
    items
  };
}

function getCatalogPictogramId(candidate) {
  return normalizePictogramId(
    candidate &&
      (candidate.id ||
        (candidate.tile &&
          (candidate.tile.id ||
            (candidate.tile.tile && candidate.tile.tile.id))))
  );
}

function getCatalogPictogramLabel(candidate, fallback) {
  return String(
    (candidate &&
      (candidate.displayLabel ||
        candidate.label ||
        (candidate.tile &&
          (candidate.tile.label ||
            (candidate.tile.tile && candidate.tile.tile.label))))) ||
      fallback ||
      ''
  ).trim();
}

export function buildCorrectionMemoryManagementRows(correctionMemory, catalog) {
  const rules =
    correctionMemory && Array.isArray(correctionMemory.rules)
      ? correctionMemory.rules
      : [];
  const catalogById = new Map(
    (Array.isArray(catalog) ? catalog : [])
      .map(candidate => [getCatalogPictogramId(candidate), candidate])
      .filter(([id]) => Boolean(id))
  );
  const labelFor = pictogramId =>
    getCatalogPictogramLabel(
      catalogById.get(normalizePictogramId(pictogramId)),
      pictogramId
    );

  return rules.map(rule => ({
    token: rule.token,
    preferredPictogramId: rule.preferredPictogramId,
    preferredLabel: rule.preferredPictogramId
      ? labelFor(rule.preferredPictogramId)
      : null,
    blockedPictogramIds: (rule.blockedPictogramIds || []).slice(),
    blockedLabels: (rule.blockedPictogramIds || []).map(labelFor),
    frequencyCount: rule.frequencyCount || 0,
    lastCorrectedAt: rule.lastCorrectedAt || 0
  }));
}

export function applyWorkspaceCorrectionMemory(
  matches,
  catalog,
  correctionMemory
) {
  const items = Array.isArray(matches) ? matches : [];
  const rules =
    correctionMemory && Array.isArray(correctionMemory.rules)
      ? correctionMemory.rules
      : [];

  if (!rules.length) return items;

  const rulesByToken = new Map(
    rules.map(rule => [
      normalizeReceiverCorrectionToken(rule && rule.token),
      rule
    ])
  );
  const catalogById = new Map(
    (Array.isArray(catalog) ? catalog : []).map(item => [
      normalizePictogramId(item && (item.id || (item.tile && item.tile.id))),
      item
    ])
  );

  return items.map(match => {
    const token = normalizeReceiverCorrectionToken(match && match.token);
    const rule = rulesByToken.get(token);
    if (!rule) return match;

    const preferred = catalogById.get(
      normalizePictogramId(rule.preferredPictogramId)
    );
    const spokenLabel =
      getCommunicationMatchingVocalization(preferred?.tile) || preferred?.displayLabel;
    const exactWordingRequired =
      NEGATION.test(token) ||
      QUANTITY_TOKEN.test(token) ||
      extractSpokenNumbers(token).length > 0;
    if (
      preferred &&
      (!exactWordingRequired ||
        (preferred.displayLabel === token && spokenLabel === token)) &&
      isAutomaticCommunicationCandidateAllowed(
        token,
        preferred.displayLabel,
        spokenLabel,
        preferred.tile
      )
    ) {
      return {
        ...match,
        tile: preferred,
        matchType: 'manual',
        source: 'corrected'
      };
    }

    const currentPictogramId = normalizePictogramId(
      match &&
        match.tile &&
        (match.tile.id || (match.tile.tile && match.tile.tile.id))
    );
    if (
      currentPictogramId &&
      (rule.blockedPictogramIds || []).includes(currentPictogramId)
    ) {
      return {
        ...match,
        tile: null,
        matchType: 'none',
        source: 'corrected'
      };
    }

    return match;
  });
}
