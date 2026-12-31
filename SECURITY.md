# Security and privacy

This app is designed for local processing. Runtime CSP blocks network connections with `connect-src 'none'`. Camera frames, selected images, corrected pages, and generated PDFs are not transmitted by application code.

Camera permission is requested only after an explicit start. The app stops active media tracks when the user switches off the camera, hides the tab or leaves the page. If a permission request completes after the tab was hidden, the app stops that stream too. Returning to the tab does not restart the camera. Working pages are held in memory and disappear on reload or close.

Users should still review browser extensions, OS sharing targets, and destination upload sites separately; they are outside this app's trust boundary.
