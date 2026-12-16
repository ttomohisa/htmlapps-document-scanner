# Offline verification

1. Build the repository on Windows with `build-standalone.ps1`.
2. Disconnect the network.
3. Open `dist/index.html` directly.
4. Import existing JPG/PNG images and verify that each page opens in the correction dialog.
5. Check both **Result / 仕上がり** and **Adjust corners / 四隅補正** views.
6. In four-corner mode, zoom from 1× to 4×, pan to every image edge, and confirm all four handles remain reachable. Repeat on desktop and smartphone.
7. Switch among No enhancement / Auto / Color / Grayscale / B&W and confirm the actual corrected preview changes.
8. Add multiple pages, then use Preview to reopen a saved page and change its filter/corners.
9. Reorder, rotate, delete, and Undo a page.
10. On smartphone, confirm Scan / Pages / PDF switch as separate views without horizontal scrolling or overlap with the bottom navigation.
11. Enter a custom output filename and confirm `.pdf` is appended when omitted.
12. Import three synthetic images. Add the first with a shared filter: verify the next clear-corner image keeps its own crop, an ambiguous image pauses for review, and stopping leaves accepted pages editable.
13. Drag toward a different slot and cancel with Escape or release outside. Confirm neighbors move during the gesture, and cancel does not change order or an existing PDF. Drop on a valid slot and confirm it requires a new PDF.
14. Generate a PDF with A4 or B&W and an appropriate cap. Compare Custom 1 MB (1,000,000 B) with the preset 1 MB (1,048,576 B), verify an intentionally tiny cap reports an over-limit file, and open the saved output in a PDF viewer.
13. Repeat the import/edit/export flow with `dist/index.self-extract.html`.
14. In desktop Chrome, open `dist/index.html` via `file://` and verify the camera remains off without a permission prompt, including after language switching and image import. Then choose **Start camera** or a camera power control and verify the permission prompt/live preview appears without a server; test Retry after denying once.
15. Turn the camera off and confirm the browser camera indicator disappears, then turn it on again with Start camera. On narrow phones also test the power control in the camera overlay.
16. Verify zoom on a camera with native zoom when available, and on a camera without native zoom confirm the digital fallback reaches 4× and the captured image matches the preview crop.
17. On HTTPS (for example GitHub Pages), verify camera capture again.
18. Repeat the camera check on target mobile browsers because local-file permission behavior is browser-dependent.
19. Confirm Japanese and English UI, `assets/screenshot.png`, `assets/screenshot-en.png`, and `assets/favicon.svg` match the release UI.
20. Inspect the built HTML and confirm `connect-src 'none'`, no unresolved build placeholders, and no external runtime script/style/font references.
21. At 320×420 and 735×370, check the localized title and both image pickers with the camera off. Neither picker should start the camera. Deny camera access and repeat the import.
22. Check all four corner handles at 100% on a narrow phone and again after zoom/reset. The zoom buttons should not cover the handles. After creating a PDF, verify the save controls clear the bottom navigation.
23. At 1024 and 1366 px, drop images, move a corner by keyboard and use Alt+Down on a card. Confirm the new position matches the visible grid and focus follows the moved page.
24. In both languages, open Help and expand About this app. Compare the version to `app.config.json`, UTC time to `dist/build-manifest.json`, and full license to `LICENSE`. Close by Escape, the close button and the backdrop. Reopen at the top. Confirm that only desktop shows the local-processing badge and footer.
