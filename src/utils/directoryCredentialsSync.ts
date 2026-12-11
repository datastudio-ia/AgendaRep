import {
  Representante,
  GerenteDistrito,
  CredencialDrogueria,
} from '../types/contact';

export interface LinkedDirectoryContact {
  type: 'rep' | 'gd';
  contact: Representante | GerenteDistrito;
}

export const normalizeCedula = (cedula?: string): string => {
  return String(cedula || '').replace(/\D/g, '');
};

export const normalizePersonName = (name?: string): string => {
  return String(name || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

export const cleanRegionName = (rawRegion?: string): string => {
  return String(rawRegion || '')
    .replace(/^\d+\s*-\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
};

export const normalizeCredencialStatus = (raw?: string): 'Activo' | 'Desactivado' => {
  const s = String(raw || '').trim().toUpperCase();
  if (!s || s === 'ACTIVO') return 'Activo';
  return 'Desactivado';
};

/**
 * Finds the matching directory contact (Representante or Gerente/Coordinador)
 * for a given drugstore credential using contactId, cedula, or normalized name.
 */
export const findDirectoryContactForCred = (
  cred: CredencialDrogueria,
  reps: Representante[],
  gds: GerenteDistrito[]
): LinkedDirectoryContact | null => {
  if (!cred) return null;

  // 1. Direct ID match when explicitly linked
  if (cred.contactId) {
    if (cred.contactType === 'rep') {
      const r = reps.find((x) => x.id === cred.contactId);
      if (r) return { type: 'rep', contact: r };
    } else if (cred.contactType === 'gd') {
      const g = gds.find((x) => x.id === cred.contactId);
      if (g) return { type: 'gd', contact: g };
    } else {
      const r = reps.find((x) => x.id === cred.contactId);
      if (r) return { type: 'rep', contact: r };
      const g = gds.find((x) => x.id === cred.contactId);
      if (g) return { type: 'gd', contact: g };
    }
  }

  const credCed = normalizeCedula(cred.cedula);
  const credName = normalizePersonName(cred.representante);

  // 2. Match against Representantes
  const matchedRep = reps.find((r) => {
    const rName = normalizePersonName(r.nombre);
    if (rName.includes('VACANTE') && !credName.includes('VACANTE')) return false;
    const rCed = normalizeCedula(r.cedula);
    return (Boolean(credCed) && rCed === credCed) || (Boolean(credName) && rName === credName);
  });
  if (matchedRep) return { type: 'rep', contact: matchedRep };

  // 3. Match against Gerentes / Coordinadores
  const matchedGd = gds.find((g) => {
    const gName = normalizePersonName(g.nombre);
    if (gName.includes('VACANTE') && !credName.includes('VACANTE')) return false;
    const gCed = normalizeCedula(g.cedula);
    return (Boolean(credCed) && gCed === credCed) || (Boolean(credName) && gName === credName);
  });
  if (matchedGd) return { type: 'gd', contact: matchedGd };

  return null;
};

/**
 * Checks whether a given drugstore credential belongs to a specific Directory contact.
 */
export const doesCredMatchContact = (
  cred: CredencialDrogueria,
  contact: Representante | GerenteDistrito,
  isRep: boolean
): boolean => {
  const contactName = normalizePersonName(contact.nombre);
  const credName = normalizePersonName(cred.representante);

  if (contactName.includes('VACANTE') && !credName.includes('VACANTE')) {
    return false;
  }

  if (cred.contactId && cred.contactId === contact.id) {
    if (!cred.contactType || (isRep && cred.contactType === 'rep') || (!isRep && cred.contactType === 'gd')) {
      return true;
    }
  }

  const contactCed = normalizeCedula(contact.cedula);
  const credCed = normalizeCedula(cred.cedula);
  if (contactCed && credCed && contactCed === credCed) {
    return true;
  }

  if (contactName && credName && contactName === credName) {
    return true;
  }

  return false;
};

/**
 * Returns all drugstore credentials belonging to a given directory contact.
 */
export const getCredentialsForContact = (
  contact: Representante | GerenteDistrito | null,
  isRep: boolean,
  credenciales: CredencialDrogueria[]
): CredencialDrogueria[] => {
  if (!contact) return [];
  return credenciales.filter((cred) => doesCredMatchContact(cred, contact, isRep));
};

/**
 * Dynamically unifies credentials with the live Directory records (Representantes + GDs).
 * Keeps login credentials (usuario, password, portalUrl) untouched while keeping
 * contact metadata (representante, cedula, correo, region, contactId, contactType) synchronized.
 */
export const unifyCredentialsWithDirectory = (
  credenciales: CredencialDrogueria[],
  reps: Representante[],
  gds: GerenteDistrito[]
): CredencialDrogueria[] => {
  return credenciales.map((cred) => {
    const match = findDirectoryContactForCred(cred, reps, gds);
    const normalizedStatus = normalizeCredencialStatus(cred.estatus);

    if (!match) {
      return {
        ...cred,
        estatus: normalizedStatus,
        contactType: 'external',
        contactId: undefined,
      };
    }

    const { type, contact } = match;
    return {
      ...cred,
      representante: contact.nombre?.trim() || cred.representante,
      cedula: contact.cedula && contact.cedula !== 'N/A' ? contact.cedula.trim() : cred.cedula,
      correo: contact.correo && contact.correo !== 'N/A' ? contact.correo.trim() : cred.correo,
      region: contact.region ? cleanRegionName(contact.region) : cleanRegionName(cred.region),
      estatus: normalizedStatus,
      contactId: contact.id,
      contactType: type,
    };
  });
};

/**
 * Propagates a contact edit or status change from the Directory into all matching
 * drugstore credentials, returning both the full updated list and the affected subset
 * so they can be synced to Google Sheets if linked.
 */
export const propagateContactUpdateToCredentials = (
  credenciales: CredencialDrogueria[],
  updatedContact: Representante | GerenteDistrito,
  originalContact: Representante | GerenteDistrito | undefined,
  isRep: boolean,
  syncStatus: boolean = false
): { updatedCreds: CredencialDrogueria[]; affectedCreds: CredencialDrogueria[] } => {
  const affectedCreds: CredencialDrogueria[] = [];
  const nextCredStatus: 'Activo' | 'Desactivado' =
    (updatedContact.status || 'ACTIVO').toUpperCase() === 'ACTIVO' ? 'Activo' : 'Desactivado';

  const updatedCreds = credenciales.map((cred) => {
    const matchesUpdated = doesCredMatchContact(cred, updatedContact, isRep);
    const matchesOriginal = originalContact
      ? doesCredMatchContact(cred, originalContact, isRep)
      : false;

    if (!matchesUpdated && !matchesOriginal) {
      return cred;
    }

    const nextCred: CredencialDrogueria = {
      ...cred,
      representante: updatedContact.nombre?.trim() || cred.representante,
      cedula:
        updatedContact.cedula && updatedContact.cedula !== 'N/A'
          ? updatedContact.cedula.trim()
          : cred.cedula,
      correo:
        updatedContact.correo && updatedContact.correo !== 'N/A'
          ? updatedContact.correo.trim()
          : cred.correo,
      region: updatedContact.region
        ? cleanRegionName(updatedContact.region)
        : cleanRegionName(cred.region),
      estatus: syncStatus ? nextCredStatus : normalizeCredencialStatus(cred.estatus),
      contactId: updatedContact.id,
      contactType: isRep ? 'rep' : 'gd',
    };

    const hasChanged =
      nextCred.representante !== cred.representante ||
      nextCred.cedula !== cred.cedula ||
      nextCred.correo !== cred.correo ||
      nextCred.region !== cred.region ||
      nextCred.estatus !== cred.estatus ||
      nextCred.contactId !== cred.contactId ||
      nextCred.contactType !== cred.contactType;

    if (hasChanged) {
      affectedCreds.push(nextCred);
      return nextCred;
    }
    return cred;
  });

  return { updatedCreds, affectedCreds };
};
