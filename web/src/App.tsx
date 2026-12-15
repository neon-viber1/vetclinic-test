import { useEffect, useRef } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { AppointmentsPage } from './AppointmentsPage';
import { PatientDetailPlaceholder } from './pages/PatientDetailPlaceholder';
import { PatientsPage } from './pages/PatientsPage';
import './styles.css';

const APP_NAME = 'Paws & Claws Clinic';

function pageName(pathname: string): string {
  if (pathname === '/patients') return 'Patients';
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

export function App() {
  useRouteAnnouncement();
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
          <NavLink to="/patients" end>Patients</NavLink> <NavLink to="/appointments" end>Appointments</NavLink>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<section><h2>Home</h2><p>Welcome to Paws &amp; Claws Clinic.</p></section>} />
          <Route path="/patients" element={<PatientsPage />} />
          <Route path="/patients/:id" element={<PatientDetailPlaceholder />} />
          <Route path="/appointments" element={<AppointmentsPage />} />
        </Routes>
      </main>
    </div>
  );
}
