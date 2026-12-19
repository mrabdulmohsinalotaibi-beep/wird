# وِرد الذات على Cloudflare
Cloudflare Worker `athat-wird`, custom domain `wird.athat.app`, its own SQLite Durable Object.
The hosted Sites build remains independent. The Cloudflare runtime disables Sites
identity headers instead of trusting headers supplied by public clients.
Before deploying, run `node build-cloudflare.mjs && node test-cloudflare.mjs`. Manage
`WIRD_RESEND_KEY` (Resend sending access only) and `WIRD_OWNER_EMAIL` in Cloudflare
Worker Secrets. When importing from the existing hosted service, preserve IDs and
do not migrate tokens, sessions or rate-limit rows. Do not commit migrated records,
real user emails, or secrets. Browser-local data is origin-scoped and does not
automatically move between the prior URL and the custom domain.
