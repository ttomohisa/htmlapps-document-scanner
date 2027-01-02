# APP_SPEC.md

## 1. Product identity
- **Name:** Submission PDF Scanner / 提出PDFスキャナー
- **Purpose:** Turn paper documents into submission-ready PDFs from a phone browser without uploading source images.
- **Primary users:** People submitting forms to government, school, insurance, workplaces, and other web portals.
- **Release:** `dist/index.html` and `dist/index.self-extract.html`
- **Version:** `1.1.3`

## 2. Core outcome
A user can photograph or import several paper pages, automatically detect the document, fine-tune four corners, correct perspective, enhance readability, reorder pages, and generate/share one PDF that satisfies common submission constraints.

## 3. Core flow
1. Open the app with the camera off. Choose Start camera or a camera power control before granting camera permission, or import existing images without camera access.
2. Capture a page. The app estimates document corners locally.
3. Review the actual corrected result; switch to the four-corner adjustment view and drag corners when needed.
4. Choose No enhancement / Auto / Color / Grayscale / B&W and add the page.
5. Repeat. Pages appear as draggable cards (3 columns on narrow phones); Preview reopens a saved page for filter or corner changes.
6. Enter or edit the output filename. Combine a size limit, A4 paper, and B&W as needed, or reset to standard settings.
7. Generate the PDF. The app checks page count, output size, paper mode, and target-size compliance.
8. Open the generated PDF to inspect small text and margins, then download or share it.

## 4. Functional requirements
- Camera capture with environment-facing camera preference.
- Camera can be turned on/off explicitly from the preview. Turning it off, hiding the tab or leaving the page releases all tracks, including streams granted after the page was hidden. Returning requires an explicit start.
- Camera switch when multiple cameras are available where the browser exposes it.
- Torch when supported by the active camera track.
- Zoom is always available while the camera is active: use native camera-track zoom when exposed, otherwise use centered digital zoom up to 4×. Detection and captured output must match the zoomed field of view.
- Optional auto-capture requires consecutive stable frames in the active scan view. Leaving it cancels a pending shutter.
- Image import via the image picker (`accept="image/*"`) or, on compact screens, a separate ordinary file picker without an accept filter. Both support multiple images, with current filename/queue position, separate Skip image and Stop import actions, and Close/Escape stopping remaining images while retaining added pages.
- In a multi-image import, users may explicitly apply the current filter to the remaining images. Detect corners afresh for each image and accept automatically only when all edges have strong evidence. If uncertain, open the editor and require another opt-in before processing the rest automatically. Stop immediately while keeping all added pages and their editable sources.
- If an image cannot be read or a selection exceeds 30 files, completion reports added, failed, skipped and unprocessed counts plus unreadable filenames. The report is available again in Pages until the next import completes. Re-selecting files does not remove already added pages. Editor and confirmation dialogs have accessible names; filter buttons announce their selected state. Missed file drops must not navigate away at any viewport width.
- Local document-corner estimation combines directional edge strength, inside/outside paper contrast, robust line fitting, edge coverage, and quadrilateral geometry. When detection fails, the editor starts with the entire image selected for manual review.
- Editor can switch between an actual corrected-result preview and a four-corner touch adjustment view with accessible reset and full-image actions.
- The editor keeps zoom controls outside the crop surface, including on short viewports. On narrow screens the save action stays visible. Dragging a corner shows a magnified view of the source under that handle.
- On desktop, the editor keeps the source or corrected image beside its tools. Focused corner handles move one source pixel per arrow key press, or ten with Shift.
- Composite imported alpha onto white before detection, editing and export.
- Perspective correction using WebGL, with a Canvas 2D fallback. Reject overlapping, crossed, reversed, collinear or degenerate manual corner selections without enforcing the detector’s minimum coverage on manual crops.
- Filters: No enhancement, Auto (conservative smooth illumination/levels correction with color preservation), Color (light contrast correction), Grayscale, B&W.
- Page cards include Preview so a saved working page can be reopened to change filter/corners before PDF generation. In that editor, Save as new page inserts an independently editable crop/filter/rotation variant immediately after the original while leaving it unchanged. Save still updates the original; Close/Escape discards the draft.
- Users can rotate and delete pages from the page cards. Single-page deletion and Delete all offer Undo for the most recent deletion for five seconds, retaining editable sources and order. Discard that history when the offer expires.
- Canceled and no-op page drags preserve page order, pending Undo, and completed PDF; a committed order change invalidates the PDF.
- Pointer/touch reorder previews the insertion gap and shifts neighboring cards while the grabbed card follows its original grab point. Dedicated touch grip preserves normal scrolling on the rest of a card. Escape, outside drop, blur, resize and interrupted pointers leave the order unchanged. Auto-scroll near viewport edges.
- Three page columns on narrow smartphones. Alt+Up/Down uses the current grid column count, even after resizing.
- Smartphone camera UX follows the Browser Kitty QR Reader pattern: near-full-screen live preview, safe-area-aware top controls, a discreet camera power control, status overlay, translucent bottom camera dock, inline zoom, pinch/swipe zoom gestures, and fixed page-like bottom navigation (Scan / Pages / PDF) that switches views instead of scrolling between sections.
- Desktop camera UX uses a large live-preview surface with glass-style overlay controls, a centered shutter dock, inline zoom, and a compact camera power control rather than form-like camera buttons.
- Desktop users can drop multiple image files into the import area or start the camera there. At widths of 960 px and above, PDF settings sit alongside the import area and page list.
- PDF output generated without a server or third-party runtime library.
- A4 and original-ratio paper modes.
- The 1, 2 and 5 MiB presets retain their exact limits of 1,048,576, 2,097,152 and 5,242,880 bytes. File size displays and custom KB/MB entries use decimal units. Custom entries must resolve to a positive whole number of bytes. Show the exact cap and measured bytes, and warn if still above the cap after JPEG quality and resolution adjustments.
- The phone PDF view groups paper, color and size limit into three rows and reports the page count, measured size and selected limit together. Show the result above the fixed navigation after generation.
- Output filename editing with a sane default; invalid filesystem characters are replaced and `.pdf` is appended when omitted.
- Download and Web Share API file sharing when available. Filename-only edits preserve an already generated PDF and update its displayed/download/shared name.
- Japanese/English switch without reload.
- In-app help with privacy, camera constraints, and data-loss notes.

## 5. Data and privacy
- No source image, camera frame, page image, or PDF is uploaded by the app.
- No analytics or telemetry.
- Working pages are kept in memory only and are lost on reload/close.
- The browser/OS may independently record permission state or downloads.

## 6. Non-goals for v1
- OCR/searchable text layer.
- Cloud backup or sync.
- Signatures/form filling.
- Guaranteed document detection for every background/lighting condition.
- Password-protected PDFs.

## 7. Performance
- Detection runs on a downsampled preview (about 360 px live / 520 px after capture or import) to keep mobile CPU use reasonable.
- Corrected pages are capped to a practical long edge; export may reduce resolution to meet size presets. With no limit, encode one JPEG per page at the previous unrestricted quality and resolution cap.
- Limit the combined pixel count of saved page canvases, including pages available to Undo. Keep additional corrected pages as lossless PNGs for rotation and export. The 30-image selection limit applies per import.
- Auto-capture detection is throttled.

## 8. Browser target
Current stable Chromium, Safari, and Firefox. The app must keep the camera off on startup and call `getUserMedia` only after an explicit camera action, without excluding `file://`; direct-file camera access is specifically supported for desktop Chrome when the browser grants permission. Other browsers may apply different local-file permission policies. File import and PDF generation must continue to work without camera access.

## 9. Acceptance criteria
- Initial load, language switching, and image import never request camera access. Start camera and desktop/mobile camera power controls explicitly initiate camera startup, including direct `file://` opening; retry and image-import actions remain available when access fails.
- Turning the camera off releases the stream immediately, hides live-camera controls, and leaves a visible action to start it again.
- Detection, the live guide and the captured image match the visible preview, including when the camera and preview have different aspect ratios. Check 1×, native zoom and digital zoom after rotating or resizing the screen.
- App remains useful when camera is unavailable by offering image import immediately.
- Auto-detected corners can always be manually corrected, and the user can switch between the corrected result and corner-adjustment views. Corner adjustment supports 1–4× zoom, wheel/pinch zoom, and panning far enough to reach every image edge on desktop and smartphone.
- A 3-page workflow can be previewed/re-edited, reordered, and exported as one PDF.
- 1 MiB / 2 MiB targets reduce JPEG quality/resolution and report whether the final file actually meets the selected limit.
- PDF output opens in common viewers and has one page object per scanned page.
- No external runtime resources or unresolved build placeholders in `dist/index.html`.
- `connect-src 'none'` remains in CSP.
- Japanese and English controls fit at 360 px.
- Smartphone bottom navigation remains clear of safe areas and keeps toast/status messages above it.
- Output filename can be edited before PDF generation and the generated/downloaded/shared filename matches the normalized input.

## Responsive dialog audit
- Native modal dialogs lock background scrolling for their open lifetime; closing restores ordinary page scrolling.
- With the camera off on narrow screens, both Add images and Choose from files work without camera access, including after a refusal. The off-state content can grow and scroll; active capture retains its own dock.
- Closing saved-page editing restores the same page’s Preview control after card rerendering; Rotate restores its page’s Rotate action. Confirmed Delete focuses a surviving neighbor’s Preview, Delete all uses existing visible navigation/import, and Undo focuses the restored page’s Preview. Unavailable targets fall back to visible existing controls without switching views or interrupting another editor/dialog.

## Header, Help and footer

- Keep the full localized title and separate language and Help buttons in the desktop header or mobile camera overlay. Neither header displays a version.
- End Help with a collapsed About this app section showing the configured version, MIT license, UTC build time from the same manifest as the HTML, and full license text available offline. Escape, the close button and backdrop close Help. Reopening starts at the first step.
- Desktop: show the local-processing badge, image drop prompt and footer with version, MIT and repository link. Hide these on compact screens (up to 820 px or a coarse pointer with height up to 600 px).
- Verify Japanese and English at 320×420, 320×568, 360×640, 390×844, 735×370 and desktop widths.

## Offline application information

- Keep the app title, language switch and Help in the header. Use the desktop footer for the version, the app license and the configured GitHub link. At 820 CSS pixels or less hide the informational footer, preserving controls and operational notices.
- Finish Help with a collapsed **アプリ情報 / About this app** section. Show the same release version, a UTC build timestamp and the original license. Keep the source address readable offline. A repository link opens only at the user's request.
- Copy only the public app name, version, build time, variant and source revision when available. If clipboard access fails, offer the same text for manual copying. Never read the clipboard or include file paths or user input in this operation.
- Test both languages with a keyboard, a narrow viewport and a clean offline browser. Verify the last line of the license is reachable, Escape closes Help and keyboard focus returns to the trigger.
- Keep `src/app-info.json` aligned with `LICENSE`, the repository configuration and the actual distributed components. The builder reads these files locally through `scripts/expand-app-info.ps1`. Review the original attribution, license, notice, applicable source and distribution terms before changing a component or its recorded digest. Bundled text hashes use UTF-8 without BOM, trimmed and with LF line endings.

## v1.1.1 — Interaction requirements

Increase mobile navigation contrast and expose the active correction view on toggle buttons.

## v1.1.2 — Interaction requirements

Capture and export settings now have distinct names for assistive technology. Heading levels now follow the structure of the workspace for easier navigation.
