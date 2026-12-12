import {windAt} from './atlas-data.mjs';

export function windAnimation(canvas,map) {
  const context = canvas.getContext('2d');
  let frame, grids, vectors, moving = false, particles = [], previous = 0, settings = {};
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let budget=1, pacing=0, intervals=[], ratio=1;
  const spawn = () => ({x:Math.random()*canvas.clientWidth,y:Math.random()*canvas.clientHeight,life:18+Math.random()*50});

  function update() {
    if (frame) cancelAnimationFrame(frame);
    frame = undefined;
    context.clearRect(0,0,canvas.clientWidth,canvas.clientHeight);
    particles = [];
    pacing=0;
    intervals=[];
    if (!document.hidden && !moving && !motion.matches && vectors?.world) frame = requestAnimationFrame(draw);
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (settings.adaptive && pacing) {
      intervals.push(now-pacing);
      if (intervals.length===45) {
        const average=intervals.reduce((a,b)=>a+b)/intervals.length;
        if (average>24) budget=Math.max(.35,budget*.8);
        else if (average<18) budget=Math.min(1,budget+.08);
        intervals=[];
      }
    }
    pacing=now;
    const constrained=settings.adaptive && budget<.6;
    if (now-previous < (constrained || settings.quality==='eco' ? 50 : settings.quality==='ultra' ? 16 : 26)) return;
    previous = now;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const scale=Math.min(devicePixelRatio || 1,constrained ? .8 : settings.quality==='ultra' ? 2 : settings.quality==='eco' ? 1 : 1.5);
    const pixelWidth=Math.round(width*scale), pixelHeight=Math.round(height*scale);
    if (pixelWidth!==canvas.width || pixelHeight!==canvas.height || ratio!==scale) {
      canvas.width=pixelWidth;
      canvas.height=pixelHeight;
      ratio=scale;
      context.setTransform(ratio,0,0,ratio,0,0);
      particles = [];
    }
    const count=Math.ceil(Math.min(settings.quality==='ultra' ? 920 : settings.quality==='eco' ? 160 : 510,
      Math.ceil(width*height/1800))*(settings.adaptive?budget:1));
    if (particles.length>count) particles.length=count;
    while (particles.length<count) particles.push(spawn());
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
