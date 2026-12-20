// The origin of a proposed sentence and a declared action on it are
// independent. A role, a like, a focus event or a timer proves neither.
export function expressionProposal(pipeline, index) {
  if (pipeline.isOfflineFallback === false) {
    // An online list can include a local first row and local filler rows.
    if (!Array.isArray(pipeline.aiCandidateIndices)) return 'unknown';
    return pipeline.aiCandidateIndices.includes(index) ? 'ai' : 'local';
  }
  switch (pipeline.candidateProvider) {
    case 'partner': return 'partner';
    case 'saved-phrase': return 'saved-phrase';
    case undefined:
    case 'visual-negation-clarification':
    case 'clarification-followup': return 'local';
    default: return 'unknown';
  }
}

export function declaredConfirmation(basis, proposal) {
  if (!['self', 'pointing', 'gesture'].includes(basis) ||
      !['partner', 'ai', 'local', 'saved-phrase', 'unknown'].includes(proposal))
    return null;
  return {
    operator: basis === 'self' ? 'self' : 'partner',
    basis,
    proposal,
    identityVerified: false
  };
}

export function normalizeConfirmationEvidence(value) {
  const evidence = value && declaredConfirmation(value.basis, value.proposal);
  return evidence && value.operator === evidence.operator &&
    value.identityVerified === false ? evidence : null;
}
