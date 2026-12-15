import { NavLink } from 'react-router-dom';

export function AppointmentsTabs() {
  return (
    <nav aria-label="Appointments views" className="appt-tabs">
      <NavLink to="/appointments" end>Calendar</NavLink>
      <NavLink to="/appointments/list">List</NavLink>
    </nav>
  );
}
