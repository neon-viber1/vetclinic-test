import { useEffect, useRef } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { AppointmentsPage } from './AppointmentsPage';
import { DashboardPage } from './pages/DashboardPage';
import { RegisterPatient } from './RegisterPatient';
import { PatientDetailPlaceholder } from './pages/PatientDetailPlaceholder';
import { PatientsPage } from './pages/PatientsPage';
import './styles.css';

const APP_NAME = 'Paws & Claws Clinic';

function pageName(pathname: string): string {
  if (pathname === '/patients') return 'Patients';
  if (pathname === '/patients/new') return 'Register patient';
  if (pathname.startsWith('/patients/')) return 'Patient details';
  if (pathname === '/appointments') return 'Appointments';
  return 'Home';
}

// Sets the document title on every route and moves focus to the page heading after client-side navigation.
function useRouteAnnouncement() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    document.title = `${pageName(pathname)} - ${APP_NAME}`;
    if (first.current) { first.current = false; return; }
    const heading = document.querySelector<HTMLElement>('main h2');
    if (heading) { heading.tabIndex = -1; heading.focus(); }
  }, [pathname]);
}

import { RemindersProvider, useReminders } from './reminders';

function AppointmentsLink() {
  const { notCalledCount } = useReminders();
  return (
    <NavLink to="/appointments" end>
      Appointments
      {notCalledCount > 0 && (
        <span data-testid="reminders-badge" aria-label={`${notCalledCount} reminders not yet called`} style={{ marginLeft: 6, padding: '0 6px', borderRadius: 8, background: '#c0392b', color: '#fff', fontSize: '0.8em' }}>
          {notCalledCount}
        </span>
      )}
    </NavLink>
  );
}

export function App() {
  useRouteAnnouncement();
  return (
    <RemindersProvider>
      <AppShell />
    </RemindersProvider>
  );
}

function AppShell() {
  return (
    <div>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => { e.preventDefault(); const m = document.getElementById('main'); m?.focus(); m?.scrollIntoView(); history.replaceState(null, '', '#main'); }}
      >
        Skip to main content
      </a>
      <header>
        <h1>Paws &amp; Claws Clinic</h1>
        <nav aria-label="Main">
          <NavLink to="/patients" end>Patients</NavLink> <AppointmentsLink />
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/patients" element={<PatientsPage />} />
          <Route path="/patients/new" element={<RegisterPatient />} />
          <Route path="/patients/:id" element={<PatientDetailPlaceholder />} />
          <Route path="/appointments" element={<AppointmentsPage />} />
        </Routes>
      </main>
    </div>
  );
}
