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

## Walkthrough

A typical clinic day, produced by `e2e/clinic-day.spec.ts`: register a new patient, book an appointment for the next working day, write a visit note, cancel a different appointment and open an invoice. `npm run e2e` writes full-page screenshots to `e2e/screenshots/clinic-day-NN-<step>.png` and attaches them to the Playwright HTML report (uploaded by CI as the `playwright-report` artifact). To refresh the images below, copy them to `docs/screenshots/`.

1. Register a patient
   ![Register a patient](docs/screenshots/clinic-day-01-register-patient.png)
2. Book an appointment
   ![Book an appointment](docs/screenshots/clinic-day-02-book-appointment.png)
3. Write a visit note
   ![Write a visit note](docs/screenshots/clinic-day-03-visit-note.png)
4. Cancel an appointment
   ![Cancel an appointment](docs/screenshots/clinic-day-04-cancel-appointment.png)
5. Open an invoice
   ![Open an invoice](docs/screenshots/clinic-day-05-open-invoice.png)

## Register a patient

Front desk staff can register a new patient and owner at `/patients/new` (the "Register new patient" link on the Patients page). Fields are validated inline with the same rules as the API; a failed patient request can be retried without creating a second owner.

## Visit notes

The patient detail page (`/patients/:id`) has a "Visit notes" section. Notes are listed newest first with date, vet and the Plan text; "Expand" shows the full Subjective, Objective, Assessment and Plan. Below the list, the patient's appointments show an "Add note" button when they are scheduled or completed and have no note yet. The form has four text areas with an N/4000 counter each, and Save stays disabled until all four contain non-blank text. After saving, the note appears at the top without a page reload and the appointment is shown as completed. "Edit" opens the note in the same form; edited notes show an "edited" label. API errors on save are shown in an alert and the entered text is kept. The form also has an optional "Weight (kg), optional" field (a positive number) that feeds the weight history chart; editing a note keeps its weight unless the field is emptied.

## Weight history

The patient detail page (`/patients/:id`) has a "Weight history" chart (inline SVG with axes, gridlines, markers and a values table). Weights are stored and returned by the API in kilograms only (patient `weightKg`, visit note `weightKg`; patients also carry a `createdAt` timestamp). The chart shows pounds for owners whose `country` is `US` and kilograms for all other owners. The first point is the weight given at registration (dated by the patient's `createdAt`); later points come from visit notes that carry a `weightKg`, in date order. A patient with neither a registration weight nor weighed visits shows "No weight recorded yet".

## Vaccination records

The patient detail page has a "Vaccinations" section listing Vaccine, Given, Next due, Status and Notes, sorted by next due date ascending (records without one last), so overdue records come first. A vaccination is **Overdue** when its next due date is before today's clinic date (Europe/Amsterdam) and no newer record (later given date) of the same vaccine exists for that patient; vaccine names are compared case-insensitively. Due today, future and no-due-date records are not overdue. Overdue rows are shown in red with the text "Overdue", and a "<n> overdue" summary appears when n > 0. The form validates inline with the API messages; each row has a Delete button. Dates are plain `YYYY-MM-DD` calendar dates.

## Appointments page

`/appointments` shows a Monday-Saturday week (08:00-18:00, hourly rows) in clinic time (Europe/Amsterdam), with Previous week / Next week / Today buttons, a vet filter and a highlighted current-day header. Cancelled appointments are not shown. A Sunday belongs to the preceding week.

The "Book appointment" button opens a dialog with a searchable patient select, vet, date, start time, a fixed 30-minute duration (shown, not editable), reason and a "Walk-in (front desk)" checkbox. Start times are offered only at :00 and :30 (08:00-17:30). A date equal to today's clinic date is rejected inline unless "Walk-in (front desk)" is ticked; this rule is enforced in the web UI only, and the API accepts any date that passes the booking rules. Server errors such as a vet conflict (409) are shown inline and keep the dialog open; on success the dialog closes and the appointment appears in the calendar without a reload.

`/appointments/list` (the **List** link next to **Calendar**) lists all appointments by start in clinic time, including completed and cancelled ones, with Date, Time, Animal, Owner, Vet, Reason and Status columns. Filters combine (AND): search by animal or owner name (case-insensitive substring), vet, clinic-local day (with Clear day) and status (Any status, Needs attention, Scheduled, Completed, Cancelled). **Needs attention** means a scheduled appointment whose end (start + duration) has passed, the same definition as on the home page. **Clear filters** resets all of them; the filters are kept in the URL query string (`q`, `vet`, `day`, `status`), so they survive a reload.

## Cancel and reschedule

The nav bar has a "Viewing as" switch (Staff or Client, default Staff, kept in `localStorage` under `viewingAs`). Clicking an appointment block on the calendar opens a details panel with patient, vet, clinic time, reason and status, and the buttons **Cancel appointment** and **Reschedule**.

Cancel rules, measured from the start of the appointment: as Client, cancelling less than 2 hours ahead is blocked (exactly 2 hours is allowed); as Staff it is always allowed. Less than 24 hours ahead shows "A late-cancellation fee applies", needs no reason (it may be given) and records the fee; 24 hours or more ahead requires a non-blank reason. The Client/Staff difference is a UI/demo rule: the API only enforces it when the caller sends `role: "client"`.

Reschedule opens a dialog (vet, date, start time, "Walk-in (front desk)") that applies the booking rules (clinic hours, vet overlap, same-day rule in the web UI) and keeps the appointment id. Cancel and reschedule are available from the calendar only, not from the list page.

## Responsive and accessible layout

The pages are checked at laptop (1366x768) and tablet (1024x768 and 768x1024) sizes: no horizontal page scroll (wide tables scroll inside their own container), touch targets of at least 44x44 px, and the six-day calendar fits at 768 px wide. Keyboard and screen-reader support: a "Skip to main content" link, one banner/main/navigation landmark, a per-page title with focus moved to the page heading on navigation, visible focus outlines, a table caption and column scopes, calendar table roles, a polite live region for the week label, and appointment blocks named with patient, reason, vet and time (the vet id is also shown as text). `e2e/responsive.spec.ts` and `e2e/accessibility.spec.ts` check this, including axe-core (WCAG 2.0/2.1 A and AA) on every page and state.

## Home page

`/` shows today's schedule (non-cancelled appointments of the current clinic day, Europe/Amsterdam, sorted by start) with a vet filter and a summary of today's and upcoming appointments. "Needs attention" lists today's `scheduled` appointments whose end (start + duration) has passed, i.e. visits that took place but were not marked completed.

The "Reminders" card lists scheduled appointments starting within the next 48 hours, soonest first, with owner name, phone (or "No phone on file"), patient name and start time in clinic time. "Mark as called" records the call on the appointment; the row then shows "Called" with a disabled button. The state is held in the API's in-memory store, so it survives page reloads but not an API restart. With no reminders the card shows "No reminders due". A badge next to "Appointments" in the nav bar shows how many reminders have not been called yet and is hidden at zero.

## API

Seed data (5 owners, 8 patients) is loaded when the API server starts; `buildApp()` leaves the store empty for tests.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/owners` | Create an owner `{name, phone?, email?, country?}` (`name` required, `email` must be valid; `country` is an ISO 3166-1 alpha-2 code, case-insensitive, stored upper-case, default `NL`; anything else returns 400 with field `country`) |
| POST | `/api/patients` | Create a patient `{ownerId, name, species, breed?, birthDate?, weightKg?}`; species is one of dog, cat, rabbit, bird, other; unknown `ownerId` returns 404 |
| GET | `/api/patients?q=` | List patients (each with `ownerName`); `q` is a case-insensitive substring match on patient or owner name |
| GET | `/api/patients/:id` | Patient with embedded `owner`; 404 if unknown |
| PUT | `/api/patients/:id` | Update a patient (same fields and validation as POST) |
| DELETE | `/api/patients/:id` | Delete a patient (204) |
| GET | `/api/vets` | List the three vets (`vet-1`, `vet-2`, `vet-3`) |
| POST | `/api/appointments` | Create an appointment `{patientId, vetId, start, durationMinutes, reason}`; status is always `scheduled` |
| GET | `/api/appointments?from=&to=&vetId=&status=` | List appointments sorted by `start`; `from`/`to` are inclusive |
| PATCH | `/api/appointments/:id/status` | Set status `{status}` to scheduled, completed or cancelled |
| POST | `/api/appointments/:id/note` | Record a visit note `{subjective, objective, assessment, plan, weightKg?}` (201; `weightKg` is optional and must be a positive number); marks the appointment completed |
| PUT | `/api/appointments/:id/note` | Edit the visit note (same fields); sets `updatedAt`. An omitted `weightKg` keeps the stored weight; `weightKg: null` clears it |
| POST | `/api/appointments/:id/cancel` | Cancel a scheduled appointment `{role?: 'staff'\|'client', reason?}`; the notice is always measured against the server clock (any other body field is ignored). 422 `cancellation_too_late` for a client less than 2 hours before the start; 400 when `reason` is blank and the start is 24 hours or more ahead; 409 when not `scheduled`. Less than 24 hours ahead sets `lateCancellationFee: true`; the trimmed reason is stored as `cancelReason` and the time as `cancelledAt` |
| POST | `/api/appointments/:id/reschedule` | Move a scheduled appointment `{start, vetId?}` in place (same id) with the same clinic-hours (422) and vet-overlap (409, ignoring itself) rules as booking; 404 unknown appointment or vet, 409 not `scheduled` |
| GET | `/api/patients/:id/notes` | All visit notes of a patient, newest first |
| POST | `/api/patients/:id/vaccinations` | Record a vaccination `{vaccine, givenDate, nextDueDate?, vetId?, notes?}` (201, with computed `overdue`); `givenDate` is a real `YYYY-MM-DD` date not after today's clinic date, `nextDueDate` not before `givenDate`; 400 validation, 404 unknown patient |
| GET | `/api/patients/:id/vaccinations` | Vaccinations of a patient sorted by `nextDueDate` ascending (none last), then `givenDate` descending, each with an `overdue` boolean; 404 unknown patient |
| DELETE | `/api/patients/:id/vaccinations/:vaccinationId` | Delete a vaccination (204); 404 unknown patient or record |
| GET | `/api/reminders?withinHours=` | Scheduled appointments starting within the next `withinHours` hours (positive integer, default 48, max 168; measured from the request time), soonest first, each `{appointmentId, start, vetId, calledAt, patient: {id, name}, owner: {id, name, phone, email}}` (`calledAt` is an ISO timestamp or `null`); `phone`/`email` are `null` when not on file; 400 for an invalid `withinHours` |
| POST | `/api/reminders/:appointmentId/called` | Mark a reminder as called; idempotent (the first `calledAt` is kept), returns `{appointmentId, calledAt}`; 404 unknown appointment, 409 appointment not `scheduled` |

Visit notes: `{id, appointmentId, patientId, vetId, createdAt, updatedAt?, subjective, objective, assessment, plan, weightKg?}`; `patientId` and `vetId` come from the appointment. All four text fields are required, at most 4000 characters. Status codes: 400 validation, 404 unknown appointment or patient (or PUT without an existing note), 409 a second POST for the same appointment. Deleting a patient also deletes its notes and vaccinations.

Appointments: `start` is an ISO 8601 date-time that must carry `Z` or an offset (e.g. `2030-01-07T09:00:00+01:00`). Status codes: 400 validation, 404 unknown patient, vet or appointment, 422 `start` outside clinic hours (Monday-Saturday 08:00-18:00 Europe/Amsterdam; only the start is checked), 409 the vet has a non-cancelled overlapping appointment (back-to-back is allowed), or a completed appointment is set back to scheduled, or a cancelled appointment is rescheduled into an overlap.

Validation errors return 400 with `{error, field, message}`.

## Invoice

Completed appointments show an "Invoice" link (patient detail page and `/appointments/list`) that opens `/appointments/:id/invoice`; for scheduled or cancelled appointments the page only says that invoices are available for completed appointments. Staff add lines from a fixed price list (consultation 45.00, vaccination 30.00, blood test 60.00, x-ray 85.00) with a quantity. Prices are tax-inclusive: the total is the sum of quantity x unit price in EUR with two decimals and no VAT is added. The invoice shows the 21% VAT contained in the total (total x 21/121, rounded to cents) as an informational line. Invoices are computed in the browser and are not stored. The "Print" button calls the browser print dialog; a print stylesheet hides navigation and controls.
