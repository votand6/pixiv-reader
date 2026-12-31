# Pixiv Story Reader — QuickTranslator

## Pixiv public novel importer (Cloudflare Worker)

The front-end can import a single Pixiv novel or selected chapters from a series through a separately deployed Cloudflare Worker.

### Deploy

1. Open Cloudflare Dashboard → Workers & Pages → Create Worker.
2. Paste the contents of `worker/pixiv-importer.js` into the Worker editor and deploy.
3. Optionally set the `ALLOWED_ORIGIN` variable to the exact HTTPS origin hosting this reader (for example, your GitHub Pages origin). If omitted, the Worker uses wildcard CORS.
4. Copy the Worker URL (for example, `https://your-worker.your-account.workers.dev`).
5. In Pixiv Reader, connect your local `save` folder, open **Nhập link Pixiv**, paste the Worker URL and a Pixiv novel/series link.

### Scope and safety

- No Pixiv login, cookies, OAuth token, or account credentials are used.
- Only novels that Pixiv's public AJAX response identifies with `xRestrict = 0` are imported. Unknown or restricted status is rejected.
- Masked/private/hidden items are rejected. Series import revalidates each selected chapter before returning text.
- Series preview is capped at 100 chapters; import is capped at 20 chapters per batch.
- This uses undocumented Pixiv AJAX endpoints. Pixiv may change them, block automated requests, or return unavailable data; the importer fails closed in those cases.
- Import only works you are authorized to access and use. The app does not bypass age gates, login requirements, privacy settings, or other access controls.
