import { resetStore, store, type Owner, type Patient } from './store.js';

const SEED_CREATED_AT = new Date(Date.now() - 30 * 86_400_000).toISOString();

const owners: Owner[] = [
  { id: 'owner-1', name: 'Alice Johnson', phone: '555-0101', email: 'alice@example.com', country: 'NL' },
  { id: 'owner-2', name: 'Bob Martinez', phone: '555-0102', email: 'bob@example.com', country: 'NL' },
  { id: 'owner-3', name: 'Carol Nguyen', phone: '555-0103', email: 'carol@example.com', country: 'NL' },
  { id: 'owner-4', name: 'David Okafor', phone: '555-0104', email: 'david@example.com', country: 'NL' },
  { id: 'owner-5', name: 'Emma Schmidt', phone: '555-0105', email: 'emma@example.com', country: 'US' },
];

const patients: Patient[] = [
  { id: 'patient-1', ownerId: 'owner-1', name: 'Rex', species: 'dog', breed: 'Labrador', birthDate: '2018-03-12', weightKg: 30.5, createdAt: SEED_CREATED_AT },
  { id: 'patient-2', ownerId: 'owner-1', name: 'Misty', species: 'cat', breed: 'Siamese', birthDate: '2020-07-01', weightKg: 4.2, createdAt: SEED_CREATED_AT },
  { id: 'patient-3', ownerId: 'owner-2', name: 'Thumper', species: 'rabbit', breed: 'Holland Lop', birthDate: '2022-01-20', weightKg: 1.8, createdAt: SEED_CREATED_AT },
  { id: 'patient-4', ownerId: 'owner-3', name: 'Kiwi', species: 'bird', breed: 'Budgerigar', birthDate: '2021-05-05', weightKg: 0.04, createdAt: SEED_CREATED_AT },
  { id: 'patient-5', ownerId: 'owner-3', name: 'Bella', species: 'dog', breed: 'Beagle', birthDate: '2019-11-23', weightKg: 11.2, createdAt: SEED_CREATED_AT },
  { id: 'patient-6', ownerId: 'owner-4', name: 'Shelly', species: 'other', breed: 'Tortoise', birthDate: '2005-06-15', weightKg: 6.5, createdAt: SEED_CREATED_AT },
  { id: 'patient-7', ownerId: 'owner-5', name: 'Luna', species: 'cat', breed: 'Maine Coon', birthDate: '2017-09-30', weightKg: 6.8, createdAt: SEED_CREATED_AT },
  { id: 'patient-8', ownerId: 'owner-5', name: 'Max', species: 'dog', breed: 'Dachshund', birthDate: '2023-02-14', weightKg: 8.1, createdAt: SEED_CREATED_AT },
];

export function seedStore(): void {
  resetStore();
  store.owners.push(...owners.map((o) => ({ ...o })));
  store.patients.push(...patients.map((p) => ({ ...p })));
}
