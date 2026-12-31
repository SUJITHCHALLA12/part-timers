// Coarse job-location helpers shared by the post-a-job form.
// Coordinates are rounded to 3 decimals (~110m) before storing; workers
// only ever see area + approximate distance, never the exact pin.
export const coarse = (v) => Math.round(v * 1000) / 1000;

export const validCoords = (lat, lng) =>
  Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)
  && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
