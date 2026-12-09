import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseFirestore } from './firebaseAuth';
import {
  Representante,
  GerenteDistrito,
  CredencialDrogueria,
  CustomDatabase,
} from '../types/contact';
import {
  getLocalRepMutations,
  getLocalGdMutations,
  getLocalCredMutations,
  clearLocalMutationsForCategory,
} from './sheetsService';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const auth = getFirebaseAuth();
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const COLLECTIONS = {
  REPRESENTANTES: 'representantes',
  GERENTES: 'gerentes',
  CREDENCIALES: 'credenciales',
  CUSTOM_DATABASES: 'custom_databases',
  SYNC_META: 'sync_meta',
} as const;

const SYNC_META_DOC_ID = 'directory_state';
const SEED_SCHEMA_VERSION = 'firestore_v1_calox';

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    const db = getFirebaseFirestore();
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Client is offline.');
    }
    return false;
  }
}

function clampString(val: unknown, maxLen: number, fallback: string = ''): string {
  const str = typeof val === 'string' ? val.trim() : val != null ? String(val).trim() : fallback;
  return str.slice(0, maxLen);
}

export function sanitizeRepresentanteForFirestore(rep: Representante): Record<string, unknown> {
  const id = clampString(rep.id, 120, `rep_${Date.now()}`);
  const nombre = clampString(rep.nombre, 200, 'SIN NOMBRE') || 'SIN NOMBRE';
  const status = clampString(rep.status, 40, 'ACTIVO') || 'ACTIVO';

  const payload: Record<string, unknown> = {
    id,
    status,
    num: clampString(rep.num, 40),
    cedula: clampString(rep.cedula, 40),
    nombre,
    ciudad: clampString(rep.ciudad, 120),
    estado: clampString(rep.estado, 120),
    region: clampString(rep.region, 120),
    unidadNegocio: clampString(rep.unidadNegocio, 120),
    codigoSector: clampString(rep.codigoSector, 80),
    secuencia: clampString(rep.secuencia, 80),
    gerenteDistrito: clampString(rep.gerenteDistrito, 200),
    fechaIngreso: clampString(rep.fechaIngreso, 40),
    telefono: clampString(rep.telefono, 80),
    correo: clampString(rep.correo, 180),
    updatedAt: new Date().toISOString(),
  };

  if (rep.tipoRepresentante) {
    payload.tipoRepresentante = clampString(rep.tipoRepresentante, 40);
  }

  return payload;
}

export function sanitizeGerenteForFirestore(gd: GerenteDistrito): Record<string, unknown> {
  const id = clampString(gd.id, 120, `gd_${Date.now()}`);
  const nombre = clampString(gd.nombre, 200, 'SIN NOMBRE') || 'SIN NOMBRE';
  const cargo = clampString(gd.cargo, 150, 'GERENTE DE DISTRITO') || 'GERENTE DE DISTRITO';

  return {
    id,
    status: clampString(gd.status, 40, 'ACTIVO') || 'ACTIVO',
    cedula: clampString(gd.cedula, 40),
    nombre,
    cargo,
    region: clampString(gd.region, 120),
    codigoSector: clampString(gd.codigoSector, 80),
    supervisor: clampString(gd.supervisor, 200),
    fechaIngreso: clampString(gd.fechaIngreso, 40),
    telefono: clampString(gd.telefono, 80),
    correo: clampString(gd.correo, 180),
    ciudad: clampString(gd.ciudad, 120),
    estado: clampString(gd.estado, 120),
    updatedAt: new Date().toISOString(),
  };
}

export function sanitizeCredencialForFirestore(cred: CredencialDrogueria): Record<string, unknown> {
  const id = clampString(cred.id, 120, `cred_${Date.now()}`);
  const drogueria = clampString(cred.drogueria, 150, 'DROGUERIA') || 'DROGUERIA';
  const representante = clampString(cred.representante, 200, 'REPRESENTANTE') || 'REPRESENTANTE';
  const estatus = clampString(cred.estatus, 40, 'Activo') || 'Activo';

  return {
    id,
    drogueria,
    representante,
    cedula: clampString(cred.cedula, 40),
    correo: clampString(cred.correo, 180),
    cargo: clampString(cred.cargo, 120),
    region: clampString(cred.region, 120),
    usuario: clampString(cred.usuario, 150),
    password: clampString(cred.password, 150),
    portalUrl: clampString(cred.portalUrl, 500),
    estatus,
    updatedAt: new Date().toISOString(),
  };
}

export function sanitizeCustomDatabaseForFirestore(customDb: CustomDatabase): Record<string, unknown> {
  const id = clampString(customDb.id, 120, `custom_${Date.now()}`);
  const name = clampString(customDb.name, 150, 'Base de Datos') || 'Base de Datos';
  const sourceType =
    customDb.sourceType === 'google_sheets' ||
    customDb.sourceType === 'csv' ||
    customDb.sourceType === 'local'
      ? customDb.sourceType
      : 'local';

  const headers = Array.isArray(customDb.headers)
    ? customDb.headers.slice(0, 100).map((h) => clampString(h, 120))
    : [];
  const rowsJson = JSON.stringify(customDb.rows || []).slice(0, 890000);
  const totalRows =
    typeof customDb.totalRows === 'number'
      ? Math.max(0, Math.min(50000, Math.floor(customDb.totalRows)))
      : Array.isArray(customDb.rows)
      ? customDb.rows.length
      : 0;

  const payload: Record<string, unknown> = {
    id,
    name,
    sourceType,
    headers,
    rowsJson,
    totalRows,
    createdAt: clampString(customDb.createdAt, 60, new Date().toISOString()),
    updatedAt: new Date().toISOString(),
  };

  if (customDb.description) payload.description = clampString(customDb.description, 300);
  if (customDb.sourceUrl) payload.sourceUrl = clampString(customDb.sourceUrl, 500);
  if (customDb.spreadsheetId) payload.spreadsheetId = clampString(customDb.spreadsheetId, 200);
  if (customDb.sheetTabName) payload.sheetTabName = clampString(customDb.sheetTabName, 120);
  if (customDb.lastSyncedAt) payload.lastSyncedAt = clampString(customDb.lastSyncedAt, 60);

  return payload;
}

export function deserializeCustomDatabaseFromFirestore(data: Record<string, any>): CustomDatabase {
  let parsedRows: Record<string, string>[] = [];
  if (typeof data.rowsJson === 'string' && data.rowsJson) {
    try {
      const parsed = JSON.parse(data.rowsJson);
      if (Array.isArray(parsed)) parsedRows = parsed;
    } catch (e) {
      console.warn('Error parsing custom database rowsJson:', e);
    }
  } else if (Array.isArray(data.rows)) {
    parsedRows = data.rows;
  }

  return {
    id: String(data.id || ''),
    name: String(data.name || 'Base de Datos'),
    description: data.description ? String(data.description) : undefined,
    sourceType: data.sourceType || 'local',
    sourceUrl: data.sourceUrl ? String(data.sourceUrl) : undefined,
    spreadsheetId: data.spreadsheetId ? String(data.spreadsheetId) : undefined,
    sheetTabName: data.sheetTabName ? String(data.sheetTabName) : undefined,
    headers: Array.isArray(data.headers) ? data.headers.map(String) : [],
    rows: parsedRows,
    totalRows: typeof data.totalRows === 'number' ? data.totalRows : parsedRows.length,
    createdAt: String(data.createdAt || new Date().toISOString()),
    lastSyncedAt: data.lastSyncedAt ? String(data.lastSyncedAt) : undefined,
  };
}

// ============================================================================
// CRUD Operations for Representantes
// ============================================================================
export async function saveRepToFirestore(rep: Representante): Promise<void> {
  const db = getFirebaseFirestore();
  const payload = sanitizeRepresentanteForFirestore(rep);
  const docId = String(payload.id);
  const path = `${COLLECTIONS.REPRESENTANTES}/${docId}`;
  try {
    await setDoc(doc(db, COLLECTIONS.REPRESENTANTES, docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function batchSaveRepsToFirestore(reps: Representante[]): Promise<void> {
  if (reps.length === 0) return;
  const db = getFirebaseFirestore();
  const CHUNK_SIZE = 400;
  for (let i = 0; i < reps.length; i += CHUNK_SIZE) {
    const chunk = reps.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const rep of chunk) {
      const payload = sanitizeRepresentanteForFirestore(rep);
      batch.set(doc(db, COLLECTIONS.REPRESENTANTES, String(payload.id)), payload);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.REPRESENTANTES);
    }
  }
}

export async function deleteRepFromFirestore(repId: string): Promise<void> {
  const db = getFirebaseFirestore();
  const path = `${COLLECTIONS.REPRESENTANTES}/${repId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.REPRESENTANTES, repId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// CRUD Operations for Gerentes de Distrito & Coordinadores
// ============================================================================
export async function saveGdToFirestore(gd: GerenteDistrito): Promise<void> {
  const db = getFirebaseFirestore();
  const payload = sanitizeGerenteForFirestore(gd);
  const docId = String(payload.id);
  const path = `${COLLECTIONS.GERENTES}/${docId}`;
  try {
    await setDoc(doc(db, COLLECTIONS.GERENTES, docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function batchSaveGdsToFirestore(gds: GerenteDistrito[]): Promise<void> {
  if (gds.length === 0) return;
  const db = getFirebaseFirestore();
  const batch = writeBatch(db);
  for (const gd of gds) {
    const payload = sanitizeGerenteForFirestore(gd);
    batch.set(doc(db, COLLECTIONS.GERENTES, String(payload.id)), payload);
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.GERENTES);
  }
}

export async function deleteGdFromFirestore(gdId: string): Promise<void> {
  const db = getFirebaseFirestore();
  const path = `${COLLECTIONS.GERENTES}/${gdId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.GERENTES, gdId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// CRUD Operations for Credenciales de Droguerías
// ============================================================================
export async function saveCredencialToFirestore(cred: CredencialDrogueria): Promise<void> {
  const db = getFirebaseFirestore();
  const payload = sanitizeCredencialForFirestore(cred);
  const docId = String(payload.id);
  const path = `${COLLECTIONS.CREDENCIALES}/${docId}`;
  try {
    await setDoc(doc(db, COLLECTIONS.CREDENCIALES, docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function batchSaveCredencialesToFirestore(creds: CredencialDrogueria[]): Promise<void> {
  if (creds.length === 0) return;
  const db = getFirebaseFirestore();
  const CHUNK_SIZE = 400;
  for (let i = 0; i < creds.length; i += CHUNK_SIZE) {
    const chunk = creds.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const cred of chunk) {
      const payload = sanitizeCredencialForFirestore(cred);
      batch.set(doc(db, COLLECTIONS.CREDENCIALES, String(payload.id)), payload);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.CREDENCIALES);
    }
  }
}

export async function deleteCredencialFromFirestore(credId: string): Promise<void> {
  const db = getFirebaseFirestore();
  const path = `${COLLECTIONS.CREDENCIALES}/${credId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.CREDENCIALES, credId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// CRUD Operations for Custom Databases
// ============================================================================
export async function saveCustomDatabaseToFirestore(customDb: CustomDatabase): Promise<void> {
  const db = getFirebaseFirestore();
  const payload = sanitizeCustomDatabaseForFirestore(customDb);
  const docId = String(payload.id);
  const path = `${COLLECTIONS.CUSTOM_DATABASES}/${docId}`;
  try {
    await setDoc(doc(db, COLLECTIONS.CUSTOM_DATABASES, docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCustomDatabaseFromFirestore(dbId: string): Promise<void> {
  const db = getFirebaseFirestore();
  const path = `${COLLECTIONS.CUSTOM_DATABASES}/${dbId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.CUSTOM_DATABASES, dbId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Seed & Replay Pending Local Mutations into Firestore
// ============================================================================
export async function seedAllCollectionsToFirestore(
  reps: Representante[],
  gds: GerenteDistrito[],
  credenciales: CredencialDrogueria[],
  customDbs: CustomDatabase[] = []
): Promise<void> {
  const db = getFirebaseFirestore();

  await batchSaveRepsToFirestore(reps);
  await batchSaveGdsToFirestore(gds);
  await batchSaveCredencialesToFirestore(credenciales);

  for (const customDb of customDbs) {
    await saveCustomDatabaseToFirestore(customDb);
  }

  const metaPayload = {
    id: SYNC_META_DOC_ID,
    seededVersion: SEED_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    totalReps: reps.length,
    totalGds: gds.length,
    totalCreds: credenciales.length,
  };

  try {
    await setDoc(doc(db, COLLECTIONS.SYNC_META, SYNC_META_DOC_ID), metaPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SYNC_META}/${SYNC_META_DOC_ID}`);
  }
}

/**
 * Replays any pending local mutations (from localStorage before Firestore was connected)
 * so changes made earlier by the user are persisted in Firestore.
 */
async function replayPendingLocalMutationsToFirestore(): Promise<void> {
  let replayedAny = false;

  const repMutations = Object.values(getLocalRepMutations()).filter((m) => !m.syncedRemotely);
  for (const mut of repMutations) {
    if (mut.action === 'delete' && mut.rep?.id) {
      await deleteRepFromFirestore(mut.rep.id);
    } else if (mut.rep) {
      await saveRepToFirestore(mut.rep);
    }
    replayedAny = true;
  }
  if (repMutations.length > 0) {
    clearLocalMutationsForCategory('reps');
  }

  const gdMutations = Object.values(getLocalGdMutations()).filter((m) => !m.syncedRemotely);
  for (const mut of gdMutations) {
    if (mut.action === 'delete' && mut.gd?.id) {
      await deleteGdFromFirestore(mut.gd.id);
    } else if (mut.gd) {
      await saveGdToFirestore(mut.gd);
    }
    replayedAny = true;
  }
  if (gdMutations.length > 0) {
    clearLocalMutationsForCategory('gds');
  }

  const credMutations = Object.values(getLocalCredMutations()).filter((m) => !m.syncedRemotely);
  for (const mut of credMutations) {
    if (mut.action === 'delete' && mut.cred?.id) {
      await deleteCredencialFromFirestore(mut.cred.id);
    } else if (mut.cred) {
      await saveCredencialToFirestore(mut.cred);
    }
    replayedAny = true;
  }
  if (credMutations.length > 0) {
    clearLocalMutationsForCategory('creds');
  }

  if (replayedAny) {
    console.info('Cambios locales pendientes sincronizados automáticamente con Firebase Firestore.');
  }
}

export interface FirestoreSyncCallbacks {
  onRepsSnapshot: (reps: Representante[]) => void;
  onGdsSnapshot: (gds: GerenteDistrito[]) => void;
  onCredencialesSnapshot: (creds: CredencialDrogueria[]) => void;
  onCustomDatabasesSnapshot: (dbs: CustomDatabase[]) => void;
  onConnectionStatusChange?: (connected: boolean) => void;
}

/**
 * Initializes Firestore real-time directory synchronization:
 * 1. Verifies connection with testFirestoreConnection().
 * 2. Seeds Firestore with initial data if the cloud database has not been seeded yet.
 * 3. Replays any pending local mutations from localStorage to Firestore.
 * 4. Subscribes with onSnapshot to representantes, gerentes, credenciales, and custom_databases.
 */
export async function initFirestoreDirectorySync(
  initialReps: Representante[],
  initialGds: GerenteDistrito[],
  initialCredenciales: CredencialDrogueria[],
  initialCustomDbs: CustomDatabase[],
  callbacks: FirestoreSyncCallbacks
): Promise<Unsubscribe> {
  const db = getFirebaseFirestore();
  const unsubscribes: Unsubscribe[] = [];

  await testFirestoreConnection();

  try {
    const metaRef = doc(db, COLLECTIONS.SYNC_META, SYNC_META_DOC_ID);
    const metaSnap = await getDoc(metaRef);

    if (!metaSnap.exists()) {
      // Check if representantes collection is empty
      const repsSnap = await getDocs(collection(db, COLLECTIONS.REPRESENTANTES));
      if (repsSnap.empty) {
        await seedAllCollectionsToFirestore(
          initialReps,
          initialGds,
          initialCredenciales,
          initialCustomDbs
        );
        clearLocalMutationsForCategory('reps');
        clearLocalMutationsForCategory('gds');
        clearLocalMutationsForCategory('creds');
      } else {
        await replayPendingLocalMutationsToFirestore();
      }
    } else {
      await replayPendingLocalMutationsToFirestore();
    }
    callbacks.onConnectionStatusChange?.(true);
  } catch (err) {
    console.warn('Error verificando semilla inicial de Firestore:', err);
  }

  // 1. Real-time subscription: Representantes
  const unsubReps = onSnapshot(
    collection(db, COLLECTIONS.REPRESENTANTES),
    (snapshot) => {
      if (!snapshot.empty) {
        const items: Representante[] = [];
        snapshot.forEach((docSnap) => {
          items.push(docSnap.data() as Representante);
        });
        callbacks.onRepsSnapshot(items);
        callbacks.onConnectionStatusChange?.(true);
      }
    },
    (error) => {
      console.error('Error en suscripción Firestore (representantes):', error);
      callbacks.onConnectionStatusChange?.(false);
    }
  );
  unsubscribes.push(unsubReps);

  // 2. Real-time subscription: Gerentes de Distrito & Coordinadores
  const unsubGds = onSnapshot(
    collection(db, COLLECTIONS.GERENTES),
    (snapshot) => {
      if (!snapshot.empty) {
        const items: GerenteDistrito[] = [];
        snapshot.forEach((docSnap) => {
          items.push(docSnap.data() as GerenteDistrito);
        });
        callbacks.onGdsSnapshot(items);
      }
    },
    (error) => {
      console.error('Error en suscripción Firestore (gerentes):', error);
    }
  );
  unsubscribes.push(unsubGds);

  // 3. Real-time subscription: Credenciales de Droguerías
  const unsubCreds = onSnapshot(
    collection(db, COLLECTIONS.CREDENCIALES),
    (snapshot) => {
      if (!snapshot.empty) {
        const items: CredencialDrogueria[] = [];
        snapshot.forEach((docSnap) => {
          items.push(docSnap.data() as CredencialDrogueria);
        });
        callbacks.onCredencialesSnapshot(items);
      }
    },
    (error) => {
      console.error('Error en suscripción Firestore (credenciales):', error);
    }
  );
  unsubscribes.push(unsubCreds);

  // 4. Real-time subscription: Custom Databases
  const unsubCustomDbs = onSnapshot(
    collection(db, COLLECTIONS.CUSTOM_DATABASES),
    (snapshot) => {
      const items: CustomDatabase[] = [];
      snapshot.forEach((docSnap) => {
        items.push(deserializeCustomDatabaseFromFirestore(docSnap.data()));
      });
      callbacks.onCustomDatabasesSnapshot(items);
    },
    (error) => {
      console.error('Error en suscripción Firestore (custom_databases):', error);
    }
  );
  unsubscribes.push(unsubCustomDbs);

  return () => {
    unsubscribes.forEach((unsub) => unsub());
  };
}
