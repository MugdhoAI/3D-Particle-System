<img src="./docs/assets/3d-particle-system-hero.svg?v=1" width="100%" alt="3D Particle System: a gold dust particle core with a ring, controlled by hand gestures" />

# 3D Particle System

A 3D particle system you control with your hands. 107,000 gold dust particles rest as a dotted globe with a wide tilted ring of fine nano dust, the same base form as the banner above, while about 3,500 more grains stream in from the dark, spiral down, and merge into the glowing core. Your webcam reads your gestures: make a fist to pull the dust together, open your hand to shatter it across the screen, hold a gun shape to push it closer or pull it back, swipe to spin the view, hold the gun shape with one hand and swipe with the other to control depth and rotation together, or form a heart with both hands to morph the dust into a heart shape. Without a webcam, dragging with the mouse or pressing the arrow keys rotates the view, and if the camera cannot start the page says so instead of hanging.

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
| Gun (L shape) + swipe (two hands) | Depth control with one hand, rotate with the other |
| Heart (two hands) | Morph into a heart shape |
| Mouse drag | Rotate the view, no webcam needed |
| Arrow keys | Rotate the view, no webcam needed |

## How it works

- Three.js (r128) renders the 107,000 particles as a Fibonacci globe shell of 42,000 grains with a wide tilted Saturn style ring of 65,000 finer nano particles, its density peaking near the inner edge and fading outward, each particle with its own size and brightness from a small glow shader. About 3,500 accretion stream grains spawn on a shell outside the globe, biased toward the upper right like the banner, spiral in around the globe axis accelerating and brightening, flash as they merge into the core, and respawn, a constant rain of gold feeding the planet. A soft halo sprite behind the globe breathes slowly so the core glows. A fist pulls the stream in faster, the open hand shatter fades it out, and the heart pose fades both stream and halo away. The shatter eases every particle out to a random point across the screen volume, and gesture hysteresis keeps a briefly misread hand from dragging the scatter back into the core. The view spins around the ring axis, so the globe turns inside its ring.
- MediaPipe Hands tracks up to two hands from the webcam and classifies each gesture from the 21 hand landmarks. Each hand keeps its own identity and role, so a gun hand controls depth while the other hand rotates the view.
- Everything is one static file, `index.html`. No build step, nothing to install.

## Tests

Regression tests run with Node.js, no extra packages needed:

```sh
node --test test/swipe-reentry.test.js
```

They cover swipe momentum, what happens when your hand leaves the frame and comes back, gesture reset, the screen filling scatter and its reshuffle on every shatter, gesture hysteresis against brief misreads, the two hand depth and rotate roles, the pixel ratio cap and its fallback, frame timing, swipe friction, the idle spin direction, gesture classification, mouse drag rotation, keyboard rotation, the gun depth range, camera startup and what happens when the camera cannot start, the heart point cloud, the two hand heart pose, the morph onto the heart shape, shattering a particle at the exact center, the per particle size attribute with finer nano ring grains, the globe shell and tilted nano ring base form, the assembled start, the accretion stream spanning its spawn shell to the core surface and brightening as it falls in, its respawn cycle over a simulated minute, the fist pulling the stream in faster, and the breathing core glow halo fading for the heart and dimming for the shatter.
