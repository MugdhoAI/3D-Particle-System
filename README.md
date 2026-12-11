<img src="./docs/assets/3d-particle-system-hero.svg?v=1" width="100%" alt="3D Particle System: a gold dust particle core with a ring, controlled by hand gestures" />

# 3D Particle System

107,000 gold dust particles rest as a dotted globe with a wide tilted ring of fine nano dust.
About 3,500 more grains stream in from the dark, spiral down, and merge into the glowing core.
Your webcam reads your hand gestures and turns them into assembly, shattering, depth, rotation, and a two hand heart.
Everything runs from one static file, with no build step.

**Live demo:** https://3d-particle-system-nu.vercel.app/ (needs a webcam for gesture control)

## Gestures

| Gesture | Effect |
| --- | --- |
| Fist | Assemble the core and pull the accretion stream in faster |
| Open hand | Shatter the dust across the screen |
| Gun (L shape) | Depth control: move your hand toward or away from the camera |
| Swipe | Rotate the view |
| Gun (L shape) + swipe (two hands) | Depth control with one hand, rotate with the other |
| Heart (two hands) | Morph into a heart shape |
| Mouse drag | Rotate the view, no webcam needed |
| Arrow keys | Rotate the view, no webcam needed |

## How it works

- The core is a Fibonacci sphere shell of 42,000 grains, so the globe keeps a clean dotted surface and a crisp round silhouette.
- The ring holds 65,000 finer nano particles in a wide tilted band from 1.25x to 1.95x the core radius, with density peaking near the inner edge and fading outward.
- A small custom glow shader gives every particle its own size and brightness, with soft round falloff and depth dimming.
- About 3,500 accretion stream grains spawn outside the globe, biased toward the upper right like the banner, spiral in while accelerating and brightening, flash as they merge into the core, and respawn.
- A soft halo sprite behind the globe breathes slowly, so the core glows without washing out the dotted shell.
- The open hand shatter eases particles to random points across the screen volume, and gesture hysteresis keeps a briefly misread hand from dragging the scatter back into the core.
- Each hand keeps its own identity and role. A gun hand controls depth while the other hand rotates, and the rotating hand cannot trigger a shatter while the gun hand is up.
- The view spins around the ring axis, so the globe turns inside its ring instead of tumbling end over end.
- Auto quality scaling protects weaker machines. Sustained low frame rate first drops the pixel ratio, then thins the drawn particles in steps while keeping the same core and ring balance. Sustained headroom steps quality back up.
- MediaPipe Hands tracks up to two hands and classifies gestures from the 21 hand landmarks. While hand tracking loads, the globe, stream, mouse drag, and arrow keys already work.
- The whole app is one static `index.html`. There is no build step and nothing to install.

## Tech stack

Three.js r128, MediaPipe Hands, and vanilla JavaScript. No build step.

## Run it locally

1. Serve the folder over HTTP, for example `python3 -m http.server` or `npx serve .`
2. Open http://localhost:8000 and allow camera access.
3. Stand where your hand is visible to the webcam.

Serving over HTTP is the reliable path for camera access. Opening the file directly also works in most browsers. Without a webcam, dragging with the mouse or pressing the arrow keys still rotates the view.

## Tests

Regression tests run with Node.js, with no extra packages needed:

```sh
node --test test/swipe-reentry.test.js
```

The 53 tests cover gesture classification and hysteresis, scatter and reassembly, two hand roles, the heart morph, the globe and ring base form, the accretion stream and core glow, auto quality scaling, hand tracking loading and camera failure states, and mouse and keyboard rotation.

## License

MIT. See [LICENSE](LICENSE).
