import want from './illustrations/want.svg';
import decline from './illustrations/decline.svg';
import stop from './illustrations/stop-palm.svg';
import repeat from './illustrations/say-again.svg';

// Presentation only. Never remap a customized or imported image by its label.
const variants = new Map([
  ['pi-home-want', ['/symbols/tuyujia/want.svg', want]],
  ['pi-home-dont-want', ['/symbols/tuyujia/dont-want.svg', decline]],
  ['pi-home-stop', ['/symbols/arasaac/picinterpreter-care/7196.png', stop]],
  ['pi-home-repeat', ['/symbols/tuyujia/say-it-again.svg', repeat]]
]);

export function patientPicture(tile) {
  const variant = variants.get(tile.id);
  return variant && tile.image === variant[0] ? variant[1] : tile.image;
}
