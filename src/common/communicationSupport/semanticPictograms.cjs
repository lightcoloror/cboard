const emergencyPictograms = require('./emergencyPictograms.json');
const semanticPictograms = require('./semanticPictograms.json');

function semanticPictogram(kind) {
  if (!Object.prototype.hasOwnProperty.call(semanticPictograms, kind)) return undefined;
  return semanticPictograms[kind].image || emergencyPictograms[kind];
}

module.exports = { semanticPictogram, semanticPictograms };
