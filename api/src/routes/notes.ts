import type { FastifyInstance } from 'fastify';
import { newId, store, type VisitNote } from '../store.js';
import { validateNote } from '../validation.js';

const notFound = (field: string, message: string) => ({ error: 'not_found', field, message });
const conflict = (field: string, message: string) => ({ error: 'conflict', field, message });

export function noteRoutes(app: FastifyInstance) {
  app.post('/api/appointments/:id/note', async (req, reply) => {
    const { id } = req.params as { id: string };
    const appt = store.appointments.find((a) => a.id === id);
    if (!appt) return reply.code(404).send(notFound('id', 'appointment not found'));
    const r = validateNote(req.body);
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    if (store.notes.some((n) => n.appointmentId === id)) {
      return reply.code(409).send(conflict('appointmentId', 'appointment already has a note'));
    }
    const note: VisitNote = {
      id: newId(),
      appointmentId: appt.id,
      patientId: appt.patientId,
      vetId: appt.vetId,
      createdAt: new Date().toISOString(),
      ...r.value,
    };
    store.notes.push(note);
    appt.status = 'completed';
    return reply.code(201).send(note);
  });

  app.put('/api/appointments/:id/note', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!store.appointments.some((a) => a.id === id)) {
      return reply.code(404).send(notFound('id', 'appointment not found'));
    }
    const note = store.notes.find((n) => n.appointmentId === id);
    if (!note) return reply.code(404).send(notFound('id', 'note not found'));
    const r = validateNote(req.body);
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    // An omitted weightKg keeps the stored weight; an explicit null clears it.
    if ((req.body as Record<string, unknown>).weightKg === null) delete note.weightKg;
    Object.assign(note, r.value, { updatedAt: new Date().toISOString() });
    return note;
  });

  app.get('/api/patients/:id/notes', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!store.patients.some((p) => p.id === id)) {
      return reply.code(404).send(notFound('id', 'patient not found'));
    }
    return store.notes
      .filter((n) => n.patientId === id)
      .reverse()
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  });
}
