// Plane Text: the screens, mounted for real.
//
//   npm run smoke
//
// NOT part of `npm test`, and deliberately so. This is the only thing in the
// project with a dependency, jsdom, and README.md's "no dependencies, no build
// step, no framework" is worth keeping true for the shipping code. So it is
// opt-in, absent from package.json's dependency list, and `npm test` stays a
// bare `node --test`.
//
// WHY IT EXISTS. Everything in test/planetext.test.js runs in Node because
// nothing in src/ touches the DOM, and the app/ tests there assert contracts by
// reading source text. Neither can answer the question this file answers: does
// the screen actually mount, and is the thing it builds the thing it claims to
// build. Written 2026-08-09 alongside the UX review fixes, where the risk was
// exactly that: three screens rebuilt around a shared layout, with no way to
// see any of them.
//
// It earned its place immediately. It caught openStill() depending on the
// ImageData constructor, which is the newer API and the one an environment is
// likeliest to lack; that is now createImageData, which is portable.
//
// WHAT IT CANNOT TELL YOU. It is jsdom, so there is no layout: every box
// measures 390 x 538 because the stub says so. It proves structure, wiring and
// control flow. It cannot prove the picture holds still; that is what the
// reserved-band assertions in planetext.test.js are for, and ultimately what a
// real device is for.
//
// To run it:  npm install --no-save jsdom && npm run smoke

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch {
  // Fail loudly rather than skipping. A check that quietly does not run is one
  // nobody knows they have lost, the same failure mode as the PNG row that was
  // a console.warn.
  console.error('smoke: jsdom is not installed.\n  npm install --no-save jsdom && npm run smoke');
  process.exit(1);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'https://example.com/plane-text/', pretendToBeVisual: true });
const { window } = dom;

// --- stubs for what jsdom does not implement -------------------------------
window.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} };
window.matchMedia = () => ({ matches: false, addEventListener(){}, removeEventListener(){} });
const nodePerf = performance;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(nodePerf.now()), 0);
window.cancelAnimationFrame = (id) => clearTimeout(id);
const noop = () => {};
window.HTMLCanvasElement.prototype.getContext = function (kind) {
  if (kind !== '2d') return null;   // no WebGL: exercises the canvas2d fallback
  return new Proxy({
    canvas: this,
    measureText: (t) => ({ width: [...String(t)].length * 60, actualBoundingBoxAscent: 70, actualBoundingBoxDescent: 20 }),
    getImageData: (x,y,w,h) => ({ data: new Uint8ClampedArray(Math.max(1,w*h*4)), width:w, height:h }),
    createImageData: (w,h) => ({ data: new Uint8ClampedArray(Math.max(1,w*h*4)), width:w, height:h }),
  }, {
    get: (t, k) => (k in t ? t[k] : noop),
    set: () => true,
  });
};
window.HTMLCanvasElement.prototype.toBlob = function (cb) { cb(new window.Blob(['x'])); };
Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', {
  value() { return { width: 390, height: 538, top: 0, left: 0, right: 390, bottom: 538 }; },
});
Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { get(){ return 390; } });
Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { get(){ return 538; } });
window.navigator.mediaDevices = undefined;   // no camera: exercises the notice path

// AbortController and AbortSignal are in this list as of 2026-08-09 and they
// are not decoration. Node has its own, and jsdom's addEventListener does a
// brand check on the `signal` option, so a component that creates a controller
// of its own -- thumbstrip.js does, one per render, to drop the previous
// render's listeners -- hands jsdom a foreign signal and every listener throws.
// Nothing was wrong with the component; the harness was running two
// implementations of one global.
for (const k of ['window','document','navigator','location','history','localStorage','HTMLElement','Element','Node','CustomEvent','Event','MessageChannel','ImageData','Blob','URL','AbortController','AbortSignal','requestAnimationFrame','cancelAnimationFrame','ResizeObserver','matchMedia','getComputedStyle','devicePixelRatio','queueMicrotask']) {
  if (!(k in window)) continue;
  try { globalThis[k] = window[k]; }
  catch { Object.defineProperty(globalThis, k, { value: window[k], configurable: true }); }
}
globalThis.self = window;

// A granted clipboard holding one of our messages, so the capture screen's dot
// has something to find. jsdom implements neither Permissions nor Clipboard, so
// this is the whole API surface pipeline.js touches. Defined once, here, because
// it has to be in place before any screen module is imported.
{
  const { encode } = await import(`${ROOT}/src/encode.js`);
  const msg = encode(new Uint8ClampedArray(60 * 80 * 4).fill(200), 60, 80, { cols: 40, title: 'clip' }).message;
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      ...window.navigator,
      permissions: { query: async () => ({ state: 'granted' }) },
      clipboard: { readText: async () => msg },
      mediaDevices: window.navigator.mediaDevices,
    },
    configurable: true,
  });
}

const fail = [];
const ok = (cond, msg) => { if (!cond) fail.push(msg); };

// The size slider is one component mounted by two screens (app/sizeslider.js),
// so "the same control" is checkable here in a way the source-text tests
// cannot: build it on both, describe what each screen actually rendered, and
// compare. Filled by the capture block and read by the compose one.
const sliderShape = {};
const describeSlider = (root) => {
  const wrap = root.querySelector('.pt-slider');
  const input = root.querySelector('.pt-slider-input');
  if (!wrap || !input) return null;
  return {
    min: input.min,
    max: input.max,
    step: input.step,
    aria: input.getAttribute('aria-label'),
    ticks: root.querySelectorAll('.pt-tick').length,
    device: root.querySelectorAll('.pt-tick.is-device').length,
    labels: [...root.querySelectorAll('.pt-tick-label')].map((e) => e.textContent).join(','),
  };
};

const { store } = await import(`${ROOT}/app/state.js`);
const router = await import(`${ROOT}/app/router.js`);
await import(`${ROOT}/app/screens/index.js`);

const container = document.getElementById('app-screen');
const bottomBar = document.getElementById('app-bottom');

async function mount(id, params = {}) {
  container.replaceChildren();
  bottomBar.replaceChildren();
  document.body.dataset.route = id;
  const screen = router.resolve(id);
  const ctrl = new window.AbortController();
  const ctx = {
    state: store, route: { path: id, params }, navigate: (p) => { ctx.navigated = p; },
    signal: ctrl.signal, bottomBar, setTitle(){},
  };
  await screen.mount(container, ctx);
  await new Promise((r) => setTimeout(r, 30));
  return { ctx, ctrl, screen };
}

// --- capture ---------------------------------------------------------------
{
  const { screen } = await mount('capture');
  const root = container.querySelector('.sc-capture');
  ok(root, 'capture: root exists');
  ok(root && root.classList.contains('app-frame'), 'capture: builds the shell frame');
  ok(container.classList.contains('app-screen'), 'capture: does NOT wipe .app-screen');
  ok(container.querySelector('.app-chrome-top'), 'capture: top band');
  ok(container.querySelector('.app-stage'), 'capture: stage');
  ok(container.querySelector('.app-chrome-bot'), 'capture: bottom band');
  ok(container.querySelector('.app-gear'), 'capture: settings glyph exists');
  ok(container.querySelectorAll('.pt-style').length >= 2, 'capture: style row rendered');
  // Live is bracketed, four corners. The still on the next screen is framed
  // instead; see the compose block below and capture.js's `frame` note.
  ok(container.querySelectorAll('.sc-frame-mark').length === 4, 'capture: the viewfinder is bracketed');
  ok(container.querySelector('.app-status'), 'capture: status line');
  ok(bottomBar.querySelectorAll('.pt-slot').length === 2, 'capture: two action slots');

  // THE CLIPBOARD DOT, END TO END. Added 2026-08-09 with the implementation.
  //
  // planetext.test.js pins the policy -- never read on 'prompt', false forever
  // where the permission name is unknown, the header rather than the lenient
  // predicate. What it cannot reach is the wiring, and the wiring is where this
  // feature spent its life broken: the rule existed in actionbar.css, the option
  // existed in actionbar.js, and the only caller passed a hard-coded false.
  //
  // So this mounts the screen against a granted clipboard holding a real message
  // and asserts that four pixels of gold actually arrive in the DOM, along with
  // the accessible name that says what they mean -- an aria-hidden dot on its own
  // tells a screen-reader user nothing.
  //
  // Two awaits, because refreshDot() is two promises deep: the permission query
  // and the read. A single microtask flush lands between them.
  // No "not yet" assertion here. mount() is awaited and the screen's own awaits
  // flush the two promises on the way through, so the dot is usually already up
  // by the time this line runs. Asserting its absence first would be asserting
  // the scheduling of an implementation detail, which is a test that fails on a
  // day nothing broke.
  const openSlot = bottomBar.querySelector('.pt-slot');
  await new Promise((r) => setTimeout(r, 0));
  ok(openSlot.querySelector('.pt-dot'), 'capture: the dot lights when the clipboard holds one of ours');
  ok(/clipboard/.test(openSlot.getAttribute('aria-label') || ''),
     'capture: and the accessible name says so, since the dot is aria-hidden');
  ok(container.querySelector('.sc-notice') && !container.querySelector('.sc-notice').hidden, 'capture: no-camera notice shown');

  // THE WAY PAST A CAMERA YOU CANNOT HAVE. Added 2026-08-09, on the owner's
  // report: "if camera permission is denied, show the album image picker
  // button."
  //
  // Spec 8 has promised this escape hatch since before the gallery existed, and
  // what was on screen instead was a sentence -- "the button below on the left"
  // -- naming the OPEN slot, which goes to the gallery rather than to a picker.
  // The one instruction on the screen you reach by declining the camera
  // described a control that does something else.
  //
  // First, above ENABLE CAMERA, because it is the action that always works:
  // Chrome will not re-prompt after a denial until the user changes it in site
  // settings, so the retry is the button that may quietly do nothing.
  const noticeBtns = [...container.querySelectorAll('.sc-notice-retry')];
  ok(noticeBtns.length >= 1 && noticeBtns[0].classList.contains('is-primary'),
     'capture: the library button leads the notice');
  ok(noticeBtns[0] && noticeBtns[0].textContent === 'USE A PHOTO', 'capture: and it says what it does');
  ok(container.querySelector('input[type="file"]'), 'capture: with a real picker behind it');
  ok(!/button below on the left/.test(container.querySelector('.sc-notice-body').textContent),
     'capture: and the copy no longer points at a slot that does something else');

  // The warm-up placeholder. It is a <pre> SIBLING of the canvas, never the
  // canvas itself: startViewfinder() takes a WebGL context on that element, and
  // an element that has held a 2D context can never hold a WebGL one. Painting
  // a placeholder into it is the flip hang reintroduced on purpose.
  const warm = container.querySelector('.sc-warmup');
  ok(warm && warm.tagName === 'PRE', 'capture: the warm-up is a pre, not the canvas');
  ok(warm && warm.parentElement.classList.contains('app-stage'), 'capture: and a sibling of the canvas');
  ok(warm && warm.hidden, 'capture: down once the notice is up, since no camera is coming');
  // band order must be chrome / stage / chrome, or the grid rows do not line up
  const kids = [...root.children].map((e) => e.className.split(' ')[0]);
  ok(kids[0].startsWith('app-chrome-top') && kids[1] === 'app-stage' && kids[2].startsWith('app-chrome-bot'),
     `capture: band order is ${kids.join(' / ')}`);

  // --- the size slider, in the live viewfinder ----------------------------
  // The owner asked for the slider PLUS the readout, both in this band. It has
  // to be here, it has to be the shared component's markup, and it has to sit
  // between the readout and the status line: the readout describes the picture
  // and the control that changes it goes under it, not between them.
  sliderShape.capture = describeSlider(container);
  ok(sliderShape.capture, 'capture: the size slider is mounted');
  const capSlider = container.querySelector('.pt-slider-input');
  ok(capSlider && !capSlider.hidden, 'capture: the slider is live, not the hidden received-message state');
  ok(sliderShape.capture && sliderShape.capture.device === 1, 'capture: exactly one device marker in range');
  const capBand = [...container.querySelector('.app-chrome-bot').children].map((e) => e.className.split(' ')[0]);
  ok(capBand.join('/') === 'sc-readout/pt-slider/app-status', `capture: band rows are ${capBand.join(' / ')}`);

  // Dragging it writes the store, and the field is written by the component
  // rather than by this screen (state.js's owner table). Values are the range's
  // own endpoints, so this also proves min/max reached the element.
  const before = store.get().sizeChars;
  capSlider.value = capSlider.max;
  capSlider.dispatchEvent(new window.Event('input', { bubbles: true }));
  ok(store.get().sizeChars === Number(capSlider.max), 'capture: dragging the slider writes sizeChars');
  ok(store.get().sizeChars !== before, 'capture: the drag actually moved it');
  // The readout is the other half of what the owner asked for, and it must name
  // the grid the slider just chose rather than the one before it.
  const { currentCols } = await import(`${ROOT}/app/state.js`);
  const readout = container.querySelector('.sc-readout');
  ok(readout && readout.textContent.includes(`${currentCols(store.get())} cols`),
     `capture: the readout follows the slider, got "${readout && readout.textContent}"`);
  // Put it back, so the compose blocks below start where they used to.
  capSlider.value = String(before);
  capSlider.dispatchEvent(new window.Event('input', { bubbles: true }));

  if (screen.unmount) screen.unmount();
}

// --- paste, with nothing saved ---------------------------------------------
//
// The gallery's empty state. This is the only screen in the app whose layout
// changes on the contents of a cache, so both halves are mounted for real: the
// big paste target must be here with nothing saved, and gone with something
// saved.
const recents = await import(`${ROOT}/app/recents.js`);
{
  recents.clear();
  await mount('paste');
  const root = container.querySelector('.sc-open');
  ok(root, 'paste: root exists');
  ok(root && root.classList.contains('app-frame'), 'paste: builds the shell frame');
  const kids = [...root.children].map((e) => e.className.split(' ')[0]);
  ok(kids[0].startsWith('app-chrome-top') && kids[1] === 'app-stage' && kids[2].startsWith('app-chrome-bot'),
     `paste: band order is ${kids.join(' / ')}`);

  const empty = container.querySelector('.sc-open-empty');
  ok(empty && !empty.hidden, 'paste: the big paste target IS the empty state');
  ok(container.querySelector('.sc-target'), 'paste: the target is the one that already existed');
  ok(container.querySelector('.sc-target-note'), 'paste: with its explainer');
  ok(container.querySelector('.app-art').hidden, 'paste: no picture, because there is nothing to show');

  // The settings door is on every picture screen as of 2026-08-13, not just
  // capture. Reaching it used to mean navigating back to the viewfinder. See
  // app/gear.js.
  ok(container.querySelector('.app-gear'), 'paste: settings door present');
  ok(container.querySelector('.pt-strip'), 'paste: the shared strip always renders');
  ok(container.querySelector('.pt-strip-empty'), 'paste: empty state renders when there is nothing');
  // Not a tablist with nothing saved: nothing is the current entry, and a
  // tablist with no selected tab is a lie to a screen reader.
  ok(container.querySelector('.pt-strip').getAttribute('role') === 'group', 'paste: the strip is a group when nothing is current');
  const del = container.querySelector('.pt-del');
  ok(del && del.hidden, 'paste: nothing selected, so nothing to delete');

  const slots = [...bottomBar.querySelectorAll('.pt-slot')];
  ok(slots.length === 3, `paste: three action slots, got ${slots.length}`);
  ok(slots[0].textContent.trim() === 'CAMERA', `paste: leftmost leaves the screen, and names where it goes, got "${slots[0].textContent.trim()}"`);
  ok(slots[2].classList.contains('pt-slot-hero') && slots[2].textContent.includes('PASTE'),
     `paste: the hero is PASTE, got "${slots[2].textContent.trim()}"`);
}

// --- paste, as the gallery -------------------------------------------------
{
  const { encode } = await import(`${ROOT}/src/encode.js`);
  const message = (seed) => {
    const w = 60, h = 80;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const v = ((i * seed) % 97) * 2;
      rgba[i*4] = v; rgba[i*4+1] = v; rgba[i*4+2] = v; rgba[i*4+3] = 255;
    }
    return encode(rgba, w, h, { cols: 40 }).message;
  };
  recents.clear();
  recents.add({ name: 'older 20260809 1200', message: message(3), source: 'received' });
  recents.add({ name: 'newer 20260809 1300', message: message(7), source: 'received' });

  await mount('paste');
  // The owner's "by default always opening the latest image".
  ok(container.querySelector('.app-name').textContent.startsWith('GALLERY · newer'),
     `gallery: opens on the most recent entry, got "${container.querySelector('.app-name').textContent}"`);
  ok(container.querySelector('.app-art').textContent.length > 100, 'gallery: the latest entry is actually painted');
  ok(!container.querySelector('.app-art').hidden, 'gallery: the picture is on the stage');
  ok(container.querySelector('.sc-open-empty').hidden, 'gallery: the big paste target is gone once something is saved');
  ok(container.querySelector('.pt-strip').getAttribute('role') === 'tablist', 'gallery: the strip is a tablist, because one entry is current');
  ok(container.querySelectorAll('.pt-thumb').length === 2, 'gallery: both entries in the strip');
  ok(container.querySelector('.pt-thumb.is-on'), 'gallery: the shown entry is marked');
  // The strip sits where it sits on the viewer: second-to-last row of the band,
  // above the status line.
  const band = [...container.querySelector('.app-chrome-bot').children].map((e) => e.className.split(' ')[0]);
  ok(band[band.length - 2] === 'pt-strip' && band[band.length - 1] === 'app-status',
     `gallery: band tail is ${band.join(' / ')}`);

  // Picking a thumbnail swaps the stage rather than navigating.
  const thumbs = [...container.querySelectorAll('.pt-thumb')];
  thumbs[1].dispatchEvent(new window.Event('click', { bubbles: true }));
  ok(container.querySelector('.app-name').textContent.startsWith('GALLERY · older'), 'gallery: a tap shows that entry in the stage');
  thumbs[0].dispatchEvent(new window.Event('click', { bubbles: true }));

  // Delete: one labelled control acting on what is on screen. It arms first.
  // That is the whole reason a mis-tap is harmless and it is the contract the
  // old corner button paid for with a sub-44px target.
  //
  // IN THE ACTION ROW SINCE 2026-08-09, not in the top band. It moved because it
  // was the only thing this screen let you do to the picture you had just tapped
  // -- SHARE and SAVE were on the viewer, reachable only by pasting again -- so
  // the destructive action was the whole of the gallery's vocabulary. It is one
  // of three now, and the top band is the name alone.
  //
  // The viewer's is still in ITS top band, and the assertion below says so on
  // purpose: the two screens differ because their bands do. compose's bottom
  // band is 173 of 176 and cannot hold a --pt-tap row without shrinking every
  // picture in the app.
  const del = container.querySelector('.pt-del');
  ok(del && !del.hidden && del.textContent === 'DELETE', 'gallery: a labelled delete, not a corner glyph');
  ok(container.querySelector('.sc-actions').contains(del), 'gallery: delete is in the action row, beside SHARE and SAVE');
  ok(del.classList.contains('is-fill'), 'gallery: and it is one of three equal slots, not an 88px column');
  ok(!container.querySelector('.app-chrome-top').querySelector('.pt-del'), 'gallery: the top band is the name alone');
  ok([...container.querySelectorAll('.sc-act-btn')].map((b) => b.textContent).join(',') === 'SHARE,SAVE',
     'gallery: the picture has verbs of its own');
  del.dispatchEvent(new window.Event('click', { bubbles: true }));
  ok(del.dataset.armed === '1' && del.textContent === 'TAP AGAIN', 'gallery: the first tap arms rather than deletes');
  ok(container.querySelectorAll('.pt-thumb').length === 2, 'gallery: the first tap removes nothing');
  del.dispatchEvent(new window.Event('click', { bubbles: true }));
  ok(container.querySelectorAll('.pt-thumb').length === 1, 'gallery: the second tap deletes');
  ok(container.querySelector('.app-name').textContent.startsWith('GALLERY · older'), 'gallery: and lands on the neighbour');

  // Emptying the list bounces to the empty state rather than navigating: this
  // screen is where the viewer goes when ITS list empties, so there is nowhere
  // further to send anyone.
  del.dispatchEvent(new window.Event('click', { bubbles: true }));
  del.dispatchEvent(new window.Event('click', { bubbles: true }));
  ok(container.querySelector('.pt-strip-empty'), 'gallery: the strip returns to its empty state');
  ok(!container.querySelector('.sc-open-empty').hidden, 'gallery: and the big paste target comes back');
  ok(del.hidden, 'gallery: with nothing selected, the delete control goes');

  recents.clear();
}

// --- compose, with a real photo -------------------------------------------
{
  const { setSubject } = await import(`${ROOT}/app/pipeline.js`);
  const w = 120, h = 160;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = (i % w) * 2;
    rgba[i*4] = v; rgba[i*4+1] = v; rgba[i*4+2] = v; rgba[i*4+3] = 255;
  }
  setSubject({ kind: 'mine', photo: { rgba, width: w, height: h }, word: 'ZAP', takenAt: Date.now(), source: 'shot' });

  const { screen, ctx } = await mount('compose');
  const root = container.querySelector('.sc-view');
  ok(root && root.classList.contains('app-frame'), 'compose: builds the shell frame');
  const kids = [...root.children].map((e) => e.className.split(' ')[0]);
  ok(kids[0].startsWith('app-chrome-top') && kids[1] === 'app-stage' && kids[2].startsWith('app-chrome-bot'),
     `compose: band order is ${kids.join(' / ')}`);
  // .app-art, not .sc-view-art. The <pre> rule moved to shell.css on 2026-08-09
  // when the gallery started painting into one too.
  ok(container.querySelector('.app-art').textContent.length > 100, 'compose: art actually painted');
  ok(container.querySelector('.app-gear'), 'compose: settings door present');
  // A still is framed. The inset that makes room for the hairline is
  // STILL_INSET_PX in art.js, subtracted before the fit; the class draws the
  // box.
  ok(container.querySelector('.app-art').classList.contains('is-framed'), 'compose: a still is framed');
  const slider = container.querySelector('.pt-slider-input');
  ok(slider && !slider.hidden, 'compose: slider shown for one of yours');
  ok(container.querySelectorAll('.pt-tick').length >= 3, 'compose: slider ticks rendered');
  ok([...container.querySelectorAll('.pt-tick.is-device')].length === 1, 'compose: exactly one device marker in range');
  // ONE CONTROL, TWO SCREENS. Not "a slider on each": the same range, the same
  // step, the same accessible name, the same ticks with the same labels in the
  // same order. Two implementations were free to disagree about every one of
  // those, which is the report that produced app/thumbstrip.js.
  sliderShape.compose = describeSlider(container);
  ok(sliderShape.capture && sliderShape.compose
     && JSON.stringify(sliderShape.capture) === JSON.stringify(sliderShape.compose),
     `compose: the slider must be the same control capture mounts\n    capture ${JSON.stringify(sliderShape.capture)}\n    compose ${JSON.stringify(sliderShape.compose)}`);
  ok(container.querySelector('.pt-strip'), 'compose: carousel strip');
  ok(container.querySelector('.pt-thumb'), 'compose: at least one carousel entry (the live one)');
  ok(container.querySelector('.pt-thumb-name'), 'compose: the thumbnail carries its name here too');
  ok(container.querySelector('.pt-del'), 'compose: one labelled delete, from the same component');
  ok(!container.querySelector('.pt-thumb-del'), 'compose: and no corner dismiss on the thumbnails');
  ok(container.querySelector('.pt-strip').getAttribute('role') === 'tablist', 'compose: the strip is a tablist, because one entry is current');
  ok(container.querySelector('.pt-thumb.is-on'), 'compose: the live entry is marked');
  // The strip is the second-to-last row of the band, above the status line. If
  // it lands anywhere else it is not where paste puts it either.
  const band = [...container.querySelector('.app-chrome-bot').children].map((e) => e.className.split(' ')[0]);
  ok(band[band.length - 2] === 'sc-view-recents' && band[band.length - 1] === 'app-status',
     `compose: band tail is ${band.join(' / ')}`);
  // And the whole row order, not just the tail. This band is 172 of the 176px
  // in --pt-chrome-bot (thumbstrip.css counts it out), so its contents are the
  // reason the picture is the size it is on every screen in the app. The slider
  // became a component mount rather than an inline build on 2026-08-09, and the
  // one thing that had to survive that is which row it is.
  ok(band.join('/') === 'sc-view-fit/sc-view-chars/pt-slider/sc-view-recents/app-status',
     `compose: band rows are ${band.join(' / ')}`);
  ok(bottomBar.querySelectorAll('.pt-slot').length === 3, 'compose: three action slots');

  // the save sheet, including the row that used to be a console.warn
  const save = [...bottomBar.querySelectorAll('.pt-slot')][1];
  save.dispatchEvent(new window.Event('click', { bubbles: true }));
  const rows = [...container.querySelectorAll('.sc-sheet-row .sc-sheet-ext')].map((e) => e.textContent);
  ok(rows.join(',') === 'TXT,HTML,PNG', `compose: save sheet rows are ${rows.join(',')}`);
  container.querySelector('.sc-sheet-cancel').dispatchEvent(new window.Event('click', { bubbles: true }));
  ok(!container.querySelector('.sc-sheet'), 'compose: sheet closes');
  ok(bottomBar.style.pointerEvents === '', 'compose: action bar re-enabled after the sheet closes');

  // Arm then confirm. There is no undo, so the whole trade rests on the first
  // tap doing nothing. Last, because the second tap empties the strip and the
  // viewer leaves for `open`, which is the other behaviour worth pinning.
  //
  // It is in the TOP band here, as it is on the gallery, and the assertion is
  // written that way rather than as "somewhere on the screen": the constraint
  // that decided the position is that --pt-chrome-bot has four spare pixels of
  // 176 and cannot hold a --pt-tap row without shrinking every picture in the
  // app.
  const del = container.querySelector('.pt-del');
  ok(container.querySelector('.sc-view-recents').contains(del), 'compose: delete sits in the recents row, beside what it deletes');
  let wentBack = false;
  window.history.back = () => { wentBack = true; };
  const before = container.querySelectorAll('.pt-thumb').length;
  del.dispatchEvent(new window.Event('click', { bubbles: true }));
  ok(del.dataset.armed === '1' && del.textContent === 'TAP AGAIN', 'compose: the first tap arms rather than deletes');
  ok(container.querySelectorAll('.pt-thumb').length === before, 'compose: the first tap removes nothing');
  del.dispatchEvent(new window.Event('click', { bubbles: true }));
  ok(container.querySelector('.pt-strip-empty'), 'compose: the second tap deletes, and the strip shows its empty state');
  ok(wentBack, 'compose: emptying the strip goes back where you came from');
  if (screen.unmount) screen.unmount();
}

// --- compose, a received message ------------------------------------------
{
  const { setSubject, decodeMessage } = await import(`${ROOT}/app/pipeline.js`);
  const { encode } = await import(`${ROOT}/src/encode.js`);
  const w = 60, h = 80;
  const rgba = new Uint8ClampedArray(w*h*4).fill(200);
  const out = encode(rgba, w, h, { cols: 40, title: 'theirs' });
  const decoded = decodeMessage(out.message);
  setSubject({ kind: 'theirs', message: out.message, name: 'theirs 20260809 1200', decoded });
  await mount('compose');
  // VACANT, NOT ABSENT. Changed 2026-08-09 with the strip that fills the band.
  //
  // This used to assert `hidden` on the wrapper and the input, which is
  // `display: none`, which took the row out of the band. That was fine while the
  // strip was a fixed height pinned with `margin-top: auto`. The strip is
  // `flex: 1 1 auto` now, so a row that disappears is 48px handed to the
  // thumbnails, and every thumbnail would change size the moment you swiped from
  // your own photo onto a received one.
  //
  // So the row stays and its contents stop being there. `visibility: hidden`
  // also takes the input out of the tab order and the accessibility tree, which
  // is the half of `hidden` that was doing real work -- and it is one class on
  // the wrapper rather than two flags, because visibility inherits.
  const slider = container.querySelector('.pt-slider-input');
  ok(container.querySelector('.pt-slider').classList.contains('is-vacant'), 'compose: the slider is vacant for a received message');
  ok(!container.querySelector('.pt-slider').hidden && !slider.hidden, 'compose: but its row is still reserved, so the strip does not resize');
  ok(container.querySelector('.app-status'), 'compose: status line present for warnings');
}

// --- an imported photo lands on the viewer ---------------------------------
//
// REPLACES the capture import sub-mode, removed 2026-08-13. What used to be
// here mounted `capture?import=1` and asserted a frozen still with the shutter
// reading [ USE ] and the leftmost slot reading BACK. That whole mode existed so
// style could be chosen before the picture reached the viewer, and the viewer
// mounts app/stylerow.js now, so the detour has nothing left to do.
//
// The test that replaces it asserts the property the sub-mode was protecting --
// an imported photo gets a style row -- on the screen it now happens on. See
// capture.js's header for the reversal, and app/stylerow.js for the ownership
// change that permitted it.
{
  const { setSubject, getSubject } = await import(`${ROOT}/app/pipeline.js`);
  const w = 90, h = 120;
  const rgba = new Uint8ClampedArray(w*h*4);
  for (let i = 0; i < w*h; i++) { const v=(i%w)*3; rgba[i*4]=v; rgba[i*4+1]=v; rgba[i*4+2]=v; rgba[i*4+3]=255; }
  setSubject({ kind:'mine', photo:{rgba,width:w,height:h}, word:'SNAP', takenAt:Date.now(), source:'library' });

  const { screen } = await mount('compose');
  ok(container.querySelector('.sc-view'), 'import: lands on the viewer, not a capture sub-mode');
  ok(container.querySelectorAll('.pt-style').length >= 2, 'import: the viewer carries the style row');
  // Present and live. On a received message it is swapped out for the name
  // line, and an import is not one.
  ok(!container.querySelector('.pt-styles').hidden, 'import: the style row is live for a photo of your own');
  ok(container.querySelector('.app-name').hidden, 'import: and the name line yields the cell to it');
  ok(getSubject() && getSubject().source === 'library', 'import: the subject keeps its library provenance');
  const slots = [...bottomBar.querySelectorAll('.pt-slot')];
  ok(!slots.some((s) => s.textContent.includes('USE')), 'import: no [ USE ] hero survives anywhere');
  if (screen.unmount) screen.unmount();
}

// --- the style row is one component on both picture screens ----------------
{
  const { store } = await import(`${ROOT}/app/state.js`);
  const before = store.get().styleId;

  const { screen } = await mount('capture');
  const words = [...container.querySelectorAll('.pt-style')];
  ok(words.length >= 2, 'stylerow: capture mounts it');
  ok(container.querySelector('.pt-styles').getAttribute('role') === 'tablist', 'stylerow: it is a tablist');
  ok(words.every((b) => b.hasAttribute('aria-selected')), 'stylerow: every word reports its state');

  // A tap writes the field. This is the assertion that would have caught the
  // component being mounted but wired to nothing, which is the failure mode of
  // moving a control out of the screen that used to own it.
  const other = words.find((b) => !b.classList.contains('is-on'));
  other.dispatchEvent(new window.Event('click', { bubbles: true }));
  ok(store.get().styleId !== before, 'stylerow: a tap writes styleId');
  ok(other.classList.contains('is-on'), 'stylerow: and the row marks it');

  store.set({ styleId: before });
  if (screen.unmount) screen.unmount();
}

// --- settings --------------------------------------------------------------
{
  await mount('settings');
  ok(container.querySelector('.sc-set'), 'settings: root exists');
  ok([...container.querySelectorAll('.sc-set-head')].map(e=>e.textContent).includes('OFFLINE'), 'settings: offline section');
  ok(!container.querySelector('.sc-set-link'), 'settings: no links to the two screens that are still stubs');
  ok(bottomBar.children.length === 0, 'settings: no action bar, the header back is enough');
}

console.log(fail.length ? `smoke: ${fail.length} FAILED\n  ` + fail.join('\n  ') : 'smoke: every screen mounts and builds what it claims to');
process.exit(fail.length ? 1 : 0);
