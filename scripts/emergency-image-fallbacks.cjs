'use strict';

const fs = require('node:fs');
const path = require('node:path');

function readEmergencyFallbacks(root) {
  const manifest = path.join(root, 'src/common/communicationSupport/emergencyPictograms.json');
  const assets = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const required = ['breath', 'help', 'pain', 'doctor', 'stop', 'callFamily',
    'uncomfortable', 'scared', 'custom', 'hospitalCustom'];
  if (new Set(required.map(id => assets[id])).size !== required.length) {
    throw new Error('急救图卡必须有独立的失载图');
  }
  return Object.fromEntries(required.map(id => {
    const image = assets[id];
    const type = /^\/symbols\/(?:[\w-]+\/)*[\w-]+\.(png|svg|webp)$/.exec(image)?.[1];
    if (!type) throw new Error('急救图卡路径不合法：' + id);
    const bytes = fs.readFileSync(path.join(root, 'public', image));
    if (!bytes.length || (type === 'svg' && /<(?:text|tspan)\b/i.test(bytes.toString('utf8')))) {
      throw new Error('急救失载图必须有图形且无文字：' + id);
    }
    const mime = type === 'svg' ? 'svg+xml' : type;
    return [image, 'data:image/' + mime + ';base64,' + bytes.toString('base64')];
  }));
}

module.exports = { readEmergencyFallbacks };
