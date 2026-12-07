# Deploying the Haircut API to Dokploy

The API (`/api`) runs as a Docker container on Dokploy at `https://haircut-api.189.105.50.11.sslip.io`.
[sslip.io](https://sslip.io) resolves that name to the server's IP with no DNS record, and Traefik gets a
Let's Encrypt certificate for it. The service also has `haircut-api.hosting.cmsa.ng` attached, which
starts working once the `A` record below exists; switch `NEXT_PUBLIC_API_URL` to it then.

The live service uses Dokploy's plain **Git** provider with `https://github.com/Ivylegend/haircut.git`
(branch `main`, build path `/`), because the GitHub app did not list the repository.
The web app (`/web`) runs on Vercel and is covered at the end.

Secrets are set in Dokploy's environment settings only. They never go in the repository.

## 1. DNS

Create an `A` record for `haircut-api.hosting.cmsa.ng` that points at the Dokploy server's public IP
(the same IP that `hosting.cmsa.ng` resolves to). If `*.hosting.cmsa.ng` is already a wildcard record
pointing at the server, skip this step.

Check it:

```bash
dig +short haircut-api.hosting.cmsa.ng
```

## 2. Create the application

1. In Dokploy, open your project (or create one called `haircut`), then **Create Service → Application**.
   Name it `haircut-api`.
2. **Provider:** GitHub. Pick the `haircut` repository and the `main` branch.
   (If the repo is not listed, install the Dokploy GitHub app on it first under **Settings → Git**.)
3. **Build Type:** `Dockerfile`.
   - **Docker File:** `api/Dockerfile`
   - **Docker Context Path:** `.` (the repository root; the API image builds the shared
     `packages/model` workspace, so the context must be the root, not `api/`)
   - **Docker Build Stage:** leave empty (the last stage, `runtime`, is used).
4. Save.

## 3. Environment variables

Open the application's **Environment** tab and add:

```
COINGECKO_API_KEY=<your Analyst key>
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
PORT=4000
CORS_ORIGINS=https://<your-vercel-domain>,http://localhost:3000
CG_MAX_RPM=250
PUBLIC_RPM=60
```

- `CORS_ORIGINS` is a comma-separated allow-list. Use exact origins: scheme and host, no trailing slash.
- **Vercel preview deployments** have their own URLs (for example
  `https://haircut-git-feature-x-yourname.vercel.app`). To let a preview call the API, append that
  exact origin to `CORS_ORIGINS` and redeploy. Wildcards are deliberately not supported.
- Replace `SOLANA_RPC_URL` with a private RPC (Helius, Triton, QuickNode) when you have one. The
  public endpoint is rate-limited.

Save, then click **Deploy**. The build runs the model type-check and unit tests; a failing test fails
the deploy.

## 4. Domain and HTTPS

1. Open the **Domains** tab, **Add Domain**.
2. **Host:** `haircut-api.hosting.cmsa.ng`
3. **Path:** `/`
4. **Container Port:** `4000`
5. **HTTPS:** on. **Certificate:** Let's Encrypt.
6. Save. Certificate issuance takes up to a minute once DNS resolves.

## 5. Auto-deploy on push

In the application's **General** tab, turn on **Autodeploy**. With the GitHub provider, Dokploy
redeploys on every push to `main`. (If you use a plain Git provider instead, copy the webhook URL
from the **Deployments** tab into the GitHub repo under **Settings → Webhooks**, content type
`application/json`, push events only.)

## 6. Verify

```bash
curl -s https://haircut-api.189.105.50.11.sslip.io/health
curl -s "https://haircut-api.189.105.50.11.sslip.io/v1/risk/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263?size=10000" | head -c 600
# CORS: should echo your Vercel origin back
curl -s -o /dev/null -D - -H "Origin: https://<your-vercel-domain>" https://haircut-api.189.105.50.11.sslip.io/health | grep -i access-control-allow-origin
```

The container also has a Docker `HEALTHCHECK` against `/health`; Dokploy shows it as healthy once it
passes.

## Web app on Vercel

1. In Vercel, **Add New → Project**, import the `haircut` GitHub repository.
2. **Root Directory:** `web`. Framework preset: Next.js (detected). Leave build and install
   commands at their defaults; Vercel installs the npm workspace from the repository root.
3. **Environment Variables:** `NEXT_PUBLIC_API_URL=https://haircut-api.189.105.50.11.sslip.io`
   (public, not a secret; it is compiled into the browser bundle).
4. Deploy. Then add the production Vercel origin to `CORS_ORIGINS` in Dokploy and redeploy the API.
