import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, createOwner, createPatient } from './api';
import {
  FIELD_ORDER, SPECIES, emptyValues, todayIso, validateRegistration,
  type Errors, type FieldName, type RegistrationValues,
} from './validate';

const LABELS: Record<FieldName, string> = {
  ownerName: 'Owner name', phone: 'Phone', email: 'Email', country: 'Country (ISO code, default NL)', patientName: 'Patient name',
  species: 'Species', breed: 'Breed', birthDate: 'Birth date', weightKg: 'Weight (kg)',
};
const REQUIRED: FieldName[] = ['ownerName', 'patientName', 'species'];
const OWNER_FIELD: Record<string, FieldName> = { name: 'ownerName', phone: 'phone', email: 'email', country: 'country' };
const PATIENT_FIELD: Record<string, FieldName> = {
  name: 'patientName', species: 'species', breed: 'breed', birthDate: 'birthDate', weightKg: 'weightKg',
};

const opt = (s: string) => (s.trim() === '' ? undefined : s.trim());
const ownerKey = (v: RegistrationValues) => JSON.stringify([v.ownerName.trim(), v.phone.trim(), v.email.trim(), v.country.trim().toUpperCase()]);

export function RegisterPatient() {
  const [values, setValues] = useState<RegistrationValues>(emptyValues);
  const [errors, setErrors] = useState<Errors>({});
  const [banner, setBanner] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ patient: string; owner: string } | null>(null);
  const inFlight = useRef(false);
  const createdOwner = useRef<{ id: string; key: string } | null>(null);
  const refs = useRef<Partial<Record<FieldName, HTMLElement | null>>>({});
  const confirmRef = useRef<HTMLDivElement>(null);
  const [focusField, setFocusField] = useState<FieldName | null>(null);

  useEffect(() => {
    if (focusField) { refs.current[focusField]?.focus(); setFocusField(null); }
  }, [focusField, errors]);
  useEffect(() => { if (done) confirmRef.current?.focus(); }, [done]);

  const set = (name: FieldName, value: string) => setValues((v) => ({ ...v, [name]: value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    setBanner('');
    const found = validateRegistration(values);
    setErrors(found);
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) { setFocusField(first); return; }

    inFlight.current = true;
    setSubmitting(true);
    let stage: 'owner' | 'patient' = 'owner';
    try {
      const key = ownerKey(values);
      if (!createdOwner.current || createdOwner.current.key !== key) {
        const owner = await createOwner({ name: values.ownerName.trim(), phone: opt(values.phone), email: opt(values.email), country: opt(values.country)?.toUpperCase() });
        createdOwner.current = { id: owner.id, key };
      }
      stage = 'patient';
      const w = values.weightKg.trim();
      const patient = await createPatient({
        ownerId: createdOwner.current.id,
        name: values.patientName.trim(),
        species: values.species,
        breed: opt(values.breed),
        birthDate: opt(values.birthDate),
        weightKg: w === '' ? undefined : Number(w),
      });
      setDone({ patient: patient.name, owner: values.ownerName.trim() });
    } catch (err) {
      const map = stage === 'owner' ? OWNER_FIELD : PATIENT_FIELD;
      const field = err instanceof ApiError && err.field ? map[err.field] : undefined;
      if (field && err instanceof ApiError) {
        setErrors({ [field]: err.message });
        setFocusField(field);
      } else {
        setBanner('Could not register the patient. Please try again.');
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  function reset() {
    createdOwner.current = null;
    setValues(emptyValues);
    setErrors({});
    setBanner('');
    setDone(null);
  }

  if (done) {
    return (
      <section>
        <h2>Register new patient</h2>
        <div ref={confirmRef} tabIndex={-1} role="status" className="confirmation">
          Registered {done.patient} (owner: {done.owner})
        </div>
        <p><button type="button" onClick={reset}>Register another patient</button></p>
      </section>
    );
  }

  const field = (name: FieldName) => {
    const err = errors[name];
    const id = `f-${name}`;
    const common = {
      id,
      name,
      value: values[name],
      ref: (el: HTMLElement | null) => { refs.current[name] = el; },
      'aria-required': REQUIRED.includes(name) || undefined,
      'aria-invalid': err ? true : undefined,
      'aria-describedby': err ? `${id}-error` : undefined,
    };
    const onChange = (e: { target: { value: string } }) => set(name, e.target.value);
    let control;
    if (name === 'species') {
      control = (
        <select {...common} ref={common.ref as (el: HTMLSelectElement | null) => void} onChange={onChange}>
          <option value="">Select species</option>
          {SPECIES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      );
    } else {
      const type = name === 'email' ? 'email' : name === 'birthDate' ? 'date' : name === 'weightKg' ? 'number' : 'text';
      const extra = name === 'country' ? { placeholder: 'NL', maxLength: 2 } : name === 'birthDate' ? { max: todayIso() } : name === 'weightKg' ? { step: 'any' } : {};
      control = (
        <input {...common} ref={common.ref as (el: HTMLInputElement | null) => void} type={type} {...extra} onChange={onChange} />
      );
    }
    return (
      <div className="field" key={name}>
        <label htmlFor={id}>{LABELS[name]}</label>
        {control}
        {err && <p id={`${id}-error`} className="error">{err}</p>}
      </div>
    );
  };

  return (
    <section>
      <h2>Register new patient</h2>
      <form onSubmit={onSubmit} noValidate aria-label="Register new patient">
        {banner && <p role="alert" className="error">{banner}</p>}
        <fieldset><legend>Owner</legend>{(['ownerName', 'phone', 'email'] as FieldName[]).map(field)}</fieldset>
        <fieldset><legend>Patient</legend>
          {(['patientName', 'species', 'breed', 'birthDate', 'weightKg'] as FieldName[]).map(field)}
        </fieldset>
        <fieldset><legend>Owner country</legend>{field('country')}</fieldset>
        <button type="submit" disabled={submitting}>Register patient</button>{' '}
        <Link to="/patients">Cancel</Link>
      </form>
    </section>
  );
}
