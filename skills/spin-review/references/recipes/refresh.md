# Refresh

Run `node <spin-review>/scripts/workspace-review.mjs refresh --json` from the selected workspace. Report the generated path and warnings, then stop. This updates the audit projection only.

The result is one self-contained Svelte HTML file. Explicit refresh prepares all saved map layouts in Node; valid cached geometry is reused. Layout failures leave readable cards and scoped warnings. Open or refresh the resulting HTML in VS Code or a browser. Existing automatic audit hooks may update the index using cached geometry only; a copied export and an already loaded document stay fixed.
