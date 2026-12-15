import { AppointmentListPage } from './AppointmentListPage';
import { DashboardPage } from './pages/DashboardPage';
import { AppointmentsPage } from './AppointmentsPage';
import { Link, Route, Routes } from 'react-router-dom';
import { PatientDetailPage } from './pages/PatientDetailPage';
import { RegisterPatient } from './RegisterPatient';
import { PatientsPage } from './pages/PatientsPage';
import { InvoicePage } from './pages/InvoicePage';

import { ViewingAsProvider, ViewingAsSwitch } from './viewingAs';
import { RemindersProvider, useReminders } from './reminders';

function AppointmentsLink() {
  const { notCalledCount } = useReminders();
  return (
    <Link to="/appointments">
      Appointments
      {notCalledCount > 0 && (
        <span data-testid="reminders-badge" aria-label={`${notCalledCount} reminders not yet called`} style={{ marginLeft: 6, padding: '0 6px', borderRadius: 8, background: '#c0392b', color: '#fff', fontSize: '0.8em' }}>
          {notCalledCount}
        </span>
      )}
    </Link>
  );
}

export function App() {
  return (
    <ViewingAsProvider>
      <RemindersProvider>
        <AppShell />
      </RemindersProvider>
    </ViewingAsProvider>
  );
}

function AppShell() {
  return (
    <div>
      <header>
        <h1>Paws &amp; Claws Clinic</h1>
        <nav aria-label="Main">
          <Link to="/patients">Patients</Link> <AppointmentsLink /> <ViewingAsSwitch />
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/patients" element={<PatientsPage />} />
          <Route path="/patients/new" element={<RegisterPatient />} />
          <Route path="/patients/:id" element={<PatientDetailPage />} />
          <Route path="/appointments" element={<AppointmentsPage />} />
          <Route path="/appointments/list" element={<AppointmentListPage />} />
          <Route path="/appointments/:id/invoice" element={<InvoicePage />} />
        </Routes>
      </main>
    </div>
  );
}
