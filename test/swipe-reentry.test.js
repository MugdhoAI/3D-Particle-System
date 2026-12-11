// Regression test: swipe rotation must not jump when the hand leaves the
// frame and re-enters at a different x position.
//
// The page measures a swipe by comparing the wrist x against the previous
// frame's value. If the hand disappears and comes back somewhere else, the
// old code compared against the stale position and applied the whole gap as
// one huge swipe, spinning the view. The fix only applies the delta when
// the hand was present in the previous frame.
//
// Run with: node test/swipe-reentry.test.js
// Set INDEX_HTML to point at another copy of the page to test it instead.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');
const assert = require('node:assert');

const htmlPath = process.env.INDEX_HTML || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const match = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(match, 'inline script block not found in index.html');

// --- Browser / library stubs, just enough to run the page script ---
class StubColor { setHex() { this.r = 0; this.g = 0; this.b = 0; return this; } }
class StubBufferAttribute {
    constructor(array) { this.array = array; }
    getX(i) { return this.array[i * 3]; }
    getY(i) { return this.array[i * 3 + 1]; }
    getZ(i) { return this.array[i * 3 + 2]; }
    setXYZ(i, x, y, z) { this.array[i * 3] = x; this.array[i * 3 + 1] = y; this.array[i * 3 + 2] = z; }
}
class StubBufferGeometry {
    constructor() { this.attributes = {}; }
    setAttribute(name, attr) { this.attributes[name] = attr; }
}
class StubPoints {
    constructor() {
        this.position = { z: 0 };
        this.rotation = { y: 0 };
        this.quaternion = { setFromAxisAngle() {} };
    }
}
class StubVector3 {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}
class StubRenderer {
    constructor() { this.domElement = {}; }
    setSize() {}
    setPixelRatio(r) { this.pixelRatio = r; }
    render() {}
}
class StubClock {
    // Tests set StubClock.delta to simulate short or long frames,
    // and StubClock.elapsed to move the breathing halo through time.
    static delta = 1 / 60;
    static elapsed = 0;
    getDelta() { return StubClock.delta; }
    getElapsedTime() { return StubClock.elapsed; }
}
class StubSprite {
    constructor(material) {
        this.material = material;
        this.position = { x: 0, y: 0, z: 0 };
        this.scale = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } };
        this.renderOrder = 0;
    }
}
class StubHands { setOptions() {} onResults(fn) { StubHands.handler = fn; } }
class StubCamera {
    // Tests set StubCamera.failStart to simulate a denied webcam, and
    // read StubCamera.started to check the page started the camera.
    static failStart = false;
    static started = false;
    start() {
        StubCamera.started = true;
        return StubCamera.failStart ? Promise.reject(new Error('denied')) : Promise.resolve();
    }
}

// Load the page once per device pixel ratio, so tests can check behaviour
// that depends on it, such as the pixel ratio cap.
function loadPage(devicePixelRatio) {
    const sandbox = {
        console,
        window: {
            innerWidth: 800, innerHeight: 600, devicePixelRatio,
            __listeners: {},
            addEventListener(type, fn) { (this.__listeners[type] = this.__listeners[type] || []).push(fn); },
        },
        document: {
            getElementById: () => ({ innerText: '', style: {} }),
            createElement: () => ({
                width: 0,
                height: 0,
                getContext: () => ({
                    createRadialGradient: () => ({ addColorStop() {} }),
                    fillRect() {},
                }),
            }),
            body: { appendChild() {} },
        },
        requestAnimationFrame: () => {},
        THREE: {
            Scene: class { add() {} },
            FogExp2: class {},
            PerspectiveCamera: class { constructor() { this.position = { z: 0 }; } updateProjectionMatrix() {} },
            WebGLRenderer: StubRenderer,
            CanvasTexture: class {},
            BufferGeometry: StubBufferGeometry,
            BufferAttribute: StubBufferAttribute,
            Color: StubColor,
            PointsMaterial: class {},
            ShaderMaterial: class { constructor(params) { Object.assign(this, params); } },
            SpriteMaterial: class { constructor(params) { Object.assign(this, params); } },
            Sprite: StubSprite,
            AdditiveBlending: 2,
            Points: StubPoints,
            Vector3: StubVector3,
            Clock: StubClock,
        },
        Hands: StubHands,
        Camera: StubCamera,
    };
    vm.createContext(sandbox);

    // Expose the page's own onResults and rotation state to the test.
    const hook = '\n;globalThis.__hook = { onResults, animate, analyzeGesture, dispatch(type, event) { for (const fn of (window.__listeners[type] || [])) fn(event); }, get velocity() { return rotationVelocity; }, set velocity(v) { rotationVelocity = v; }, get gesture() { return CURRENT_GESTURE; }, set gesture(g) { CURRENT_GESTURE = g; }, get targetZ() { return targetZ; }, get positions() { return geometry.attributes.position.array; }, get targets() { return geometry.attributes.target.array; }, get pixelRatio() { return renderer.pixelRatio; }, get attributeNames() { return Object.keys(geometry.attributes); }, get heartTargets() { return geometry.attributes.heartTarget.array; }, get scatterTargets() { return scatterTargets; }, get gestureText() { return uiGesture.innerText; }, get sizes() { return geometry.attributes.size.array; }, get statusText() { return uiStatus.innerText; }, get cameraStarted() { return Camera.started; }, get trackerWired() { return typeof Hands.handler === "function"; }, get streamCount() { return STREAM_COUNT; }, get streamPositions() { return streamGeometry.attributes.position.array; }, get streamGlow() { return streamGeometry.attributes.glow.array; }, get streamProgress() { return streamProgress; }, get streamFade() { return streamFade; }, get streamSpeed() { return streamSpeed; }, get haloOpacity() { return haloMaterial.opacity; }, get haloScale() { return halo.scale.x; }, get haloFade() { return haloFade; } };';
    vm.runInContext(match[1] + hook, sandbox);
    const hookObj = sandbox.__hook;
    assert.ok(hookObj && typeof hookObj.onResults === 'function', 'onResults hook missing');
    return hookObj;
}

const hookObj = loadPage(1);

function handResults(wristX) {
    // 21 landmarks. Fingertips sit farther from the wrist than the knuckles,
    // so the page reads this as an open hand; the gesture itself is not what
    // this test measures.
    const landmarks = [];
    for (let i = 0; i < 21; i++) landmarks.push({ x: wristX + 0.1, y: 0.5, z: 0 });
    landmarks[0] = { x: wristX, y: 0.5, z: 0 }; // wrist
    for (const mcp of [5, 9, 13, 17]) landmarks[mcp] = { x: wristX + 0.05, y: 0.5, z: 0 };
    return { multiHandLandmarks: [landmarks] };
}
const noHandResults = { multiHandLandmarks: [] };

function gunResults(wristX) {
    // Index extended, thumb extended, middle, ring, and pinky folded:
    // the page reads this as the GUN depth-control pose.
    const landmarks = [];
    for (let i = 0; i < 21; i++) landmarks.push({ x: wristX + 0.05, y: 0.5, z: 0 });
    landmarks[0] = { x: wristX, y: 0.5, z: 0 }; // wrist
    landmarks[4] = { x: wristX + 0.3, y: 0.5, z: 0 }; // thumb tip, far from index knuckle
    landmarks[8] = { x: wristX + 0.2, y: 0.5, z: 0 }; // index tip, extended
    for (const tip of [12, 16, 20]) landmarks[tip] = { x: wristX + 0.01, y: 0.5, z: 0 }; // folded tips
    return { multiHandLandmarks: [landmarks] };
}

function swipeResults(wristX) {
    // Two fingers folded, two extended: the page reads this as a swipe pose.
    const landmarks = [];
    for (let i = 0; i < 21; i++) landmarks.push({ x: wristX + 0.05, y: 0.5, z: 0 });
    landmarks[0] = { x: wristX, y: 0.5, z: 0 }; // wrist
    landmarks[8] = { x: wristX + 0.2, y: 0.5, z: 0 }; // index tip, extended
    landmarks[12] = { x: wristX + 0.01, y: 0.5, z: 0 }; // middle tip, folded
    landmarks[16] = { x: wristX + 0.2, y: 0.5, z: 0 }; // ring tip, extended
    landmarks[20] = { x: wristX + 0.01, y: 0.5, z: 0 }; // pinky tip, folded
    return { multiHandLandmarks: [landmarks] };
}

test('hand re-entering at a new position does not spin the view', () => {
    hookObj.onResults(handResults(0.2)); // hand present at x = 0.2
    hookObj.onResults(noHandResults);    // hand leaves the frame
    hookObj.velocity = 0;                // isolate the re-entry step
    hookObj.onResults(handResults(0.9)); // hand returns at x = 0.9
    assert.ok(Math.abs(hookObj.velocity) < 1e-9,
        `expected no rotation kick on re-entry, got velocity ${hookObj.velocity}`);
});

test('a real swipe across consecutive frames still adds momentum', () => {
    hookObj.onResults(handResults(0.4)); // entry frame
    hookObj.velocity = 0;
    hookObj.onResults(handResults(0.6)); // moves 0.2 in the next frame
    assert.ok(Math.abs(hookObj.velocity - (-0.2 * 0.05)) < 1e-9,
        `expected velocity -0.01 from a 0.2 swipe, got ${hookObj.velocity}`);
});

test('losing the hand resets the gesture and depth target', () => {
    hookObj.onResults(gunResults(0.5)); // GUN pose sets a depth target
    assert.equal(hookObj.gesture, 'GUN');
    assert.notEqual(hookObj.targetZ, 0);
    hookObj.onResults(noHandResults); // hand leaves the frame
    assert.equal(hookObj.gesture, 'NONE');
    assert.equal(hookObj.targetZ, 0);
});

test('the shatter scatters across the screen and stays in frame', () => {
    const page = loadPage(1);
    page.gesture = 'OPEN';
    StubClock.delta = 1 / 60;
    for (let n = 0; n < 300; n++) page.animate(); // five seconds of shattering
    const pos = page.positions;
    let maxR = 0, totalR = 0, maxX = 0, maxY = 0;
    for (let i = 0; i < pos.length; i += 3) {
        const r = Math.hypot(pos[i], pos[i + 1], pos[i + 2]);
        if (r > maxR) maxR = r;
        totalR += r;
        if (Math.abs(pos[i]) > maxX) maxX = Math.abs(pos[i]);
        if (Math.abs(pos[i + 1]) > maxY) maxY = Math.abs(pos[i + 1]);
    }
    const meanR = totalR / (pos.length / 3);
    assert.ok(maxR <= 66, `expected the scatter to stay in frame, max radius ${maxR}`);
    assert.ok(meanR > 24, `expected a real scatter, not a core, mean radius ${meanR}`);
    assert.ok(maxX > 40 && maxY > 24,
        `expected the dust to fill the screen, reached x ${maxX} y ${maxY}`);
});

test('scatter targets sit in the screen volume and reshuffle each shatter', () => {
    const page = loadPage(1);
    page.gesture = 'OPEN';
    StubClock.delta = 1 / 60;
    page.animate();
    const first = Float32Array.from(page.scatterTargets);
    let maxR = 0, totalR = 0;
    for (let i = 0; i < first.length; i += 3) {
        const r = Math.hypot(first[i], first[i + 1], first[i + 2]);
        if (r > maxR) maxR = r;
        totalR += r;
    }
    assert.ok(maxR <= 62 + 1e-4, `scatter target past the bound: ${maxR}`);
    assert.ok(totalR / (first.length / 3) > 26,
        `scatter targets huddle near the core, mean radius ${totalR / (first.length / 3)}`);
    page.gesture = 'FIST';
    page.animate();
    page.gesture = 'OPEN';
    page.animate();
    let changed = 0;
    for (let i = 0; i < first.length; i++) {
        if (Math.abs(first[i] - page.scatterTargets[i]) > 0.01) changed++;
    }
    assert.ok(changed > first.length * 0.9,
        `expected a fresh scatter, only ${changed} of ${first.length} values changed`);
});

test('an open hand with one bent finger still reads as OPEN', () => {
    const page = loadPage(1);
    const results = handResults(0.5);
    results.multiHandLandmarks[0][20] = { x: 0.51, y: 0.5, z: 0 }; // pinky folded
    page.onResults(results);
    assert.equal(page.gesture, 'OPEN');
});

test('a held open hand survives brief misreads, then lets go', () => {
    const page = loadPage(1);
    page.onResults(handResults(0.5));
    assert.equal(page.gesture, 'OPEN');
    for (let n = 0; n < 9; n++) page.onResults(swipeResults(0.5));
    assert.equal(page.gesture, 'OPEN', 'brief misreads must not implode the scatter');
    page.onResults(swipeResults(0.5));
    assert.equal(page.gesture, 'SWIPE', 'a sustained weak pose ends the hold');
});

test('a held fist survives brief misreads and strong gestures switch at once', () => {
    const page = loadPage(1);
    page.onResults(fistResults(0.5));
    assert.equal(page.gesture, 'FIST');
    for (let n = 0; n < 9; n++) page.onResults(swipeResults(0.5));
    assert.equal(page.gesture, 'FIST');
    page.onResults(handResults(0.5)); // deliberate open hand: no hold delay
    assert.equal(page.gesture, 'OPEN');
    page.onResults(fistResults(0.5)); // deliberate fist reassembles at once
    assert.equal(page.gesture, 'FIST');
});

test('the depth fog keeps scattered dust bright', () => {
    const fog = html.match(/float fog = ([0-9.]+) \+ ([0-9.]+) \* exp\(-([0-9.]+) \* vDepth \* vDepth\);/);
    assert.ok(fog, 'fog formula with a brightness floor not found');
    const [, floor, scale, coeff] = fog.map(Number);
    const brightness = (depth) => floor + scale * Math.exp(-coeff * depth * depth);
    assert.ok(brightness(84) > 0.75,
        `far scattered dust would go dark: ${brightness(84)} at depth 84`);
    assert.ok(brightness(65) < brightness(35),
        'the far side of the globe should still sit back a little');
});

test('pixel ratio is capped at 2 on high-DPI screens', () => {
    const page = loadPage(3);
    assert.equal(page.pixelRatio, 2);
});

test('a partially folded hand reads as SWIPE', () => {
    hookObj.onResults(swipeResults(0.5));
    assert.equal(hookObj.gesture, 'SWIPE');
});

function totalDistanceToTargets(page) {
    const pos = page.positions;
    const tgt = page.targets;
    let total = 0;
    const before = [];
    for (let i = 0; i < pos.length; i += 3) {
        const d = Math.hypot(pos[i] - tgt[i], pos[i + 1] - tgt[i + 1], pos[i + 2] - tgt[i + 2]);
        before.push(d);
        total += d;
    }
    return { before, total };
}

test('a long frame after a tab switch does not overshoot the assembled targets', () => {
    const page = loadPage(1);
    page.gesture = 'FIST';
    const { before, total: totalBefore } = totalDistanceToTargets(page);
    StubClock.delta = 5; // five seconds since the last frame, as after a tab switch
    try {
        page.animate();
    } finally {
        StubClock.delta = 1 / 60;
    }
    const pos = page.positions;
    const tgt = page.targets;
    let totalAfter = 0;
    for (let n = 0, i = 0; i < pos.length; i += 3, n++) {
        const d = Math.hypot(pos[i] - tgt[i], pos[i + 1] - tgt[i + 1], pos[i + 2] - tgt[i + 2]);
        totalAfter += d;
        assert.ok(d <= before[n] + 1e-3,
            `particle ${n} moved away from its target: ${before[n]} to ${d}`);
    }
    assert.ok(totalAfter < totalBefore * 0.9,
        `expected assembly to make progress, total distance ${totalBefore} to ${totalAfter}`);
    assert.ok(totalAfter > totalBefore * 0.5,
        `expected a clamped step, not a teleport to the targets, total distance ${totalBefore} to ${totalAfter}`);
});

test('swipe friction decays per second, not per frame', () => {
    // Half a second of decay at 60fps and at 30fps must end at the same velocity.
    const at60 = loadPage(1);
    at60.velocity = 0.02;
    StubClock.delta = 1 / 60;
    for (let n = 0; n < 30; n++) at60.animate();

    const at30 = loadPage(1);
    at30.velocity = 0.02;
    StubClock.delta = 1 / 30;
    try {
        for (let n = 0; n < 15; n++) at30.animate();
    } finally {
        StubClock.delta = 1 / 60;
    }
    assert.ok(Math.abs(at60.velocity - at30.velocity) < 1e-9,
        `expected equal decay over 0.5s, got ${at60.velocity} at 60fps and ${at30.velocity} at 30fps`);
    assert.ok(at60.velocity > 0.0005 && at60.velocity < 0.02,
        `expected partial decay, got ${at60.velocity}`);
});

test('the idle spin keeps the direction of a decayed swipe', () => {
    const page = loadPage(1);
    page.velocity = -0.02; // a leftward swipe
    StubClock.delta = 1 / 60;
    for (let n = 0; n < 80; n++) page.animate(); // decay below the idle floor
    assert.equal(page.velocity, -0.0005,
        `expected the idle spin to stay leftward, got ${page.velocity}`);
});

test('pixel ratio falls back to 1 when devicePixelRatio is missing', () => {
    const page = loadPage(undefined);
    assert.equal(page.pixelRatio, 1);
});

test('a particle at the exact center still shatters outward', () => {
    const page = loadPage(1);
    const pos = page.positions;
    pos[0] = 0; pos[1] = 0; pos[2] = 0; // particle 0 sits at the center
    page.gesture = 'OPEN';
    StubClock.delta = 1 / 60;
    page.animate();
    const moved = Math.hypot(pos[0], pos[1], pos[2]);
    assert.ok(moved > 0, `expected the center particle to move, stayed at ${moved}`);
});

test('the geometry carries a varied per-particle size attribute', () => {
    const page = loadPage(1);
    assert.ok(page.attributeNames.includes('size'),
        `expected a size attribute, got ${page.attributeNames.join(', ')}`);
    const sizes = page.sizes;
    assert.equal(sizes.length, page.positions.length / 3);
    let min = Infinity, max = -Infinity;
    for (const size of sizes) {
        assert.ok(size >= 0.06 && size <= 0.47, `size out of range: ${size}`);
        if (size < min) min = size;
        if (size > max) max = size;
    }
    assert.ok(max - min > 0.2, `expected varied sizes, got ${min} to ${max}`);
});

test('dragging with the mouse rotates the view', () => {
    const page = loadPage(1);
    page.velocity = 0;
    page.dispatch('pointermove', { clientX: 150 }); // no drag in progress: ignored
    assert.equal(page.velocity, 0);
    page.dispatch('pointerdown', { clientX: 100 });
    page.dispatch('pointermove', { clientX: 150 }); // 50px to the right
    assert.ok(Math.abs(page.velocity - (-50 * 0.002)) < 1e-9,
        `expected velocity -0.1 from a 50px drag, got ${page.velocity}`);
    page.dispatch('pointerup', {});
    page.velocity = 0;
    page.dispatch('pointermove', { clientX: 200 }); // after release: ignored
    assert.equal(page.velocity, 0);
});

function fistResults(wristX) {
    // Every fingertip sits closer to the wrist than its knuckle, so the
    // page reads this as a fist.
    const landmarks = [];
    for (let i = 0; i < 21; i++) landmarks.push({ x: wristX + 0.01, y: 0.5, z: 0 });
    landmarks[0] = { x: wristX, y: 0.5, z: 0 }; // wrist
    for (const mcp of [5, 9, 13, 17]) landmarks[mcp] = { x: wristX + 0.05, y: 0.5, z: 0 };
    return { multiHandLandmarks: [landmarks] };
}

test('gesture classification reads fist, open, and gun poses', () => {
    hookObj.onResults(fistResults(0.5));
    assert.equal(hookObj.gesture, 'FIST');
    hookObj.onResults(handResults(0.5));
    assert.equal(hookObj.gesture, 'OPEN');
    hookObj.onResults(gunResults(0.5));
    assert.equal(hookObj.gesture, 'GUN');
});

function closeGunResults() {
    // Same gun pose as gunResults, but the landmarks span a large box:
    // a big bounding box reads as a hand close to the camera.
    const landmarks = [];
    for (let i = 0; i < 21; i++) landmarks.push({ x: 0.55, y: 0.5, z: 0 });
    landmarks[0] = { x: 0.5, y: 0.5, z: 0 }; // wrist
    landmarks[4] = { x: 0.5, y: 0.95, z: 0 }; // thumb tip, well clear of the index knuckle
    landmarks[5] = { x: 0.6, y: 0.5, z: 0 }; // index knuckle
    landmarks[8] = { x: 0.9, y: 0.5, z: 0 }; // index tip, extended
    for (const mcp of [9, 13, 17]) landmarks[mcp] = { x: 0.6, y: 0.5, z: 0 };
    for (const tip of [12, 16, 20]) landmarks[tip] = { x: 0.55, y: 0.5, z: 0 }; // folded tips
    return { multiHandLandmarks: [landmarks] };
}

test('gun depth control maps hand size to the depth range', () => {
    hookObj.onResults(gunResults(0.5)); // flat hand: zero bounding box area reads as far away
    assert.equal(hookObj.gesture, 'GUN');
    assert.equal(hookObj.targetZ, 20);
    hookObj.onResults(closeGunResults()); // large bounding box reads as close to the camera
    assert.equal(hookObj.gesture, 'GUN');
    assert.equal(hookObj.targetZ, -50);
});

test('the arrow keys rotate the view', () => {
    const page = loadPage(1);
    page.velocity = 0;
    page.dispatch('keydown', { key: 'ArrowRight' });
    assert.ok(Math.abs(page.velocity - (-0.05)) < 1e-9,
        `expected velocity -0.05 from ArrowRight, got ${page.velocity}`);
    page.dispatch('keydown', { key: 'ArrowLeft' });
    assert.equal(page.velocity, 0);
    page.dispatch('keydown', { key: 'a' }); // unrelated keys are ignored
    assert.equal(page.velocity, 0);
});

test('the camera starts and the tracker is wired to the results handler', () => {
    const page = loadPage(1);
    assert.equal(page.cameraStarted, true);
    assert.equal(page.trackerWired, true);
});

test('a camera that cannot start reports itself instead of hanging', async () => {
    StubCamera.failStart = true;
    try {
        const page = loadPage(1);
        await new Promise((resolve) => setImmediate(resolve)); // let the rejection land
        assert.match(page.statusText, /Camera unavailable/);
    } finally {
        StubCamera.failStart = false;
    }
});

test('the heart targets form a filled heart point cloud', () => {
    const page = loadPage(1);
    const heart = page.heartTargets;
    assert.equal(heart.length, page.positions.length);
    let leftLobe = 0, rightLobe = 0, bottomTip = 0;
    for (let i = 0; i < heart.length; i += 3) {
        const x = heart[i], y = heart[i + 1], z = heart[i + 2];
        assert.ok(Math.abs(x) <= 19.3, `heart x out of range: ${x}`);
        assert.ok(y >= -20.5 && y <= 14.5, `heart y out of range: ${y}`);
        assert.ok(Math.abs(z) <= 1.5, `heart z out of range: ${z}`);
        if (y > 13 && x < -5) leftLobe++;
        if (y > 13 && x > 5) rightLobe++;
        if (y < -19) bottomTip++;
    }
    assert.ok(leftLobe > 0 && rightLobe > 0, 'expected both heart lobes to be populated');
    assert.ok(bottomTip > 0, 'expected the heart bottom tip to be populated');
});

function heartHandsResults() {
    // Two hands forming the heart pose: thumb tips meet at the bottom,
    // index tips meet at the top, the other fingertips curve along the
    // upper arcs, and the wrists splay out to the sides.
    function hand(wrist, thumbTip, indexTip, middleTip, ringTip, pinkyTip) {
        const landmarks = [];
        for (let i = 0; i < 21; i++) landmarks.push({ x: wrist.x, y: wrist.y, z: 0 });
        landmarks[0] = wrist;
        landmarks[4] = thumbTip;
        landmarks[8] = indexTip;
        landmarks[12] = middleTip;
        landmarks[16] = ringTip;
        landmarks[20] = pinkyTip;
        return landmarks;
    }
    const left = hand(
        { x: 0.32, y: 0.62, z: 0 }, { x: 0.47, y: 0.60, z: 0 }, { x: 0.485, y: 0.34, z: 0 },
        { x: 0.36, y: 0.32, z: 0 }, { x: 0.28, y: 0.36, z: 0 }, { x: 0.21, y: 0.44, z: 0 });
    const right = hand(
        { x: 0.68, y: 0.62, z: 0 }, { x: 0.53, y: 0.60, z: 0 }, { x: 0.515, y: 0.34, z: 0 },
        { x: 0.64, y: 0.32, z: 0 }, { x: 0.72, y: 0.36, z: 0 }, { x: 0.79, y: 0.44, z: 0 });
    return { multiHandLandmarks: [left, right] };
}

test('two hands in the heart pose read as HEART', () => {
    const page = loadPage(1);
    page.onResults(heartHandsResults());
    assert.equal(page.gesture, 'HEART');
});

test('two open hands side by side do not read as a heart', () => {
    const page = loadPage(1);
    page.onResults({ multiHandLandmarks: [handResults(0.2).multiHandLandmarks[0], handResults(0.7).multiHandLandmarks[0]] });
    assert.notEqual(page.gesture, 'HEART');
});

function totalDistanceToHeart(page) {
    const pos = page.positions;
    const heart = page.heartTargets;
    let total = 0;
    for (let i = 0; i < pos.length; i += 3) {
        total += Math.hypot(pos[i] - heart[i], pos[i + 1] - heart[i + 1], pos[i + 2] - heart[i + 2]);
    }
    return total;
}

test('the heart pose morphs the particles onto the heart shape', () => {
    const page = loadPage(1);
    page.onResults(heartHandsResults());
    assert.equal(page.gesture, 'HEART');
    const before = totalDistanceToHeart(page);
    StubClock.delta = 1 / 60;
    for (let n = 0; n < 60; n++) page.animate(); // one second of morphing
    const after = totalDistanceToHeart(page);
    assert.ok(after < before * 0.05,
        `expected the morph to nearly complete, distance ${before} to ${after}`);
});

test('the base form targets are a globe shell with a wide tilted ring', () => {
    const page = loadPage(1);
    const targets = page.targets;
    let shell = 0, ring = 0;
    let ringMinY = Infinity, ringMaxY = -Infinity, ringMaxX = 0;
    // Ring plane normal after the tilt and slope baked into the targets
    const nx = -Math.cos(0.32) * Math.sin(0.14);
    const ny = Math.cos(0.32) * Math.cos(0.14);
    const nz = Math.sin(0.32);
    for (let i = 0; i < targets.length; i += 3) {
        const x = targets[i], y = targets[i + 1], z = targets[i + 2];
        const r = Math.hypot(x, y, z);
        if (r > 14.85 && r < 15.15) {
            shell++;
        } else {
            ring++;
            assert.ok(r > 18.6 && r < 29.4, `ring radius out of band: ${r}`);
            const planeOffset = Math.abs(x * nx + y * ny + z * nz);
            assert.ok(planeOffset <= 0.36, `ring particle off its plane: ${planeOffset}`);
            if (y < ringMinY) ringMinY = y;
            if (y > ringMaxY) ringMaxY = y;
            if (Math.abs(x) > ringMaxX) ringMaxX = Math.abs(x);
        }
    }
    assert.equal(shell, 42000, 'expected the core on the globe shell');
    assert.equal(ring, 65000, 'expected the rest in the nano ring');
    // Tilted, not flat: the ring reaches well above and below the center
    // line while staying inside its outer radius sideways.
    assert.ok(ringMaxY > 6 && ringMinY < -6, `ring looks flat: y ${ringMinY} to ${ringMaxY}`);
    assert.ok(ringMaxX > 27 && ringMaxX < 29.4, `ring width out of range: ${ringMaxX}`);
});

test('ring density peaks in the inner third of the wide band', () => {
    const page = loadPage(1);
    const targets = page.targets;
    // Band runs 18.75 to 29.25; count ten slices across it.
    const slices = new Array(10).fill(0);
    let radiusTotal = 0;
    for (let i = 42000; i < 107000; i++) {
        const r = Math.hypot(targets[i * 3], targets[i * 3 + 1], targets[i * 3 + 2]);
        radiusTotal += r;
        slices[Math.min(9, Math.floor((r - 18.75) / 1.05))]++;
    }
    const peak = slices.indexOf(Math.max(...slices));
    assert.ok(peak >= 2 && peak <= 4,
        `expected the density peak near the inner third, slices ${slices}`);
    assert.ok(slices[9] < slices[peak] * 0.25,
        `expected density faded at the outer edge, slices ${slices}`);
    const meanRadius = radiusTotal / 65000;
    assert.ok(meanRadius > 21 && meanRadius < 24,
        `expected the mean ring radius in the inner half, got ${meanRadius}`);
});

test('particles start assembled near their targets, not scattered', () => {
    const page = loadPage(1);
    const pos = page.positions;
    const targets = page.targets;
    for (let i = 0; i < pos.length; i += 3) {
        const posR = Math.hypot(pos[i], pos[i + 1], pos[i + 2]);
        const targetR = Math.hypot(targets[i], targets[i + 1], targets[i + 2]);
        const ratio = posR / targetR;
        assert.ok(ratio > 1.30 && ratio < 1.37,
            `particle ${i / 3} starts at ${ratio} of its target radius`);
    }
});

function labeled(results, label) {
    results.multiHandedness = [{ label }];
    return results;
}

function combined(...parts) {
    return {
        multiHandLandmarks: parts.map((part) => part.multiHandLandmarks[0]),
        multiHandedness: parts.map((part) => part.multiHandedness[0]),
    };
}

test('left gun hand owns depth while the right open hand rotates', () => {
    const page = loadPage(1);
    page.onResults(combined(
        labeled(gunResults(0.3), 'Left'),
        labeled(handResults(0.6), 'Right')));
    assert.equal(page.gesture, 'GUN');
    assert.equal(page.gestureText, 'GUN + ROTATE');
    page.velocity = 0;
    page.onResults(combined(
        labeled(gunResults(0.3), 'Left'),
        labeled(handResults(0.8), 'Right'))); // right hand swipes, still open
    assert.equal(page.gesture, 'GUN', 'the rotating open hand must not shatter');
    assert.ok(Math.abs(page.velocity - (-0.2 * 0.05)) < 1e-9,
        `expected rotation from the right hand, got velocity ${page.velocity}`);
    assert.equal(page.targetZ, 20, 'depth still comes from the gun hand');
});

test('gun plus rotate works whichever order the tracker lists the hands', () => {
    const page = loadPage(1);
    page.onResults(combined(
        labeled(handResults(0.8), 'Right'),
        labeled(gunResults(0.3), 'Left')));
    page.velocity = 0;
    page.onResults(combined(
        labeled(handResults(0.6), 'Right'),
        labeled(gunResults(0.3), 'Left')));
    assert.equal(page.gesture, 'GUN');
    assert.ok(Math.abs(page.velocity - (0.2 * 0.05)) < 1e-9,
        `expected rotation from the right hand, got velocity ${page.velocity}`);
});

test('the rotating hand re-entering beside a gun hand does not jump', () => {
    const page = loadPage(1);
    page.onResults(combined(
        labeled(gunResults(0.3), 'Left'),
        labeled(handResults(0.6), 'Right')));
    page.onResults(labeled(gunResults(0.3), 'Left')); // right hand leaves
    page.velocity = 0;
    page.onResults(combined(
        labeled(gunResults(0.3), 'Left'),
        labeled(handResults(0.9), 'Right'))); // right hand returns elsewhere
    assert.equal(page.gesture, 'GUN');
    assert.ok(Math.abs(page.velocity) < 1e-9,
        `expected no rotation jump on re-entry, got velocity ${page.velocity}`);
});

test('two open hands still shatter', () => {
    const page = loadPage(1);
    page.onResults(combined(
        labeled(handResults(0.2), 'Left'),
        labeled(handResults(0.7), 'Right')));
    assert.equal(page.gesture, 'OPEN');
});

test('a fist hand sets the state while the other hand swipes', () => {
    const page = loadPage(1);
    page.onResults(combined(
        labeled(fistResults(0.3), 'Left'),
        labeled(swipeResults(0.6), 'Right')));
    assert.equal(page.gesture, 'FIST');
    page.velocity = 0;
    page.onResults(combined(
        labeled(fistResults(0.3), 'Left'),
        labeled(swipeResults(0.8), 'Right')));
    assert.equal(page.gesture, 'FIST');
    assert.ok(Math.abs(page.velocity - (-0.2 * 0.05)) < 1e-9,
        `expected rotation from the swipe hand, got velocity ${page.velocity}`);
});

test('a fist beside a gun hand does not assemble', () => {
    const page = loadPage(1);
    page.onResults(combined(
        labeled(gunResults(0.3), 'Left'),
        labeled(fistResults(0.7), 'Right')));
    assert.equal(page.gesture, 'GUN');
});

test('ring particles are finer nano dust than the core grains', () => {
    const page = loadPage(1);
    const sizes = page.sizes;
    assert.equal(sizes.length, 107000, 'expected 107,000 particles in total');
    let coreTotal = 0, ringTotal = 0, ringMax = 0;
    for (let i = 0; i < sizes.length; i++) {
        if (i < 42000) {
            coreTotal += sizes[i];
        } else {
            ringTotal += sizes[i];
            if (sizes[i] > ringMax) ringMax = sizes[i];
        }
    }
    const coreMean = coreTotal / 42000;
    const ringMean = ringTotal / 65000;
    assert.ok(ringMax <= 0.29, `ring grain too coarse for nano dust: ${ringMax}`);
    assert.ok(ringMean < coreMean * 0.75,
        `expected the ring finer than the core, ring mean ${ringMean} core mean ${coreMean}`);
});

test('the accretion stream spans spawn shell to core surface', () => {
    const page = loadPage(1);
    assert.equal(page.streamCount, 3500, 'expected about 3,500 stream grains');
    const pos = page.streamPositions;
    assert.equal(pos.length, 3500 * 3);
    let far = 0, near = 0, outerX = 0, outerY = 0, outer = 0;
    for (let i = 0; i < page.streamCount; i++) {
        const x = pos[i*3], y = pos[i*3+1], z = pos[i*3+2];
        const r = Math.hypot(x, y, z);
        assert.ok(Number.isFinite(r), `stream grain ${i} has no finite radius`);
        assert.ok(r >= 14.5 && r <= 75.5,
            `stream grain ${i} radius ${r} outside the spawn shell to surface band`);
        if (r > 45) { far++; outerX += x; outerY += y; outer++; }
        if (r < 20) near++;
    }
    // Phases start spread over the whole journey: grains far out on
    // the spawn shell and grains already merging into the core.
    assert.ok(far > 300, `expected many grains still far out, got ${far}`);
    assert.ok(near > 100, `expected grains already near the core, got ${near}`);
    // The inflow is biased toward the upper right, like the hero.
    assert.ok(outerX / outer > 3, `expected outer stream biased right, mean x ${outerX / outer}`);
    assert.ok(outerY / outer > 3, `expected outer stream biased up, mean y ${outerY / outer}`);
});

test('stream grains brighten as they near the core', () => {
    const page = loadPage(1);
    const pos = page.streamPositions;
    const glow = page.streamGlow;
    let nearGlow = 0, nearCount = 0, farGlow = 0, farCount = 0;
    for (let i = 0; i < page.streamCount; i++) {
        const r = Math.hypot(pos[i*3], pos[i*3+1], pos[i*3+2]);
        assert.ok(glow[i] >= 0 && glow[i] <= 1.6, `glow ${glow[i]} out of range`);
        if (r < 18) { nearGlow += glow[i]; nearCount++; }
        if (r > 50) { farGlow += glow[i]; farCount++; }
    }
    assert.ok(nearCount > 50 && farCount > 50, 'need grains at both ends to compare');
    assert.ok(nearGlow / nearCount > farGlow / farCount + 0.3,
        `expected near-core glow ${nearGlow / nearCount} well above far glow ${farGlow / farCount}`);
});

test('the stream cycles for a simulated minute without breaking', () => {
    const page = loadPage(1);
    page.gesture = 'NONE';
    StubClock.delta = 0.05; // Longest frame the page accepts
    const before = Float32Array.from(page.streamProgress);
    let respawns = 0;
    let prev = Float32Array.from(page.streamProgress);
    for (let frame = 0; frame < 1200; frame++) { // 60 simulated seconds
        page.animate();
        const progress = page.streamProgress;
        for (let i = 0; i < page.streamCount; i++) {
            if (progress[i] < prev[i]) respawns++;
        }
        prev = Float32Array.from(progress);
    }
    StubClock.delta = 1 / 60;
    assert.ok(respawns > page.streamCount,
        `expected every grain to respawn within a minute, saw ${respawns} respawns`);
    const pos = page.streamPositions;
    for (let i = 0; i < page.streamCount; i++) {
        const r = Math.hypot(pos[i*3], pos[i*3+1], pos[i*3+2]);
        assert.ok(Number.isFinite(r) && r >= 14.5 && r <= 75.5,
            `stream grain ${i} radius ${r} escaped its band after a minute`);
        assert.ok(page.streamProgress[i] >= 0 && page.streamProgress[i] < 1,
            `stream grain ${i} progress ${page.streamProgress[i]} out of range`);
    }
    assert.ok(before.some((p, i) => p !== page.streamProgress[i]),
        'expected stream phases to advance');
});

test('a fist pulls the stream in faster and the shatter fades it out', () => {
    const page = loadPage(1);
    StubClock.delta = 1 / 60;
    page.gesture = 'FIST';
    for (let frame = 0; frame < 120; frame++) page.animate();
    assert.ok(page.streamSpeed > 2.2,
        `expected fist to speed the inflow, got ${page.streamSpeed}`);
    assert.ok(page.streamFade > 0.95, 'stream should stay visible while assembling');

    page.gesture = 'OPEN';
    for (let frame = 0; frame < 120; frame++) page.animate();
    assert.ok(page.streamFade < 0.05,
        `expected the shatter to fade the stream out, got ${page.streamFade}`);
    assert.ok(page.streamSpeed < 1.2, 'inflow speed should settle back after the fist');

    page.gesture = 'NONE';
    for (let frame = 0; frame < 240; frame++) page.animate();
    assert.ok(page.streamFade > 0.95,
        `expected the stream to fade back in, got ${page.streamFade}`);

    page.gesture = 'HEART';
    for (let frame = 0; frame < 120; frame++) page.animate();
    assert.ok(page.streamFade < 0.05,
        `expected the heart to fade the stream away, got ${page.streamFade}`);
});

test('the core glow halo sits behind the globe and breathes', () => {
    const page = loadPage(1);
    StubClock.delta = 1 / 60;
    page.gesture = 'NONE';
    StubClock.elapsed = 0;
    page.animate();
    const scaleAtZero = page.haloScale;
    const opacityAtZero = page.haloOpacity;
    assert.ok(scaleAtZero > 60 && scaleAtZero < 70,
        `expected halo width about 64 world units, got ${scaleAtZero}`);
    assert.ok(opacityAtZero > 0.4 && opacityAtZero < 0.65,
        `expected a soft halo opacity, got ${opacityAtZero}`);
    // Half a breathing cycle later the halo swells and brightens.
    StubClock.elapsed = Math.PI / 0.8 / 2;
    page.animate();
    assert.ok(page.haloScale > scaleAtZero,
        `expected the halo to swell, ${scaleAtZero} to ${page.haloScale}`);
    assert.ok(page.haloOpacity > opacityAtZero,
        `expected the halo to brighten, ${opacityAtZero} to ${page.haloOpacity}`);
    StubClock.elapsed = 0;
});

test('the heart fades the halo away and the shatter dims it', () => {
    const page = loadPage(1);
    StubClock.delta = 0.05;
    StubClock.elapsed = 0;
    page.gesture = 'HEART';
    for (let frame = 0; frame < 80; frame++) page.animate();
    assert.ok(page.haloFade < 0.05,
        `expected the heart to fade the halo away, got ${page.haloFade}`);
    assert.ok(page.haloOpacity < 0.03,
        `expected near invisible halo in the heart, got ${page.haloOpacity}`);

    page.gesture = 'NONE';
    for (let frame = 0; frame < 80; frame++) page.animate();
    assert.ok(page.haloFade > 0.95,
        `expected the halo to fade back, got ${page.haloFade}`);

    page.gesture = 'OPEN';
    for (let frame = 0; frame < 80; frame++) page.animate();
    assert.ok(page.haloFade > 0.1 && page.haloFade < 0.3,
        `expected the shatter to dim the halo to an ember, got ${page.haloFade}`);
});
