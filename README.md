# Submission PDF Scanner

[![GitHub Pages](https://github.com/ttomohisa/htmlapps-document-scanner/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/ttomohisa/htmlapps-document-scanner/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Single HTML](https://img.shields.io/badge/distribution-single%20HTML-0ea5e9)](https://ttomohisa.github.io/htmlapps-document-scanner/)

[日本語版 README](README.ja.md)

Scan documents or choose photos to make a single PDF. Straighten skewed pages and choose the paper size, color and file size limit before saving.

## 🚀 Live demo

### [Open Submission PDF Scanner on GitHub Pages](https://ttomohisa.github.io/htmlapps-document-scanner/)

GitHub Pages delivers the initial HTML. After it loads, camera capture, image import, corner detection, perspective correction, filtering, page organization, PDF generation, and file-size adjustment are processed locally on your device.

The photos and documents you select are not uploaded by the app.

## Screenshots

![Submission PDF Scanner English UI](assets/screenshot-en.png)

Japanese UI: [screenshot.png](assets/screenshot.png)

## Features

- Camera-first document capture with a native-app-style UI on smartphones
- Explicit camera **ON / OFF** control that releases the active `MediaStream` when disabled
- Rear-camera preference, camera switching, and torch control when supported by the device
- Native camera zoom when available, with centered **digital zoom up to 4×** as a fallback
- Pinch / swipe / slider zoom controls on smartphones
- Optional automatic capture when the document becomes stable
- Local four-corner document detection using edge strength, paper/background contrast, robust line consistency, and quadrilateral geometry, with manual corner adjustment, 1–4× zoom, wheel/pinch zoom, and panning for precise placement
- Perspective correction for skewed photos
- Multi-page scanning workflow
- Drag-to-reorder with a visible insertion gap and a dedicated grip on touch screens
- Three-column page grid on smartphones
- Actual corrected-result preview with No enhancement / Auto / Color / Grayscale / B&W readability modes; Auto uses conservative, smoothly interpolated illumination correction to avoid tiled artifacts and excessive whitening
- Reopen any saved page from its Preview action to change readability or corners
- Smartphone Scan / Pages / PDF bottom navigation switches page-like views instead of scrolling between sections
- Editable output filename with automatic `.pdf` extension
- Optional bulk image import with a shared filter and a pause for uncertain corners
- Submission presets for **1 MiB**, **2 MiB**, **A4**, and **B&W**, plus custom size limits
- Adaptive JPEG quality and resolution reduction for file-size limits
- Portrait and landscape A4 output
- Pre-submit checks showing the final PDF size and selected conditions
- Download and Web Share API support
- Japanese and English UI in the same HTML
- Responsive desktop and smartphone layouts
- No runtime CDN, external font, analytics, telemetry, or server-side processing

## Quick start

### Use the web demo

Just [open the demo](https://ttomohisa.github.io/htmlapps-document-scanner/). No installation or account is required.

The camera starts off. Choose **Start camera** to take a photo and use the power button to stop it. **Add images** works without camera permission. On phones, if the photo picker does not show the image you need, use **Choose from files** with the camera off. On a desktop, you can also drop several images into the import area.

Open **? → About this app** to see the version, UTC build time and full MIT license, even when offline. The desktop footer links to this repository.

### Use the downloaded HTML directly

1. Download `dist/index.html` from this repository.
2. Open it in a current Chromium-based browser, Firefox, or Safari.
3. Choose **Start camera** and allow access when prompted, or use **Add images** without starting the camera.

Desktop Chrome is also an explicit `file://` target. The app does not block camera startup simply because the HTML was opened directly from disk.

Browser camera permission behavior can still vary by browser and operating system.

### Use it fully offline

1. Download or clone this repository.
2. Double-click `build-standalone.bat` on Windows, or run the PowerShell builder.
3. Copy the generated `dist/index.html` wherever you need it.
4. Open that single file later without an internet connection.

No Python, Node.js, or local web server is required for normal use of the generated HTML.

## Usage

1. Open the app and turn the camera on when needed, or import one or more existing images.
2. Adjust zoom so the whole document is visible.
3. Capture the page.
4. Check **Result**. In **Adjust corners**, zoom with the controls above the image and drag the handles to the edges. A magnifier follows each adjustment. On desktop, focus a handle and use the arrow keys for one-pixel steps or Shift+arrow for ten.
5. Choose No enhancement, Auto, Color, Grayscale, or B&W and add the page.
6. Repeat for additional pages.
7. Drag page cards to reorder them. Use the grip at the top right on touch screens, or focus a card and press Alt+arrow on the keyboard.
8. Enter the output filename.
9. Choose paper, color and a size limit. For something like 500 KB, choose **Custom** and enter it directly.
10. Choose **Create PDF**, check the measured size, then use **Open PDF to review** before saving or sharing.

### Camera controls

- **Power** — starts or completely stops the camera stream.
- **Torch** — available only when the active camera and browser expose torch control.
- **Camera switch** — switches between available video-input devices.
- **Zoom** — uses native camera zoom when available and centered digital cropping otherwise. The guide and captured image follow the visible preview, even when the camera and screen have different aspect ratios.
- **Auto capture** — optionally captures when the document remains stable.
- **Add images** — imports photos or scans already stored on the device.

Turning off the camera, hiding this tab or leaving the page stops the active video tracks. When you return, choose **Start camera** to resume. Switching tabs keeps your working pages. Reloading or closing this tab clears them.

## Submission presets

| Preset | Behavior |
| --- | --- |
| Reset | Restores A4, per-page color, and no size limit |
| 1 MiB | Targets 1,048,576 bytes or less |
| 2 MiB | Targets 2,097,152 bytes or less |
| A4 | Places pages on portrait or landscape A4 sheets |
| B&W | Generates monochrome document pages |

On desktop, PDF settings sit beside the pages at 960 px and above. On phones, open the **PDF** tab to choose paper, color and size. You can combine these settings in any order.

The displayed file size and **Custom** limits use decimal units. For a submission portal that requires 1,000,000 bytes, enter 1 MB in **Custom**. The 1 MiB, 2 MiB and 5 MiB presets retain their original limits of 1,048,576 B, 2,097,152 B and 5,242,880 B respectively. The app compares exact byte counts and flags oversized files. Choose **Open PDF to review** to inspect fine print and margins before submitting.

## Publish with GitHub Pages

The repository includes a workflow that builds the standalone HTML and deploys it to GitHub Pages.

1. Push the repository to GitHub as `htmlapps-document-scanner`.
2. Open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Merge a PR with a higher stable version into `main`. The workflow named **Deploy and release standalone app** publishes it.
4. After a successful deployment, the demo is available at `https://ttomohisa.github.io/htmlapps-document-scanner/`.

A versioned release builds and verifies both standalone variants, publishes the same artifacts to Pages and GitHub Releases, and checks the live Pages bytes before completing release. A manual workflow dispatch validates a build without publishing. Documentation/test-only changes need not ship a new version. Re-run the original main publication workflow to recover a partial publication while its verified artifact is retained (14 days); it reuses the recorded bytes.

### GitHub Releases

A version bump on main publishes a GitHub Release after rebuilding and testing that exact commit and checking its release notes. The release includes readable HTML, self-extracting HTML, ZIP and SHA-256 checksums. The job will not move tags or replace existing published files. Changes to application code or build inputs require a version bump. Pages and Release assets are published from the same verified package. Include matching notes in `docs/releases/vX.Y.Z.md` for a new release.

## Development and build layout

```text
.
├─ src/index.template.html       # Application source
├─ app.config.json               # Product metadata
├─ dependencies.json             # Embedded dependency definitions
├─ build-standalone.bat          # Windows build entry point
├─ build-standalone.ps1          # Standalone HTML builder
├─ scripts/
│  └─ check-repository.ps1       # Repository / standalone verification
├─ dist/
│  ├─ index.html                 # Readable standalone release
│  └─ index.self-extract.html    # Gzip self-extracting standalone release
└─ .github/workflows/
   ├─ build-standalone.yml       # Pull request build validation
   └─ deploy-pages.yml           # Automatic GitHub Pages deployment
```

Edit `src/index.template.html`, not the generated files under `dist/`.

### Build and verify

```powershell
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File .\build-standalone.ps1
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File .\scripts\check-repository.ps1
```

The build produces:

- `dist/index.html`
- `dist/index.self-extract.html`
- build and dependency manifests
- `dist/.nojekyll`

The verifier checks the generated standalone files for unresolved placeholders and unintended external runtime dependencies.

## Privacy and runtime network protection

The application is intentionally local-first.

- Camera frames and imported images stay in browser memory.
- Perspective correction and image filtering run locally.
- PDF generation runs locally.
- The generated PDF is exported only after a user action.
- The runtime Content Security Policy includes `connect-src 'none'`.
- The app has no analytics, telemetry, account system, cloud storage, or document upload API.

The GitHub Pages version naturally requires an initial request to load the HTML. After that, the document-processing workflow does not upload the scanned content to the app's server.

For a completely disconnected workflow, open the generated `dist/index.html` directly from disk.

## Browser notes

- Camera access depends on browser and OS permission settings.
- Desktop Chrome can attempt camera access when the generated HTML is opened directly with `file://`.
- Other browsers may apply different local-file camera policies.
- Torch, native zoom, and camera switching are capability-detected and may not be available on every device.
- Digital zoom remains available when native camera zoom is not exposed.
- Web Share is available only when supported by the browser and operating system.

If camera access is unavailable, the app can still create PDFs from imported images.

## Limitations

- Automatic corner detection can be inaccurate on low-contrast surfaces, white desks, reflections, deep shadows, or documents whose edges are outside the frame.
- Manual four-corner adjustment is provided for recovery.
- OCR and searchable-text PDF generation are not included.
- File-size targets are best-effort rather than byte-perfect guarantees.
- The app keeps a limited number of pixels in page canvases and stores additional corrected pages as lossless PNGs in memory. Large documents can still strain a phone. Save long scans in parts if needed.
- Reloading or closing the tab clears the current scan session because page images are intentionally not persisted.
- Camera capability varies significantly between browsers, webcams, and smartphone camera implementations.

## Dependencies

The app uses built-in browser APIs for scanning and generating PDFs. It bundles no third-party runtime libraries.

Perspective correction, image processing, page management, camera handling, and PDF creation are implemented with browser APIs and application code. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the current dependency record.

## Security

See [SECURITY.md](SECURITY.md) for the trust boundary and file-handling model.

## License

Copyright © 2026 ttomohisa

Licensed under the [MIT License](LICENSE).

## Import and export workflow

In **Result**, **Add all with this filter** saves the current page and applies only its filter to the remaining images. Corners are detected separately; uncertain pages pause for review. Adjust the page and continue one at a time or opt into bulk adding again. **Stop import** keeps the pages already added.

When importing multiple images (up to 30 per selection), the editor shows the current filename and position. **Skip image** moves to the next image; **Stop import**, Close, or Escape stops the remaining queue and keeps pages already added. **Full image** includes the complete image boundary, within the existing resolution cap.

If a file cannot be read or a selection exceeds the 30-image limit, the import results show how many files were added, failed, skipped or remain unprocessed. Failed filenames remain available under **Last import results** in Pages until the next import finishes. Choose only the missing files again; the pages already added stay in place.

A completed PDF remains ready when its filename changes. Save and Share use the normalized current filename without rebuilding its contents. Changing pages or PDF settings still requires generating the PDF again. After deleting a page or confirming **Delete all**, you have five seconds to undo the most recent deletion. Undo restores the original editable pages before any newly added pages.

Open a saved page with **Preview**, adjust its crop or readability, then choose **Save as new page** to keep the original and insert a separate editable version immediately after it. **Save changes** still updates that page. Close or Escape discards the draft. The original and copy can be edited, rotated, deleted and restored independently. Canceling a drag or returning it to its starting position keeps the finished PDF ready; a real reorder requires regenerating it.

Development checks require PowerShell and Node.js (no npm dependencies): run `./scripts/check-repository.ps1`. Workflow tests run against the source, readable release, decoded self-extract release and root `document-scanner.html`. The default builder refreshes that root catalog release. `./build-standalone.ps1 -OutputDirectory <path>` generates an isolated copy without changing the root/default output; `./scripts/verify-standalone.ps1 -OutputDirectory <path>` checks it. Verification checks decoded payload parity and manifest hashes, and an isolated regression detects root-release drift and custom-output mutation.

Optional browser checks require Playwright and Chromium: run `node scripts/header-ui.browser.cjs` and `node --test scripts/desktop-workflow.browser.cjs scripts/mobile-workflow.browser.cjs scripts/features.browser.cjs`. Set `SCANNER_TEST_URL` to test the self-extracting file URL instead of the default readable file.

## Version and licensing

In Help, open **About this app** for the version, UTC build time, full app license and source address. This works even in a saved HTML file with no connection. **Copy version info** copies only public build details. Input and filenames stay out of the clipboard.

## v1.1.1

Increase mobile navigation contrast and expose the active correction view on toggle buttons.

## v1.1.2

Capture and export settings now have distinct names for assistive technology. Heading levels now follow the structure of the workspace for easier navigation.

## v1.1.3

Transparent areas of imported images are rendered on white paper, including when reopening an editable page. Four corners must define a valid, non-overlapping area before previewing or saving; use **Full image** to reset them. Small valid selections are still supported.

When no size limit is set, the PDF is encoded once per page at the same quality and pixel limit as before. Binary size presets are named MiB and exact custom limits remain decimal KB or MB.
