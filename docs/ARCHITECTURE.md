# Architecture

The app keeps editable source in `src/index.template.html` and generates two single-file release artifacts under `dist/`.

## Runtime structure

All runtime code is embedded in one HTML file. The main responsibilities are:

- camera controller with explicit start/stop, camera switching, torch, native zoom, and digital-zoom fallback
- throttled live document detection and optional stable auto-capture
- document-corner detector that scores edge strength, paper/background contrast, line consistency, coverage, and quadrilateral geometry
- page editor with corrected-result preview, manual four-corner correction, 1–4× zoom, wheel/pinch zoom, and pan
- WebGL perspective warper with a Canvas 2D fallback
- readability filters: No enhancement, Auto, Color, Grayscale, and B&W
- in-memory page store with compressed editable source, thumbnail preview, re-edit, rotate, reorder, delete, and Undo
- smartphone page-like navigation between Scan / Pages / PDF
- JPEG compressor and dependency-free PDF 1.4 writer

No third-party runtime package is required. Image processing uses browser-native Canvas 2D and WebGL APIs. PDF pages embed JPEG streams using `/DCTDecode`; a small PDF object/xref writer assembles the document entirely in memory.

## Camera framing and lifetime

The unscaled guide canvas covers the same box as the video. Map this box back to the center of the stream using the CSS cover scale and any digital zoom. Native zoom already affects the stream. Detection and capture sample that same rectangle. The guide and editor use corners normalized to it. A zoom or resize invalidates pending auto-capture and the previous guide.

A start request owns its asynchronous permission, playback and capability checks. Hiding the tab or leaving the page cancels ownership and stops any attached tracks. A late stream is stopped immediately. A page kept in the back/forward cache retains its PDF URL.

## Page editing model

When a page is first captured or imported, the original working image is kept only long enough to create the corrected page and a compressed editable source. The page list stores:

- corrected page pixels, either on a private 2D canvas or in a lossless PNG Blob
- selected readability mode and rotation
- thumbnail
- compressed editable source plus the current four corner coordinates

Save as new page uses the existing editor-output pipeline and inserts a new ID immediately after the source page, resolving the source by ID after asynchronous work. The original page stays untouched. Each page owns its processed image and corner objects; compressed source Blobs may be shared because they are immutable. The two save actions share the same single-flight, snapshot, cancellation, and retry guards.

The perspective warper uses one WebGL context and copies each result to a separate 2D canvas before applying filters. A lost context or failed upload falls back to Canvas 2D. Closing an editor or ending a batch releases the large drawing buffer and texture.

Saved page canvases, including the most recent deletion during the five-second Undo window, share a 16,777,216-pixel budget (about 64 MiB of RGBA data). A page beyond this budget retains a PNG of the corrected result. Rotation and export decode it on demand and release the temporary canvas after use. Editing always uses the original editable source. The budget covers retained canvases only. Compressed images, thumbnails, temporary buffers and generated PDFs also consume memory.

## Batch import and drag transactions

A bulk-import choice belongs to the current queue only. Each accepted page captures its own source, corners, rotation and output. Single-file review and unreadable files clear the automatic mode. Decoding, rendering and encoding have queue identity checks; cancel drops an in-flight result even when another batch starts immediately.

Drag previews only change presentation until pointer release over a valid slot. A floating copy owns the grab offset; the grid retains its layout and moves neighbors visually using measured slots. Committing replaces page order once by ID and invalidates the old PDF. Drag cancellation does not touch export or delete Undo state.

## Output sizing

Size limits budget bytes per page and reduce JPEG quality first, then raster dimensions. The final PDF is measured in bytes; a tighter pass can use the measured PDF overhead. The measured file size and custom limits use decimal KB/MB. Existing preset byte values remain unchanged. A generation snapshot cannot replace the current result if the page order, content or options changed meanwhile.

## Privacy boundary

Runtime network access is blocked by CSP with `connect-src 'none'`. Camera frames, imported images, editable page sources, corrected pages, and generated PDFs stay in the browser unless the user explicitly saves or shares the result.

## Release parity

The default PowerShell build also refreshes root `document-scanner.html`, which is the Browser Kitty catalog entry. `-OutputDirectory` can build both variants and manifests elsewhere without touching the default artifacts or root release. Verification compares the root alias, decoded self-extract payload, SHA-256 hashes, and byte sizes. The aggregate check runs workflow tests against source and all three shipped HTML paths, plus isolated default/custom build and drift-rejection regressions.

Clean Git builds link About to the checked-out revision. Tracked distributions omit the revision because they cannot embed their own future commit ID. The packager validates both forms and records the exact release commit in `RELEASE.json`.

A main push with an increased stable version and matching release notes triggers the read-only validation job. It rebuilds that exact commit, matches the committed HTML apart from the verified revision, fresh UTC and platform line endings, and validates the ZIP and checksums. A separate writer validates the artifact digest, refuses a moved main or a mismatched tag (including annotated tags), and publishes only after confirming all uploaded assets. Keeping the verified committed distributions makes retries byte-identical while the actual displayed standalone UTC stays accurate.
