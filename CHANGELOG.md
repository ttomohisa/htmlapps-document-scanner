# Changelog

## 1.1.3 - 2027-01-02

- Match document detection, the live guide and capture to the visible camera preview at every zoom level.
- Stop the camera when the tab is hidden or the page is left. Returning to the tab keeps the camera off until the user starts it again.
- Reuse a single WebGL context for perspective correction. Keep large documents editable with a bounded set of page canvases and lossless PNG storage. Release deleted pages when Undo expires.
- Display measured PDF sizes and custom limits in decimal KB and MB. Explicitly label the unchanged binary size presets in MiB and compare exact bytes.
- Pin GitHub Pages and build actions to commits and restrict publishing permissions to the deploy job.

- Composite transparent imported images onto white to retain legible content, including in saved and re-edited pages.
- Block preview, Save, Save as new and automatic batch acceptance for invalid corner geometry, with a localized recovery prompt. Allow small valid manual crops.
- Encode each unrestricted PDF page once at the previous unrestricted quality and resolution cap.
- Preserve a batch import outcome and unreadable filenames; prevent navigation on misplaced image drops at any viewport width.
- Provide accessible editor and confirmation dialog names and selected filter state.
- Verify the same versioned package and source revision for GitHub Pages and GitHub Release, without treating transient Pages API errors as disabled publishing.

## 1.1.2 - 2026-12-27

- Capture and export settings now have distinct names for assistive technology. Heading levels now follow the structure of the workspace for easier navigation.

## 1.1.1 - 2026-12-26

- Increase mobile navigation contrast and expose the active correction view on toggle buttons.
- Add the source link and a version information copy action to the offline About panel, with a manual fallback when clipboard access is denied.

## 1.1.0 - 2026-12-16

- Add several images with the same filter. Each image gets its own corner detection; pause for review when the corners are uncertain.
- Show the insertion gap and move neighboring pages before a drag is dropped. Canceling keeps the original order and any generated PDF.
- Accept an exact custom limit in decimal KB or MB. Show actual and maximum bytes, and flag an oversized PDF.
- Automate verified tags and GitHub Releases for version bumps merged into main.
- Keep the version out of both headers. Show the version, UTC build time and full MIT license in Help and a compact version, license and repository link in the desktop footer.
- Make both image selection and the ordinary file picker accessible with the camera off, even on short phones and after permission denial.
- Keep the full image when edge detection fails. Show a magnifier during corner edits, support arrow-key adjustments, and keep zoom controls clear of the handles. Keep the handles aligned in Firefox with reduced motion.
- Allow desktop image drops, put PDF settings beside the workspace on wide screens and use the visible column count for keyboard reordering. Cancel pending auto-capture when leaving Scan.
- Combine submission presets, show paper, color and size choices on phones, and review the generated PDF before saving. Keep the result above the mobile navigation.

## 1.0.4 - 2026-10-27

- Keep the header version visible on narrow smartphones without overlapping the app name or language/Help controls. The camera overlay shows the same configuration-derived version while the desktop header stays hidden in the camera-first mobile layout.

## 1.0.3 - 2026-10-10
- Return keyboard focus to the corresponding page action after editing, copying or rotating a page. Delete, Delete all and Undo choose a surviving/restored page or a visible existing control when rerendering removes the opener.
- Prevent background scrolling while native modal dialogs are open.
- Keep the mobile camera-off Image action visible and let short camera-off screens scroll to the Start camera and Image controls. Camera access remains opt-in.
- Preserve the existing local-processing shield and add responsive regression coverage.

## 1.0.2 - 2026-10-06
- Start with the camera off and request access only after an explicit camera action. Language switching and image import no longer trigger the delayed startup request; update Japanese/English help and documentation to describe the new behavior.
- Standardize desktop and mobile language controls to EN / JA, with localized accessible names and tooltips.
- Keep localized help labels and the existing Fully local processing / 完全ローカル処理 badge.
- Synchronize v1.0.2 metadata and standalone artifacts.
- Add Save as new page / 別ページとして保存 in saved-page editing: keep the original and insert an independently editable crop/filter/rotation variant immediately after it.
- Preserve page order, Undo and completed PDFs when a page drag is canceled or ends without a move; commit only the final drop target.
- Refresh the catalog root document-scanner.html on default builds and verify readable/root/self-extract parity and manifest hashes. Custom-output builds leave default releases untouched.
- Preserve every image edge with Full image, including the Canvas fallback and tiny images.
- Keep completed PDF bytes available when only its filename changes; save/share use the current normalized name.
- Show batch-import filename and progress, with separate Skip image and Stop import actions. Close and Escape stop remaining images while preserving added pages.
- Prevent duplicate or canceled asynchronous saves from adding pages or closing a newer editor.
- Offer Undo after Delete all, retaining page order, rotation and editable sources.
- Refresh existing page-action labels and camera error details when switching Japanese/English.
- Run dependency-free workflow regression tests against the source and both generated standalone variants.

## 1.0.1 - 2026-08-31
- Fixed page reordering so dragged cards no longer fight the browser's native image drag or lose their drop target; drag motion now follows the pointer without the card transition delay, and the mobile drag handle supports reliable cross-row reordering.
- Fixed camera capture so the document corners currently shown in the live recognition guide are carried into the captured page instead of being detected again independently at full resolution.
- Prevented the editor action button from covering readability controls on short desktop viewports; the side panel scrolls naturally instead.
- Fixed four-corner editor panning so zoomed images stay centered in the viewport and every edge, including the far-right area, can be reached for precise adjustment on desktop and smartphone.
- Added zoom, mouse-wheel/pinch zoom, and panning while adjusting the four page corners.
- Reworked Auto readability correction to be more conservative, interpolate illumination smoothly, preserve color, and avoid tiled overexposure artifacts.
- Moved Detect again / Full image into a separate correction-area panel shown only in four-corner adjustment mode.
- Changed the privacy badge wording to Fully local processing / 完全ローカル処理.
- Reworked document-edge detection to score edge strength, paper/background contrast, line consistency, coverage, and quadrilateral geometry before accepting the four corners.
- Added a true corrected-result preview and a switchable four-corner adjustment view after capture/import.
- Added a No enhancement / 無変換 readability mode and made the Color mode apply a light readability-oriented color correction instead of duplicating the raw result.
- Added a Preview action to every page card; saved pages can now reopen the editor to change the readability mode or adjust corners again.
- Stored a compressed source image for each working page so post-add correction remains possible without keeping a second full-resolution canvas in memory.
- Changed smartphone Scan / Pages / PDF navigation from scroll-to-section behavior to page-like tab switching.
- Added a camera power control for both smartphone and desktop layouts; turning the camera off releases the active MediaStream and collapses live-camera controls into a clean off state.
- Redesigned the desktop camera into a larger app-like preview with a glass control dock, compact top status/power controls, and inline zoom.
- Made zoom available on every camera: native track zoom is used when supported, with a centered digital-zoom fallback up to 4×; preview detection and captured output follow the same zoomed field of view.
- Added pinch and vertical-swipe zoom gestures on touch camera surfaces while keeping the compact slider for precise adjustment.
- Fixed desktop Chrome direct-file camera startup by removing the `file://` exclusion and attempting `getUserMedia` on boot, matching the QR Reader behavior.
- Reworked the smartphone camera surface around the QR Reader UX: near-full-screen preview, top overlay controls, camera status, translucent control dock, inline zoom, and clearer capture/import/switch actions.
- Added camera-specific failure states with retry and image-import recovery for permission denial, busy devices, missing cameras, and unavailable media APIs.
- Made the output PDF filename a prominent editable setting and automatically append `.pdf` when omitted.
- Redesigned smartphone layout with a full-width capture surface, app-style grouped settings, a camera-start action in the preview, and fixed Scan / Pages / PDF bottom navigation.
- Moved mobile status/toast UI above the bottom navigation and added page-count feedback to the mobile Pages tab.

## 1.0.0 - 2026-08-16
- Initial Submission PDF Scanner implementation.
- Camera/image import, local corner detection, four-corner editing, perspective correction, and document filters.
- Multi-page cards with smartphone-first reordering, rotation, deletion, and Undo.
- Submission presets for A4, monochrome, 1 MB, and 2 MB outputs.
- Dependency-free in-browser PDF generation, download/share, and submission checks.
- Bilingual Japanese/English UI and offline/self-contained release variants.
