# Deployment — Cloudflare Workers + OpenNext

## Production ownership

NUST WeShare is deployed to the existing Cloudflare account configured in the repository's `wrangler.jsonc`. Cloudflare Workers Builds is connected directly to `realEdwinJ/NustWeShare` and watches the `master` branch for production deployments. Keep the account ID, Hyperdrive ID, R2 bucket names, and public application URL in `wrangler.jsonc` aligned with that account.

Do not add a second GitHub Actions deployment pipeline: GitHub Actions runs verification only, while Cloudflare Workers Builds performs the actual deployment.

## Build and deploy

- Build the Cloudflare-compatible Next.js Worker: `npm run build:worker`
- Deploy locally when explicitly needed: `npx wrangler deploy`
- Cloudflare production deploy command: `npx wrangler deploy`
- Non-production branch builds upload a Worker version with `npx wrangler versions upload`; they must not replace production traffic.

## Cloudflare resources

The production Worker is `nustweshare`, the database is accessed through the account's Hyperdrive binding `HYPERDRIVE`, and uploaded PDFs are stored in the `nustweshare-papers` R2 bucket bound as `PAPERS_BUCKET`.

Required runtime secrets are configured as Cloudflare Worker secrets, not committed to Git:
- `APP_SECRET`
- `ADMIN_SECRET`

Database connectivity is provided by Hyperdrive. Never commit a live PostgreSQL connection string to Wrangler configuration or CI files. For local development, use a local-only connection string in `.dev.vars` or environment variables.

## GitHub verification

The GitHub Actions workflow `.github/workflows/deploy.yml` runs:
- `npm ci`
- `npx tsc --noEmit`
- `npm run lint`
- `npm test`
- `npm run build:worker`

These checks are not a substitute for a successful Cloudflare deployment and post-deploy health check.

## Post-deploy verification

Check:
- `GET /api/health` returns healthy database, storage, and environment checks.
- `/browse`, `/search`, module pages, and paper pages render.
- PDF upload, view, and download flows work against the production R2 bucket.
- Authentication/session and admin-only operations work with the configured secrets.
