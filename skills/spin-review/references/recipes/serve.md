# Serve

Run `node <spin-review>/scripts/workspace-review.mjs --serve` from the selected workspace and open the printed loopback URL. Use exact revisions. Human action and domain validation determine decision results. Keep offline exports read-only. Stop the local server when its preview is no longer needed.

The live view serves the same self-contained Svelte application and obtains exact prepared layouts from Node only when needed; no browser layout engine or Vite server is used. Evidence refresh follows project source/record notifications, visible polling and return-to-tab refresh; unchanged polls return no body. Selected section details are fetched by known artifact identity and cached by digest; preserve selections and unsent feedback. If data may have changed, use a fresh state read before review. A submitted action always revalidates current authority independently of display caches.

If a submitted decision response is lost, use **Recover recorded result** to replay the original fixed request and recover its receipt. Changed evidence still requires renewed review for any new decision.
