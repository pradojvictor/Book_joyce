import { useEffect, useState } from 'react';
import { watchUser } from '../services/auth.js';

/** { user, loading }: loading fica true só até o Firebase dizer se há alguém logado. */
export function useAuth() {
  const [user, setUser] = useState(undefined);
  useEffect(() => watchUser(setUser), []);
  return { user: user ?? null, loading: user === undefined };
}
