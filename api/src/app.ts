import Fastify, { type FastifyRequest } from 'fastify';
import { ownerRoutes } from './routes/owners.js';
import { patientRoutes } from './routes/patients.js';
import { appointmentRoutes } from './routes/appointments.js';
import { reminderRoutes } from './routes/reminders.js';
import { noteRoutes } from './routes/notes.js';
import { vaccinationRoutes } from './routes/vaccinations.js';

export interface AppOptions {
  /** Current time in ms for a request; defaults to the server clock. Injected by tests only. */
  clock?: (req: FastifyRequest) => number;
}

export function buildApp(options: AppOptions = {}) {
  const app = Fastify();
  app.setErrorHandler((err: { statusCode?: number; message: string }, _req, reply) => {
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    reply.code(status).send(
      status === 400
        ? { error: 'validation_error', field: 'body', message: err.message }
        : { error: 'error', message: err.message },
    );
  });
  app.get('/api/health', async () => ({ status: 'ok' }));
  ownerRoutes(app);
  patientRoutes(app);
  appointmentRoutes(app, options.clock ?? (() => Date.now()));
  reminderRoutes(app);
  noteRoutes(app);
  vaccinationRoutes(app);
  return app;
}
