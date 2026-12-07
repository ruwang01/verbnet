// The illustrated views use the original mascot's fur and lighting. Keep a
// quaternion so free drags can pass through both poles and wrap indefinitely.
const puppyOrbitBands = [
  {tilt:-90, frames:[17]},
  {tilt:-52, frames:[12,13,14,15]},
  {tilt:0, frames:[0,1,2,3,4,5,6,7]},
  {tilt:52, frames:[8,9,10,11]},
  {tilt:90, frames:[16]},
];

function rotatePuppyView([x, y, z, w], horizontal, vertical) {
  const distance = Math.hypot(horizontal, vertical);
  if (!distance) return [x, y, z, w];
  const c = Math.cos(distance / 2);
  const factor = Math.sin(distance / 2) / distance;
  const a = vertical * factor, b = horizontal * factor;
  const rotation = [c*x + a*w + b*z, c*y + b*w - a*z, c*z + a*y - b*x, c*w - a*x - b*y];
  const length = Math.hypot(...rotation);
  return rotation.map(value => value / length);
}

// Blend only near the midpoint between neighboring views to keep the fur and
// the small facial features crisp during the rest of the drag.
function puppyViewMix(progress) {
  const t = Math.max(0, Math.min(1, (progress - .32) / .36));
  return t * t * (3 - 2 * t);
}

function puppyOrbitFrameMix(yaw, pitch) {
  const upperIndex = puppyOrbitBands.findIndex(band => band.tilt >= pitch);
  const upper = puppyOrbitBands[upperIndex];
  const lower = puppyOrbitBands[Math.max(0, upperIndex - 1)];
  const tiltMix = lower === upper ? 1 : puppyViewMix((pitch - lower.tilt) / (upper.tilt - lower.tilt));
  const candidates = [];
  for (const [band, weight] of [[lower, 1 - tiltMix], [upper, tiltMix]]) {
    if (!weight) continue;
    if (band.frames.length === 1) {
      candidates.push({frame:band.frames[0], weight});
      continue;
    }
    const position = ((yaw / 360 + 1) % 1) * band.frames.length;
    const index = Math.floor(position);
    const facingMix = puppyViewMix(position - index);
    candidates.push({frame:band.frames[index], weight:weight * (1 - facingMix)},
      {frame:band.frames[(index + 1) % band.frames.length], weight:weight * facingMix});
  }
  return candidates.sort((a,b) => b.weight - a.weight).slice(0,2).filter(candidate=>candidate.weight);
}

let puppyOrbitImages;
function loadPuppyOrbitImages() {
  if (puppyOrbitImages) return puppyOrbitImages;
  const front = new Image();
  const atlas = new Image();
  front.src = assets.puppy;
  atlas.src = assets.puppyOrbit;
  puppyOrbitImages = Promise.all([front.decode(), atlas.decode()])
    .then(() => ({front, atlas}), () => null);
  return puppyOrbitImages;
}

function createPuppyViewer(stage) {
  if (!assets.puppyOrbit || !assets.puppy) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'pup-viewer';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  if (!context) return null;

  let rotation = [0,0,0,1];
  let pictures, disposed = false, turned = false, blending = false, pendingFrame = 0;
  const resize = new ResizeObserver(() => requestDraw());
  stage.append(canvas);
  resize.observe(canvas);
  loadPuppyOrbitImages().then(result => {
    if (disposed || !result) return;
    pictures = result;
    if (turned) {
      stage.classList.add('showing-pup-viewer');
      requestDraw();
    }
  });

  function requestDraw() {
    if (!pendingFrame) pendingFrame = requestAnimationFrame(draw);
  }

  function draw() {
    pendingFrame = 0;
    if (!pictures || !turned) return;
    const ratio = Math.min(devicePixelRatio, 2);
    const width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const [x,y,z,w] = rotation;
    const forward = 1 - 2 * (x*x + y*y);
    const cameraX = 2 * (x*z - w*y), cameraY = Math.max(-1, Math.min(1, 2 * (y*z + w*x)));
    const radians = 180 / Math.PI;
    const yaw = Math.atan2(-cameraX, forward) * radians;
    const pitch = Math.asin(cameraY) * radians;
    const upX = 2 * (x*y - w*z), upY = 1 - 2 * (x*x + z*z);
    const frontX = 2 * (x*z + w*y), frontY = 2 * (y*z - w*x);
    const nearby = puppyOrbitFrameMix(yaw, pitch);
    const views = blending ? nearby : nearby.slice(0,1);
    const total = views.reduce((sum, view) => sum + view.weight, 0);
    const side = Math.min(width, height) * .92;
    const movement = side * .07;
    const roll = Math.atan2(upX, upY);
    const cell = pictures.atlas.naturalWidth / 5;

    context.clearRect(0, 0, width, height);
    context.save();
    context.translate(width / 2 - cameraX * movement, height * .51);
    context.globalCompositeOperation = 'lighter';
    for (const {frame, weight} of views) {
      context.save();
      context.globalAlpha = weight / total;
      // The straight-overhead images already show the projected upper side.
      if (frame === 16 || frame === 17) {
        context.rotate(Math.atan2(-frontX, -frontY) + (frame === 17 ? Math.PI : 0));
      } else {
        context.rotate(roll);
      }
      if (frame === 0) {
        context.drawImage(pictures.front, -side / 2, -side / 2, side, side);
      } else {
        context.drawImage(pictures.atlas, frame % 5 * cell, Math.floor(frame / 5) * cell, cell, cell,
          -side / 2, -side / 2, side, side);
      }
      context.restore();
    }
    context.restore();
  }

  return {
    turn(dx, dy, duringDrag = false) {
      const radius = Math.max(25, Math.min(canvas.clientWidth, canvas.clientHeight) * .29);
      rotation = rotatePuppyView(rotation, dx / radius, dy / radius);
      turned = true;
      blending = duringDrag;
      if (pictures) stage.classList.add('showing-pup-viewer');
      requestDraw();
    },
    finishDrag() {
      blending = false;
      requestDraw();
    },
    reset() {
      rotation = [0,0,0,1];
      turned = false;
      blending = false;
      stage.classList.remove('showing-pup-viewer');
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(pendingFrame);
      resize.disconnect();
      canvas.remove();
      stage.classList.remove('showing-pup-viewer');
    },
  };
}
