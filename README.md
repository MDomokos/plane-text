<p align="center"><img src="app/icon-192.png" width="96" alt="Plane Text logo: a square grid of pixels in the shape of a camera" title="Plane Text Logo"></p>

<h1 align="center">Plane Text</h1>

<p align="center">Turns a photo into plain text so you can send it over networks that carry messages but block images. Mostly this means in-flight wifi.</p>

<p align="center"><img src="screenshots/main.png" width="300" alt="Plane Text main screen on a phone: the front of a 1970s Dodge pickup parked in front of a brick building, shown in the live viewfinder as a grid of characters in the Conventional style, 8,650 characters at 75 columns, with the style tabs above, the size slider below and a Clack button to capture"></p>

## The Idea

The photo becomes a grid of characters, either a calibrated ASCII ramp or braille dots, that fits in a single message and stays readable on a phone without zooming.
Point, shoot, paste into the chat. The person on the other end needs nothing but a phone that shows text.

## Principles

1. One message. The whole picture fits in a single text message.
2. Readable without zooming. The slider runs from 65 columns and about 5,700 characters up to 130 columns and about 22,700, and opens in the middle at 98 columns. The bottom of the range is too coarse to judge a picture at, which is why it is not the default.
3. Works on the plane. It installs as a web app and runs offline, so it still works once you are in the air.
4. Honest status. Settings reports whether the app is cached and whether it is current, as a build version, because those are different states and a tick cannot tell them apart.
5. Simple tech. No framework, no runtime dependencies.

## Running It

Install the PWA from the github pages site:
[mdomokos.github.io/plane-text/](https://mdomokos.github.io/plane-text/)

<details>
<summary><b>Running it yourself</b></summary>


```
npm run serve
```

Then open http://localhost:8080/plane-text/ (the script serves the parent directory, so the app sits at that sub-path, same as on GitHub Pages).

The service worker needs a real origin. Opening `index.html` over `file://` runs the app but not the offline shell, and settings says so rather than pretending.

To encode a photo from the command line:

```
node tools/encode-cli.js photo.jpg -o out/msg.txt
```

BMP and PPM are read directly. Other formats need python3 and Pillow.

An Android build wraps the same app with Tauri; see [docs/android.md](docs/android.md).

<details>
<summary>tests</summary>


```
npm test
```

Adding or removing a file under `app/` or `src/` means running `npm run precache` and committing the regenerated manifest. A test fails if you forget.
That matters more than it looks: a hand-maintained list fails *open* on a new file, so everything verifies, the readout goes green, and the app dies behind a captive portal at 30,000 feet while telling you it is ready.

There is one optional check with a dependency, deliberately kept out of `npm test` so the shipping code stays dependency-free. It mounts every screen in a headless DOM and asserts each one builds what it claims to:

```
npm install --no-save jsdom && npm run smoke
```

</details>
</details>



## license

AGPL-3.0. See [LICENSE](LICENSE).
