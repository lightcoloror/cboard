export const NOTICE_MS = 5000;
export const EXIT_MS = 280;
const owners = new Set();
const listeners = new Set();
export const isReserved = () => owners.size > 0;
export function reserveNotice(owner, active) {
  if (active) owners.add(owner);
  else owners.delete(owner);
  listeners.forEach(notify => notify(isReserved()));
}
export function subscribeNotice(notify) {
  listeners.add(notify);
  notify(isReserved());
  return () => listeners.delete(notify);
}
