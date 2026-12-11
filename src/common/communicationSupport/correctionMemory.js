export const RECEIVER_CORRECTION_MEMORY_CONTRACT_VERSION = 1;
export const RECEIVER_CORRECTION_RECENCY_HALF_LIFE_MS =
  30 * 24 * 60 * 60 * 1000;
export const RECEIVER_CORRECTION_TOMBSTONE_RETENTION_MS =
  90 * 24 * 60 * 60 * 1000;

const REPLACEMENT_ACTIONS = new Set(['replace_pictogram']);
const DELETION_ACTIONS = new Set(['delete_pictogram', 'remove_pictogram']);

export function normalizeReceiverCorrectionToken(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

const DRINK_TEMPERATURE = /^(?:冷水|凉水|冰水|热水)$/;
const TEMPERATURE = /^(?:很|好|太)?[冷热]$/;
const DEGREE_OR_AMOUNT = /^(?:一点点?|有点)$/;
const CLAUSE_BREAK = /[，。！？；,.!?;\n]|但是|可是|不过|但/;
const PERSON = /我|你|他|她|自己|妈妈|爸爸|奶奶|爷爷|外婆|外公/;
const OBJECT = /水|茶|汤|粥|饭|咖啡|牛奶|饮料|食物|杯子|碗|天气|房间|屋里|室内|地板/;
const DRINK_CONTINUATION = /^(?:水|茶|汤|粥|饮)/;

export function normalizeCorrectionContextScope(value) {
  return typeof value === 'string'
    ? normalizeReceiverCorrectionToken(value)
        .slice(0, 64)
        .trim() || null
    : null;
}

export function isContextSensitiveCorrectionToken(token) {
  const normalized = normalizeReceiverCorrectionToken(token);
  return (
    DRINK_TEMPERATURE.test(normalized) ||
    TEMPERATURE.test(normalized) ||
    DEGREE_OR_AMOUNT.test(normalized)
  );
}

export function resolveCorrectionContextScope(
  token,
  {
    sourceText,
    matches = [],
    matchIndex,
    catalog = [],
    senseKey,
    contextScope
  } = {}
) {
  const explicit =
    normalizeCorrectionContextScope(contextScope) ||
    normalizeCorrectionContextScope(senseKey);
  if (explicit) return explicit;

  const normalized = normalizeReceiverCorrectionToken(token);
  if (DRINK_TEMPERATURE.test(normalized)) return 'temperature:drink-object';
  if (!isContextSensitiveCorrectionToken(normalized)) return null;

  const tokens = matches.map(item => String((item && item.token) || '').trim());
  const joined = tokens.join('').replace(/[ \t]+/g, '');
  const source = String(sourceText || joined).replace(/[ \t]+/g, '');
  const aligned = source === joined && tokens[matchIndex] === normalized;
  const start = aligned
    ? tokens
        .slice(0, matchIndex)
        .join('')
        .replace(/[ \t]+/g, '').length
    : source.indexOf(normalized);
  if (start < 0 || (!aligned && source.indexOf(normalized, start + 1) >= 0)) {
    return null;
  }

  const prefix = source
    .slice(0, start)
    .split(CLAUSE_BREAK)
    .pop();
  const suffix = source.slice(start + normalized.length).split(CLAUSE_BREAK)[0];
  if (DEGREE_OR_AMOUNT.test(normalized)) {
    if (
      normalized === '一点' &&
      (/^(?:钟|[零〇一二三四五六七八九十两\d]+分|半)/.test(suffix) ||
        /(?:凌晨|早上|上午|中午|下午|晚上|夜里|到|准时)$/.test(prefix))
    ) {
      return 'time:clock';
    }
    if (
      normalized === '有点' ||
      /(?:冷|热|快|慢|大|小|高|低|远|近|轻|重|舒服|难受)(?:了)?$/.test(prefix)
    ) {
      return 'modifier:degree';
    }
    if (
      /(?:喝|吃|加|倒|拿|给|买|剩|来|放|取|尝)$/.test(prefix) ||
      new RegExp('^(?:' + OBJECT.source + '|东西|盐|糖|钱)').test(suffix)
    ) {
      return 'modifier:amount';
    }
    return null;
  }

  if (
    normalized === '热' &&
    (/(?:加|再|重新|不用|不要|别)$/.test(prefix) ||
      /^(?:一下|一热)/.test(suffix))
  ) {
    return 'action:heating';
  }
  if (DRINK_CONTINUATION.test(suffix)) return 'temperature:drink-object';
  if (/(?:觉得|感觉)(?:很|太|有点|有些|特别|不)?$/.test(prefix)) {
    return 'temperature:person-sensation';
  }

  const lastSubject = pattern => {
    const matches = Array.from(
      prefix.matchAll(new RegExp(pattern.source, 'g'))
    );
    return matches.length ? matches[matches.length - 1].index : -1;
  };
  const personIndex = catalog.reduce((latest, candidate) => {
    if (!candidate || !['people', '人物'].includes(candidate.semanticDomain)) {
      return latest;
    }
    const labels = [
      candidate.displayLabel,
      candidate.label,
      candidate.tile && candidate.tile.label
    ];
    return labels.reduce(
      (index, label) =>
        label ? Math.max(index, prefix.lastIndexOf(label)) : index,
      latest
    );
  }, lastSubject(PERSON));
  const objectIndex = lastSubject(OBJECT);
  if (objectIndex > personIndex) return 'temperature:drink-object';
  if (personIndex >= 0 || /冷不冷|热不热/.test(prefix + normalized + suffix)) {
    return 'temperature:person-sensation';
  }
  return null;
}

export function resolveCorrectionEntryContext(entry, token, catalog) {
  const explicit =
    normalizeCorrectionContextScope(entry.contextScope) ||
    normalizeCorrectionContextScope(entry.senseKey);
  if (explicit) return explicit;
  if (!isContextSensitiveCorrectionToken(token)) return null;

  const contexts = new Set();
  const revisions = [
    [entry.revisionBefore, entry.sequenceIndexBefore],
    [entry.revisionAfter, entry.sequenceIndexAfter]
  ];
  const sourceContext = resolveCorrectionContextScope(token, {
    sourceText: entry.sourceText,
    catalog
  });
  if (sourceContext) contexts.add(sourceContext);
  revisions.forEach(([revision, index]) => {
    if (!revision || !Array.isArray(revision.pictogramSequence)) return;
    const matches = revision.pictogramSequence.map(item => ({
      token: item && (item.originalToken || item.token)
    }));
    const indexes =
      matches[index] &&
      normalizeReceiverCorrectionToken(matches[index].token) === token
        ? [index]
        : matches.reduce((found, item, itemIndex) => {
            if (
              item &&
              normalizeReceiverCorrectionToken(item.token) === token
            ) {
              found.push(itemIndex);
            }
            return found;
          }, []);
    indexes.forEach(matchIndex => {
      contexts.add(
        resolveCorrectionContextScope(token, { matches, matchIndex, catalog })
      );
    });
  });
  if (contexts.size === 1) return contexts.values().next().value;
  return null;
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

function getRuleState(rulesByToken, token, contextKey) {
  const key = JSON.stringify([token, contextKey]);
  if (!rulesByToken.has(key)) {
    rulesByToken.set(key, {
      token,
      contextKey,
      replacementIdsByTime: new Map(),
      conflictPictogramIds: new Set(),
      hasConflict: false,
      preferredPictogramId: null,
      preferredAt: null,
      tombstones: new Map(),
      lastCorrectedAt: 0
    });
  }

  return rulesByToken.get(key);
}

function getPairKey(token, contextKey, pictogramId) {
  return JSON.stringify([token, contextKey, pictogramId]);
}

export function buildWorkspaceCorrectionMemory(
  corrections,
  {
    workspaceId,
    now = Date.now,
    catalog,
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
  const events = (Array.isArray(corrections) ? corrections : [])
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
    .filter(({ entry }) => {
      return Boolean(
        entry &&
          entry.isUsedForLearning === true &&
          normalizedWorkspaceId &&
          String(entry.workspaceId || '').trim() === normalizedWorkspaceId
      );
    })
    .sort((left, right) => {
      return left.createdAt - right.createdAt || right.index - left.index;
    });
  const pairFrequency = new Map();
  const rulesByToken = new Map();

  const scopedEvents = events.map(event => {
    const token = getCorrectionToken(event.entry);
    return {
      ...event,
      token,
      contextKey: resolveCorrectionEntryContext(event.entry, token, catalog)
    };
  });

  scopedEvents.forEach(({ entry, token, contextKey }) => {
    if (!REPLACEMENT_ACTIONS.has(entry.action)) return;
    const pictogramId = normalizePictogramId(entry.pictogramIdAfter);
    if (!token || !pictogramId) return;
    const key = getPairKey(token, contextKey, pictogramId);
    pairFrequency.set(key, (pairFrequency.get(key) || 0) + 1);
  });

  scopedEvents.forEach(({ entry, token, contextKey, createdAt }) => {
    if (!token) return;

    if (REPLACEMENT_ACTIONS.has(entry.action)) {
      const pictogramId = normalizePictogramId(entry.pictogramIdAfter);
      if (!pictogramId) return;
      const state = getRuleState(rulesByToken, token, contextKey);
      const replacements =
        state.replacementIdsByTime.get(createdAt) || new Set();
      replacements.add(pictogramId);
      state.replacementIdsByTime.set(createdAt, replacements);
      if (entry.conflict === true || replacements.size > 1) {
        state.hasConflict = true;
        replacements.forEach(id => state.conflictPictogramIds.add(id));
      }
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
      const state = getRuleState(rulesByToken, token, contextKey);
      if (entry.conflict === true) {
        state.hasConflict = true;
        state.conflictPictogramIds.add(pictogramId);
      }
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
      const preferredAt = state.hasConflict ? null : state.preferredAt;
      const frequencyCount =
        !state.hasConflict && state.preferredPictogramId
          ? pairFrequency.get(
              getPairKey(
                state.token,
                state.contextKey,
                state.preferredPictogramId
              )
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
        contextKey: state.contextKey,
        senseKey: state.contextKey,
        scopeType: state.contextKey ? 'sense-context' : 'token-unscoped',
        hasConflict: state.hasConflict,
        conflictPictogramIds: Array.from(state.conflictPictogramIds).sort(),
        preferredPictogramId: state.hasConflict
          ? null
          : state.preferredPictogramId,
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
        rule.hasConflict ||
        Boolean(rule.preferredPictogramId) ||
        rule.blockedPictogramIds.length > 0
    )
    .sort((left, right) => left.token.localeCompare(right.token));

  return {
    contractVersion: RECEIVER_CORRECTION_MEMORY_CONTRACT_VERSION,
    scope: 'workspace-local',
    workspaceId: normalizedWorkspaceId,
    generatedAt: currentTime,
    rules
  };
}

export function disableWorkspaceCorrectionMemoryToken(
  corrections,
  { workspaceId, token, contextScope } = {}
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
      entry.isUsedForLearning === true &&
      normalizedWorkspaceId &&
      String(entry.workspaceId || '').trim() === normalizedWorkspaceId &&
      getCorrectionToken(entry) === normalizedToken &&
      (contextScope === undefined ||
        resolveCorrectionEntryContext(entry, normalizedToken) ===
          normalizeCorrectionContextScope(contextScope));

    if (!shouldDisable) return entry;
    disabledCount += 1;
    return {
      ...entry,
      isUsedForLearning: false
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
    contextKey: rule.contextKey || null,
    senseKey: rule.senseKey || rule.contextKey || null,
    scopeType: rule.contextKey ? 'sense-context' : 'token-unscoped',
    hasConflict: rule.hasConflict === true,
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
  correctionMemory,
  { sourceText } = {}
) {
  const items = Array.isArray(matches) ? matches : [];
  const rules =
    correctionMemory && Array.isArray(correctionMemory.rules)
      ? correctionMemory.rules
      : [];

  if (!rules.length) return items;

  const rulesByToken = new Map();
  rules.forEach(rule => {
    if (!rule) return;
    const token = normalizeReceiverCorrectionToken(rule.token);
    const scopedRules = rulesByToken.get(token) || [];
    scopedRules.push({
      ...rule,
      contextKey: normalizeCorrectionContextScope(rule.contextKey)
    });
    rulesByToken.set(token, scopedRules);
  });
  const catalogById = new Map(
    (Array.isArray(catalog) ? catalog : []).map(item => [
      normalizePictogramId(item && (item.id || (item.tile && item.tile.id))),
      item
    ])
  );

  return items.map((match, matchIndex) => {
    const token = normalizeReceiverCorrectionToken(match && match.token);
    const scopedRules = rulesByToken.get(token);
    if (!scopedRules) return match;

    const contextKey = resolveCorrectionContextScope(token, {
      sourceText,
      matches: items,
      matchIndex,
      catalog
    });
    const pending = (reason, explanation) => ({
      ...match,
      correctionDecision: {
        status: 'pending-confirmation',
        reason,
        contextKey,
        explanation
      }
    });
    const sensitive = isContextSensitiveCorrectionToken(token);
    if (sensitive && !contextKey) {
      return pending(
        'missing-context-condition',
        '此处的词义需要结合语境确认。'
      );
    }

    const exact =
      contextKey && scopedRules.find(rule => rule.contextKey === contextKey);
    const unscoped = scopedRules.find(rule => rule.contextKey === null);
    const rule = exact || unscoped;
    if (!rule) {
      return {
        ...match,
        correctionDecision: {
          status: 'skipped-context-mismatch',
          reason: 'different-sense-context',
          contextKey,
          skippedRuleContexts: [
            ...new Set(scopedRules.map(item => item.contextKey))
          ]
        }
      };
    }
    if (rule.hasConflict) {
      return pending(
        'conflicting-correction-rules',
        '同一语境有互相冲突的换图记录。'
      );
    }
    if (sensitive && !exact) {
      return pending(
        'unscoped-rule-on-context-sensitive-token',
        '旧换图记录没有词义语境。'
      );
    }
    const applied = exact
      ? {
          correctionDecision: {
            status: 'applied',
            reason: 'matched-sense-context',
            contextKey
          }
        }
      : {};

    const preferred = catalogById.get(
      normalizePictogramId(rule.preferredPictogramId)
    );
    if (preferred) {
      return {
        ...match,
        ...applied,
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
        ...applied,
        tile: null,
        matchType: 'none',
        source: 'corrected'
      };
    }

    return match;
  });
}
