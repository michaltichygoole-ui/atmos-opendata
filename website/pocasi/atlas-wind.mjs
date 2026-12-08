import {windAt} from './atlas-data.mjs';

export function windAnimation(canvas,map) {
  const context = canvas.getContext('2d');
  let frame, grids, vectors, moving = false, particles = [], previous = 0, settings = {};
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const spawn = () => ({x:Math.random()*canvas.width,y:Math.random()*canvas.height,life:18+Math.random()*50});

  function update() {
    if (frame) cancelAnimationFrame(frame);
    frame = undefined;
    context.clearRect(0,0,canvas.width,canvas.height);
    particles = [];
    if (!document.hidden && !moving && !motion.matches && vectors?.world) frame = requestAnimationFrame(draw);
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now-previous < (settings.quality==='eco' ? 50 : 26)) return;
    previous = now;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width;
      canvas.height = height;
      particles = [];
    }
    if (!particles.length) particles = Array.from({length:Math.min(settings.quality==='ultra' ? 920 : settings.quality==='eco' ? 160 : 510,Math.ceil(width*height/1800))},spawn);
    context.globalCompositeOperation = 'destination-in';
    context.fillStyle = 'rgba(0,0,0,' + (settings.trail ?? .87) + ')';
    context.fillRect(0,0,width,height);
    context.globalCompositeOperation = 'source-over';
    context.strokeStyle = '#e8fff3d4';
    context.lineWidth = 1.15;
    context.beginPath();
    for (const particle of particles) {
      const {lat,lng} = map.unproject(particle.x,particle.y);
      const wind = (vectors.czechia && windAt(grids.czechia,vectors.czechia,lat,lng,false)) ||
        (vectors.europe && windAt(grids.europe,vectors.europe,lat,lng,false)) ||
        windAt(grids.world,vectors.world,lat,lng,true);
      if (!wind || particle.life-- < 0) {Object.assign(particle,spawn()); continue;}
      const scale = 5200 * (settings.speed ?? 1) / Math.max(1,2**(map.zoom()-3));
      const next = map.project(lat + wind[1]*scale/111195,lng + wind[0]*scale/
        (111195*Math.max(.2,Math.cos(lat*Math.PI/180))));
      if (next.x < 0 || next.x >= width || next.y < 0 || next.y >= height ||
          Math.hypot(next.x-particle.x,next.y-particle.y) > 30) {Object.assign(particle,spawn()); continue;}
      context.moveTo(particle.x,particle.y);
      context.lineTo(next.x,next.y);
      particle.x = next.x;
      particle.y = next.y;
    }
    context.stroke();
  }

  map.on('movestart',() => {moving = true; update();});
  map.on('moveend',() => {moving = false; update();});
  document.addEventListener('visibilitychange',update);
  motion.addEventListener('change',update);
  return (nextGrids,nextVectors,nextSettings={}) => {
    const running = Boolean(frame && vectors?.world && nextVectors?.world && settings.quality===nextSettings.quality);
    grids = nextGrids;
    vectors = nextVectors;
    settings = nextSettings;
    if (!running) update();
  };
}
