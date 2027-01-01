let engine;
let pending;

export function loadLinguisticSupport() {
  if (engine) return Promise.resolve(true);
  if (!pending) {
    pending = import(/* webpackChunkName: "receiver-linguistics" */ './linguisticEngine')
      .then(module => {
        engine = module;
        return true;
      })
      .catch(() => false)
      .finally(() => { pending = null; });
  }
  return pending;
}

export function isLinguisticSupportLoaded() {
  return Boolean(engine);
}

export function getPredicateGapEvidence(text, items) {
  return engine ? engine.getPredicateGapEvidence(text, items) : null;
}

if (process.env.NODE_ENV === 'test') {
  engine = require('./linguisticEngine');
}
