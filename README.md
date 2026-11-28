# NEON CASINO

A mobile-first web frontend for the NEON ecosystem.

## Publishing

The site is deployed to GitHub Pages by `.github/workflows/pages.yml` after pushes to `main`. Repository Pages source must be set to **GitHub Actions** in Settings → Pages.

## Current scope

- Sign in and registration through the existing NEON WALLET API.
- Reuses the same user account and server-issued bearer token.
- Reads the wallet balance and recent transactions from the wallet backend.
- Responsive neon-purple UI with planned game modes: Crash, Mines, Ladder and Cases.
- Game cards are intentionally marked "Soon" until server-authoritative game sessions and ledger operations exist.

## Architecture

- Frontend: static HTML, CSS and JavaScript.
- Wallet API: `https://neon-wallet-api-rpkc.onrender.com`
- Auth endpoints: `POST /v1/auth/register`, `POST /v1/auth/login`, `GET /v1/me`.
- Wallet endpoints: `GET /v1/wallet`, `GET /v1/transactions`.

The wallet backend currently stores virtual play-money balances only. It does not connect to banks, payment processors, cards or cash-out services. This frontend does not create local balance changes.

## Run locally

Serve the repository root with any static web server, for example:

```bash
python -m http.server 8080
```

Then open http://localhost:8080.

## Before enabling games

Implement server-side game session endpoints with atomic wallet ledger updates, idempotency, server-generated randomness and replay/audit records. Never trust a client-side balance or game result. Configure CORS on the wallet API to allow the deployed casino origin. Do not put secrets or API keys in frontend files.
