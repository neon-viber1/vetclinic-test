import type { FastifyInstance } from 'fastify';
import { store } from '../store.js';
import { validateWithinHours } from '../validation.js';

export function reminderRoutes(app: FastifyInstance) {
  app.get('/api/reminders', async (req, reply) => {
    const q = (req.query ?? {}) as Record<string, unknown>;
    const r = validateWithinHours(q.withinHours);
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    const now = Date.now();
    const end = now + r.value * 3_600_000;
    return store.appointments
      .filter((a) => {
        const t = new Date(a.start).getTime();
        return a.status === 'scheduled' && t >= now && t <= end;
      })
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime() || a.id.localeCompare(b.id))
      .flatMap((a) => {
        const patient = store.patients.find((p) => p.id === a.patientId);
        const owner = patient && store.owners.find((o) => o.id === patient.ownerId);
        if (!patient || !owner) return [];
        return [
          {
            appointmentId: a.id,
            start: a.start,
            vetId: a.vetId,
            calledAt: a.calledAt ?? null,
            patient: { id: patient.id, name: patient.name },
            owner: { id: owner.id, name: owner.name, phone: owner.phone ?? null, email: owner.email ?? null },
          },
        ];
      });
  });

  app.post('/api/reminders/:appointmentId/called', async (req, reply) => {
    const { appointmentId } = req.params as { appointmentId: string };
    const a = store.appointments.find((x) => x.id === appointmentId);
    if (!a) return reply.code(404).send({ error: 'not_found', field: 'appointmentId', message: 'appointment not found' });
    if (a.status !== 'scheduled') {
      return reply.code(409).send({ error: 'conflict', field: 'status', message: 'only scheduled appointments can be marked as called' });
    }
    if (!a.calledAt) a.calledAt = new Date().toISOString();
    return { appointmentId: a.id, calledAt: a.calledAt };
  });
}
