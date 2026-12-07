export const WIDTH = 360;
export const HEIGHT = 181;
export const CELLS = WIDTH * HEIGHT;
export const FRAME_BYTES = CELLS * 8;
const SCALES = [100, 100, 100, 10];

export function validateManifest(data) {
  const run = Date.parse(data?.run);
  if (data?.version !== 1 || data.model !== 'NOAA GFS' || !Number.isFinite(run) ||
      data.width !== WIDTH || data.height !== HEIGHT || data.resolution !== 1 ||
      data.intervalHours !== 6 || !Array.isArray(data.frames) || data.frames.length !== 4) {
    throw new Error('Unsupported GFS grid manifest');
  }
  for (const [index, frame] of data.frames.entries()) {
    if (!frame || frame.hour !== (index + 1) * 6 || frame.bytes !== FRAME_BYTES ||
        Date.parse(frame.valid) !== run + frame.hour * 3600000 ||
        !/^gfs-[0-9]{10}-[0-9]{3}-[a-f0-9]{12}\.bin$/.test(frame.file) ||
        !/^[a-f0-9]{64}$/.test(frame.sha256)) {
      throw new Error('Invalid GFS frame');
    }
  }
  return data;
}

export function sample(view, field, latitude, longitude) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90) return NaN;
  const x = ((longitude % WIDTH) + WIDTH) % WIDTH;
  const y = 90 - latitude;
  const left = Math.floor(x), top = Math.floor(y);
  const right = (left + 1) % WIDTH, bottom = Math.min(HEIGHT - 1, top + 1);
  const dx = x - left, dy = y - top;
  const origin = field * CELLS;
  const a = view.getInt16(2 * (origin + top * WIDTH + left), true);
  const b = view.getInt16(2 * (origin + top * WIDTH + right), true);
  const c = view.getInt16(2 * (origin + bottom * WIDTH + left), true);
  const d = view.getInt16(2 * (origin + bottom * WIDTH + right), true);
  if (a === -32768 || b === -32768 || c === -32768 || d === -32768) return NaN;
  return ((a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy) / SCALES[field];
}

export function advance(lat, lon, u, v, seconds) {
  const metresPerDegree = 111195;
  const cosine = Math.cos(lat * Math.PI / 180);
  if (cosine < .08) return null;
  return [lat + v * seconds / metresPerDegree, lon + u * seconds / (metresPerDegree * cosine)];
}

export async function boundedFetch(url, budget, signal) {
  const response = await fetch(url, {signal:AbortSignal.any([signal, AbortSignal.timeout(12000)])});
  if (!response.ok || !response.body) throw new Error('Unavailable data');
  const bytes = new Uint8Array(budget);
  const reader = response.body.getReader();
  let length = 0;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      if (length + value.length > budget) throw new Error('GFS data exceeds limit');
      bytes.set(value, length);
      length += value.length;
    }
  } finally {
    await reader.cancel();
  }
  return bytes.subarray(0, length);
}
