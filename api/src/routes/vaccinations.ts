import type { FastifyInstance } from 'fastify';
import { isOverdue, todayClinicDate } from '../clinic.js';
import { newId, store, type Vaccination } from '../store.js';
import { validateVaccination } from '../validation.js';

const notFound = (field: string, message: string) => ({ error: 'not_found', field, message });

const withOverdue = (v: Vaccination, today: string) => ({ ...v, overdue: isOverdue(v, store.vaccinations, today) });

export function vaccinationRoutes(app: FastifyInstance) {
  app.post('/api/patients/:id/vaccinations', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!store.patients.some((p) => p.id === id)) return reply.code(404).send(notFound('id', 'patient not found'));
    const today = todayClinicDate();
    const r = validateVaccination(req.body, today);
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    const v: Vaccination = { id: newId(), patientId: id, ...r.value };
    store.vaccinations.push(v);
    return reply.code(201).send(withOverdue(v, today));
  });

  app.get('/api/patients/:id/vaccinations', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!store.patients.some((p) => p.id === id)) return reply.code(404).send(notFound('id', 'patient not found'));
    const today = todayClinicDate();
    return store.vaccinations
      .filter((v) => v.patientId === id)
      .sort((a, b) => {
        if (a.nextDueDate !== b.nextDueDate) {
          if (!a.nextDueDate) return 1;
          if (!b.nextDueDate) return -1;
          return a.nextDueDate < b.nextDueDate ? -1 : 1;
        }
        return a.givenDate < b.givenDate ? 1 : a.givenDate > b.givenDate ? -1 : 0;
      })
      .map((v) => withOverdue(v, today));
  });

  app.delete('/api/patients/:id/vaccinations/:vaccinationId', async (req, reply) => {
    const { id, vaccinationId } = req.params as { id: string; vaccinationId: string };
    if (!store.patients.some((p) => p.id === id)) return reply.code(404).send(notFound('id', 'patient not found'));
    const i = store.vaccinations.findIndex((v) => v.id === vaccinationId && v.patientId === id);
    if (i < 0) return reply.code(404).send(notFound('vaccinationId', 'vaccination not found'));
    store.vaccinations.splice(i, 1);
    return reply.code(204).send();
  });
}
