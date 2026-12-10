const hour = 3600000;
const maxAge = {forecast:1.5,radar:.5,imerg:12,viirs:72};

export function currentFrame(frames, kind, now=Date.now()) {
  let selected = -1;
  let distance = Infinity;
  for (const [index,value] of frames.entries()) {
    const time = typeof value==='number' ? value : Date.parse(value);
    const delta = time-now;
    if (kind!=='forecast' && delta>0) continue;
    if (Math.abs(delta)<=maxAge[kind]*hour && Math.abs(delta)<distance) {
      selected=index;
      distance=Math.abs(delta);
    }
  }
  return selected;
}

export function generationState(snapshot, now=Date.now()) {
  if (!snapshot?.times?.length) return 'unavailable';
  if (currentFrame(snapshot.times,'forecast',now)<0) {
    return Date.parse(snapshot.times.at(-1))<now ? 'stale' : 'expected';
  }
  const age = now-Date.parse(snapshot.created);
  return age>=18*hour ? 'delayed' : age>=12*hour ? 'expected' : 'current';
}
