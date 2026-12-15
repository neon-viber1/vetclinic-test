import type { FastifyInstance } from 'fastify';
import { newId, store } from '../store.js';
import { validateOwner } from '../validation.js';

export function ownerRoutes(app: FastifyInstance) {
  app.post('/api/owners', async (req, reply) => {
    const r = validateOwner(req.body);
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    const owner = { id: newId(), ...r.value };
    store.owners.push(owner);
    return reply.code(201).send(owner);
  });
}
