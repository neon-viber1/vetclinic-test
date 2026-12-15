import type { FastifyInstance } from 'fastify';
import { findConflict, isWithinClinicHours } from '../clinic.js';
import { APPOINTMENT_STATUSES, VETS, newId, store, type Appointment } from '../store.js';
import { CLIENT_MIN_NOTICE_HOURS, FREE_CANCELLATION_HOURS, hoursToStart } from '../cancellation.js';
import { parseIsoInstant, validateAppointment, validateStatus } from '../validation.js';

const bad = (field: string, message: string) => ({ error: 'validation_error', field, message });
const notFound = (field: string, message: string) => ({ error: 'not_found', field, message });
const conflict = (field: string, message: string) => ({ error: 'conflict', field, message });
const overlapMsg = 'vet already has an appointment overlapping this time range';

/** Booking rules shared by create and reschedule; returns an error reply spec or null. */
function checkBookingRules(vetId: string, startMs: number, durationMinutes: number, excludeId?: string) {
  if (!isWithinClinicHours(startMs)) {
    return {
      code: 422,
      body: {
        error: 'outside_clinic_hours',
        field: 'start',
        message: 'start must be Monday-Saturday between 08:00 and 18:00 Europe/Amsterdam',
      },
    };
  }
  if (findConflict(vetId, startMs, durationMinutes, excludeId)) return { code: 409, body: conflict('start', overlapMsg) };
  return null;
}

export function appointmentRoutes(app: FastifyInstance) {
  app.get('/api/vets', async () => VETS);

  app.post('/api/appointments', async (req, reply) => {
    const r = validateAppointment(req.body);
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    const v = r.value;
    if (!store.patients.some((p) => p.id === v.patientId)) {
      return reply.code(404).send(notFound('patientId', 'patient not found'));
    }
    if (!VETS.some((x) => x.id === v.vetId)) return reply.code(404).send(notFound('vetId', 'vet not found'));
    const startMs = new Date(v.start).getTime();
    const rule = checkBookingRules(v.vetId, startMs, v.durationMinutes);
    if (rule) return reply.code(rule.code).send(rule.body);
    const appt: Appointment = { id: newId(), ...v, status: 'scheduled' };
    store.appointments.push(appt);
    return reply.code(201).send(appt);
  });

  app.get('/api/appointments', async (req, reply) => {
    const q = req.query as Record<string, unknown>;
    const str = (k: string) => (typeof q[k] === 'string' && q[k] !== '' ? (q[k] as string) : undefined);
    let from: number | undefined;
    let to: number | undefined;
    if (str('from') !== undefined) {
      const t = parseIsoInstant(str('from'));
      if (t === null) return reply.code(400).send(bad('from', 'from must be an ISO 8601 date-time with a Z or UTC offset'));
      from = t;
    }
    if (str('to') !== undefined) {
      const t = parseIsoInstant(str('to'));
      if (t === null) return reply.code(400).send(bad('to', 'to must be an ISO 8601 date-time with a Z or UTC offset'));
      to = t;
    }
    const status = str('status');
    if (status !== undefined && !(APPOINTMENT_STATUSES as readonly string[]).includes(status)) {
      return reply.code(400).send(bad('status', `status must be one of ${APPOINTMENT_STATUSES.join(', ')}`));
    }
    const vetId = str('vetId');
    return store.appointments
      .filter((a) => {
        const t = new Date(a.start).getTime();
        return (
          (from === undefined || t >= from) &&
          (to === undefined || t <= to) &&
          (vetId === undefined || a.vetId === vetId) &&
          (status === undefined || a.status === status)
        );
      })
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime() || a.id.localeCompare(b.id));
  });

  app.patch('/api/appointments/:id/status', async (req, reply) => {
    const { id } = req.params as { id: string };
    const appt = store.appointments.find((a) => a.id === id);
    if (!appt) return reply.code(404).send(notFound('id', 'appointment not found'));
    const r = validateStatus(req.body);
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    if (appt.status === 'completed' && r.value === 'scheduled') {
      return reply.code(409).send(conflict('status', 'a completed appointment cannot be scheduled again'));
    }
    if (r.value === 'scheduled' && appt.status === 'cancelled') {
      if (findConflict(appt.vetId, new Date(appt.start).getTime(), appt.durationMinutes, appt.id)) {
        return reply.code(409).send(conflict('status', overlapMsg));
      }
    }
    appt.status = r.value;
    return appt;
  });

  app.post('/api/appointments/:id/cancel', async (req, reply) => {
    const { id } = req.params as { id: string };
    const appt = store.appointments.find((a) => a.id === id);
    if (!appt) return reply.code(404).send(notFound('id', 'appointment not found'));
    const body = (req.body ?? {}) as Record<string, unknown>;
    const role = body.role ?? 'staff';
    if (role !== 'staff' && role !== 'client') return reply.code(400).send(bad('role', 'role must be staff or client'));
    if (body.reason !== undefined && typeof body.reason !== 'string') return reply.code(400).send(bad('reason', 'reason must be a string'));
    let nowMs = Date.now();
    if (body.now !== undefined) {
      const t = typeof body.now === 'string' ? parseIsoInstant(body.now) : null;
      if (t === null) return reply.code(400).send(bad('now', 'now must be an ISO 8601 date-time with a Z or UTC offset'));
      nowMs = t;
    }
    if (appt.status !== 'scheduled') return reply.code(409).send(conflict('status', 'only a scheduled appointment can be cancelled'));
    const hours = hoursToStart(new Date(appt.start).getTime(), nowMs);
    if (role === 'client' && hours < CLIENT_MIN_NOTICE_HOURS) {
      return reply.code(422).send({
        error: 'cancellation_too_late',
        field: 'start',
        message: `clients cannot cancel less than ${CLIENT_MIN_NOTICE_HOURS} hours before the start`,
      });
    }
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const late = hours < FREE_CANCELLATION_HOURS;
    if (!late && !reason) return reply.code(400).send(bad('reason', `a reason is required when cancelling ${FREE_CANCELLATION_HOURS} hours or more ahead`));
    appt.status = 'cancelled';
    appt.cancelledAt = new Date(nowMs).toISOString();
    if (reason) appt.cancelReason = reason;
    if (late) appt.lateCancellationFee = true;
    return appt;
  });

  app.post('/api/appointments/:id/reschedule', async (req, reply) => {
    const { id } = req.params as { id: string };
    const appt = store.appointments.find((a) => a.id === id);
    if (!appt) return reply.code(404).send(notFound('id', 'appointment not found'));
    const body = (req.body ?? {}) as Record<string, unknown>;
    const r = validateAppointment({
      patientId: appt.patientId,
      vetId: body.vetId ?? appt.vetId,
      start: body.start,
      durationMinutes: appt.durationMinutes,
      reason: appt.reason,
    });
    if (!r.ok) return reply.code(400).send({ error: 'validation_error', ...r.error });
    if (!VETS.some((x) => x.id === r.value.vetId)) return reply.code(404).send(notFound('vetId', 'vet not found'));
    if (appt.status !== 'scheduled') return reply.code(409).send(conflict('status', 'only a scheduled appointment can be rescheduled'));
    const rule = checkBookingRules(r.value.vetId, new Date(r.value.start).getTime(), appt.durationMinutes, appt.id);
    if (rule) return reply.code(rule.code).send(rule.body);
    appt.start = r.value.start;
    appt.vetId = r.value.vetId;
    return appt;
  });
}
