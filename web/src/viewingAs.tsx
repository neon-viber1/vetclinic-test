import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Role } from './cancelPolicy';

export const VIEWING_AS_KEY = 'viewingAs';

export function readRole(): Role {
  try {
    return localStorage.getItem(VIEWING_AS_KEY) === 'client' ? 'client' : 'staff';
  } catch {
    return 'staff';
  }
}

const Ctx = createContext<{ role: Role; setRole: (r: Role) => void }>({ role: 'staff', setRole: () => {} });

export function ViewingAsProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role>(readRole);
  useEffect(() => {
    try { localStorage.setItem(VIEWING_AS_KEY, role); } catch { /* storage unavailable */ }
  }, [role]);
  return <Ctx.Provider value={{ role, setRole }}>{children}</Ctx.Provider>;
}

export const useViewingAs = () => useContext(Ctx);

export function ViewingAsSwitch() {
  const { role, setRole } = useViewingAs();
  return (
    <label className="viewing-as">Viewing as{' '}
      <select data-testid="viewing-as" value={role} onChange={(e) => setRole(e.target.value as Role)}>
        <option value="staff">Staff</option>
        <option value="client">Client</option>
      </select>
    </label>
  );
}
