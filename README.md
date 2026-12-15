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

## Register a patient

Front desk staff can register a new patient and owner at `/patients/new` (the "Register new patient" link on the Patients page). Fields are validated inline with the same rules as the API; a failed patient request can be retried without creating a second owner.

## API

Seed data (5 owners, 8 patients) is loaded when the API server starts; `buildApp()` leaves the store empty for tests.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/owners` | Create an owner `{name, phone?, email?}` (`name` required, `email` must be valid) |
| POST | `/api/patients` | Create a patient `{ownerId, name, species, breed?, birthDate?, weightKg?}`; species is one of dog, cat, rabbit, bird, other; unknown `ownerId` returns 404 |
| GET | `/api/patients?q=` | List patients; `q` is a case-insensitive substring match on patient or owner name |
| GET | `/api/patients/:id` | Patient with embedded `owner`; 404 if unknown |
| PUT | `/api/patients/:id` | Update a patient (same fields and validation as POST) |
| DELETE | `/api/patients/:id` | Delete a patient (204) |

Validation errors return 400 with `{error, field, message}`.
