import React from 'react';

const shirts = ['#146152', '#12497a', '#9a3412', '#6b4381', '#3e6651', '#9b2755'];
const badges = [
  <circle cx="50" cy="48" r="6" />,
  <path d="M50 41l7 13H43z" />,
  <path d="M50 40l8 8-8 8-8-8z" />,
  <rect x="44" y="42" width="12" height="12" rx="2" />,
  <path d="M50 41v14m-7-7h14" stroke="#12497a" strokeWidth="4" />,
  <path d="M50 43c-6-6-13 3 0 12 13-9 6-18 0-12z" />
];
const hair = [
  'M21 24V18a11 11 0 0122 0v4c-7-1-12-4-14-8-1 5-4 8-8 10z',
  'M20 27V19a12 12 0 0124 0v8l-5-6-3-5c-3 4-9 7-16 7z',
  'M21 23c-5-13 11-19 16-10 7-1 9 6 5 10l-3-4-8 1-4-3z'
];

// The profile record has no avatar field. Assign distinct visual identifiers
// to the current profiles using IDs, independent of API list order.
export function assignCareProfilePictures(profiles) {
  const count = shirts.length * badges.length * hair.length;
  const assigned = new Map();
  const used = new Set();
  for (const id of [...new Set(profiles.map(profile => profile.id))].sort()) {
    const hash = Array.from(String(id)).reduce(
      (value, ch) => (Math.imul(value, 31) + ch.codePointAt(0)) >>> 0, 0
    );
    let index = hash % count;
    while (used.has(index) && used.size < count) index = (index + 1) % count;
    assigned.set(id, index);
    used.add(index);
  }
  return assigned;
}

export default function CareProfilePicture({ index }) {
  return (
    <svg className="CareProfilePicture" width="76" height="76" viewBox="0 0 64 64"
      aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="62" height="62" rx="14" fill="#f3f7f6" stroke="#c6d6d1" />
      <path d="M10 55c0-13 9-21 22-21s22 8 22 21z" fill={shirts[index % shirts.length]} />
      <circle cx="32" cy="23" r="12" fill="#f7d7b9" stroke="#283d37" strokeWidth="1.5" />
      <path d={hair[Math.floor(index / (shirts.length * badges.length))]} fill="#283d37" />
      <path d="M28 24h.1m7.8 0h.1m-7 5q3 2 6 0" stroke="#283d37" strokeWidth="1.6"
        strokeLinecap="round" fill="none" />
      <circle cx="50" cy="48" r="11" fill="#fff" stroke="#12497a" strokeWidth="1.5" />
      <g fill="#12497a">{badges[Math.floor(index / shirts.length) % badges.length]}</g>
    </svg>
  );
}
