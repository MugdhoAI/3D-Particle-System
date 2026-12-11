<img src="./docs/assets/3d-particle-system-hero.svg?v=1" width="100%" alt="3D Particle System: a gold dust particle core with a ring, controlled by hand gestures" />

# 3D Particle System

A 3D particle system you control with your hands. 60,000 gold dust particles rest as a dotted globe with a thin tilted ring, the same base form as the banner above, and your webcam reads your gestures: make a fist to pull the dust together, open your hand to shatter it, hold a gun shape to push it closer or pull it back, swipe to spin the view, or form a heart with both hands to morph the dust into a heart shape. Without a webcam, dragging with the mouse or pressing the arrow keys rotates the view, and if the camera cannot start the page says so instead of hanging.

**Live demo:** https://3d-particle-system-nu.vercel.app/ (needs a webcam)

## Run it locally

1. Serve the folder over HTTP, for example `python3 -m http.server` or `npx serve .`
2. Open http://localhost:8000 and allow camera access.
3. Stand where your hand is visible to the webcam.

Serving over HTTP is the reliable path for camera access. Opening the file directly also works in most browsers.

## Gestures

| Gesture | Effect |
| --- | --- |
| Fist | Assemble the core |
| Open hand | Shatter / explode |
| Gun (L shape) | Depth control: move your hand toward or away from the camera |
| Swipe | Rotate the view |
| Heart (two hands) | Morph into a heart shape |
| Mouse drag | Rotate the view, no webcam needed |
| Arrow keys | Rotate the view, no webcam needed |

## How it works

- Three.js (r128) renders the 60,000 particles as a Fibonacci globe shell with a thin tilted Saturn style ring, each particle with its own size and brightness from a small glow shader. The view spins around the ring axis, so the globe turns inside its ring.
- MediaPipe Hands tracks one hand from the webcam and classifies each gesture from the 21 hand landmarks.
- Everything is one static file, `index.html`. No build step, nothing to install.

## Tests

Regression tests run with Node.js, no extra packages needed:

```sh
node --test test/swipe-reentry.test.js
```

They cover swipe momentum, what happens when your hand leaves the frame and comes back, gesture reset, the shatter radius bound, the pixel ratio cap and its fallback, frame timing, swipe friction, the idle spin direction, gesture classification, mouse drag rotation, keyboard rotation, the gun depth range, camera startup and what happens when the camera cannot start, the heart point cloud, the two hand heart pose, the morph onto the heart shape, shattering a particle at the exact center, the per particle size attribute, the globe shell and tilted ring base form, and the assembled start.
