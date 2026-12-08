import {readStorage, writeStorage} from './units.mjs';
const key = 'atmos-earth-favorites';

export function getFavorites() {
  const stored = readStorage(key,[]);
  return Array.isArray(stored) ? stored.filter(p => p && Number.isFinite(p.latitude) &&
    Number.isFinite(p.longitude) && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180).slice(0,12) : [];
}
export function samePlace(a,b) {
  return a && b && Math.abs(a.latitude - b.latitude) < .001 && Math.abs(a.longitude - b.longitude) < .001;
}
export function toggleFavorite(place) {
  const favorites = getFavorites();
  const next = favorites.some(p => samePlace(p,place)) ?
    favorites.filter(p => !samePlace(p,place)) : [place,...favorites].slice(0,12);
  return writeStorage(key,next);
}
