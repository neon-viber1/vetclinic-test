import type { FastifyInstance } from 'fastify';
import { newId, store } from '../store.js';
import { validatePatient } from '../validation.js';

const ownerNotFound = { error: 'not_found', field: 'ownerId', message: 'owner not found' };
const patientNotFound = { error: 'not_found', field: 'id', message: 'patient not found' };

export function patientRoutes(app: FastifyInstance) {
  app.post('/api/patients', async (req, reply) => {
    const r = validatePatient(req.body);
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    if (!store.owners.some((o) => o.id === r.value.ownerId)) return reply.code(404).send(ownerNotFound);
    const patient = { id: newId(), ...r.value, createdAt: new Date().toISOString() };
    store.patients.push(patient);
    return reply.code(201).send(patient);
  });

  app.get('/api/patients', async (req) => {
    const raw = (req.query as { q?: unknown }).q;
    const q = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    const ownerName = (ownerId: string) => store.owners.find((o) => o.id === ownerId)?.name ?? null;
    return store.patients
      .map((p) => ({ ...p, ownerName: ownerName(p.ownerId) }))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.ownerName?.toLowerCase().includes(q) ?? false));
  });

  app.get('/api/patients/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const patient = store.patients.find((p) => p.id === id);
    if (!patient) return reply.code(404).send(patientNotFound);
    const owner = store.owners.find((o) => o.id === patient.ownerId) ?? null;
    return { ...patient, owner };
  });

  app.put('/api/patients/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const patient = store.patients.find((p) => p.id === id);
    if (!patient) return reply.code(404).send(patientNotFound);
    const r = validatePatient(req.body);
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    if (!store.owners.some((o) => o.id === r.value.ownerId)) return reply.code(404).send(ownerNotFound);
    Object.assign(patient, { breed: undefined, birthDate: undefined, weightKg: undefined }, r.value);
    return patient;
  });

  app.delete('/api/patients/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const i = store.patients.findIndex((p) => p.id === id);
    if (i < 0) return reply.code(404).send(patientNotFound);
    store.patients.splice(i, 1);
    store.appointments = store.appointments.filter((a) => a.patientId !== id);
    store.notes = store.notes.filter((n) => n.patientId !== id);
    store.vaccinations = store.vaccinations.filter((v) => v.patientId !== id);
    return reply.code(204).send();
  });
}
