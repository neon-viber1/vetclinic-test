# vetclinic-test
Veterinary clinic appointments and patient records (test project)

## Getting started

Requires Node.js 20 or newer. Layout: `api/` (Fastify, port 3001), `web/` (React + Vite, port 5173, proxies `/api` to the API), `e2e/` (Playwright tests).

### Install

```sh
npm install
```

### Run

```sh
npm run dev
```

Web app: http://localhost:5173 — API: http://localhost:3001 (health check: `GET /api/health`).

### Build

```sh
npm run build
```

### Test

```sh
npm test
```

Runs the vitest unit tests in `api` and `web`.

### End-to-end tests

```sh
npx playwright install chromium
npm run e2e
```

Playwright starts the API and web app itself. The home page screenshot is saved to `e2e/screenshots/home.png` and the HTML report to `playwright-report/`.
