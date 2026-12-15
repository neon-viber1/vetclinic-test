import { useParams } from 'react-router-dom';

export function PatientDetailPlaceholder() {
  const { id } = useParams();
  return (
    <section>
      <h2>Patient details (coming soon)</h2>
      <p>Patient {id}</p>
    </section>
  );
}
