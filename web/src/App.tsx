import { AppointmentsPage } from './AppointmentsPage';
import { Link, Route, Routes } from 'react-router-dom';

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
          <Route path="/" element={<p>Welcome to Paws &amp; Claws Clinic.</p>} />
          <Route path="/patients" element={<h2>Patients (coming soon)</h2>} />
          <Route path="/appointments" element={<AppointmentsPage />} />
        </Routes>
      </main>
    </div>
  );
}
