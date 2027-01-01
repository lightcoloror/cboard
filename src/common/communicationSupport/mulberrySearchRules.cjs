const vocabulary = require('./mulberryVocabulary.json');
const indexReview = require('./mulberryIndexReview.json');
const reviewedTerms = require('./reviewedMulberryTerms.json');

function mulberrySearchRule(file) {
  const prior = { ...vocabulary.entries[file], ...indexReview[file] };
  const reviewed = reviewedTerms[file];
  if (!reviewed) return prior;
  return {
    ...prior,
    ...reviewed,
    synonymsZh: [...new Set([...(prior.synonymsZh || []), ...(reviewed.synonymsZh || [])])],
    excludeQueries: [...new Set([...(prior.excludeQueries || []), ...(reviewed.excludeQueries || [])])]
  };
}

module.exports = { mulberrySearchRule, reviewedTerms };
