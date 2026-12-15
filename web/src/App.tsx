import { AppointmentListPage } from './AppointmentListPage';
import { DashboardPage } from './pages/DashboardPage';
import { AppointmentsPage } from './AppointmentsPage';
import { Link, Route, Routes } from 'react-router-dom';
import { PatientDetailPlaceholder } from './pages/PatientDetailPlaceholder';
import { PatientsPage } from './pages/PatientsPage';

export function App() {
  return (
    <div>
      <header>
        <h1>Paws &amp; Claws Clinic</h1>
        <nav aria-label="Main">
          <Link to="/patients">Patients</Link> <Link to="/appointments">Appointments</Link>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/patients" element={<PatientsPage />} />
          <Route path="/patients/:id" element={<PatientDetailPlaceholder />} />
          <Route path="/appointments" element={<AppointmentsPage />} />
          <Route path="/appointments/list" element={<AppointmentListPage />} />
        </Routes>
      </main>
    </div>
  );
}
