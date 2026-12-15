import { Link, Route, Routes } from 'react-router-dom';
import { RegisterPatient } from './RegisterPatient';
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
          <Route path="/" element={<p>Welcome to Paws &amp; Claws Clinic.</p>} />
          <Route path="/patients" element={<PatientsPage />} />
          <Route path="/patients/new" element={<RegisterPatient />} />
          <Route path="/patients/:id" element={<PatientDetailPlaceholder />} />
          <Route path="/appointments" element={<h2>Appointments (coming soon)</h2>} />
        </Routes>
      </main>
    </div>
  );
}
