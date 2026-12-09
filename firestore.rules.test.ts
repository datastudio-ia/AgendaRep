/**
 * Unit test suite specification for firestore.rules
 * Validates Representante, GerenteDistrito, CredencialDrogueria, CustomDatabase, SyncMeta, and UserProfile rules.
 */
export interface FirestoreRuleTestCase {
  description: string;
  collection: string;
  docId: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  payload?: Record<string, unknown>;
  expectedAllow: boolean;
}

export const FIRESTORE_RULE_TEST_CASES: FirestoreRuleTestCase[] = [
  {
    description: 'Allows creating a valid Representante with matching id and required fields',
    collection: 'representantes',
    docId: 'rep-101',
    operation: 'create',
    payload: {
      id: 'rep-101',
      nombre: 'CARLOS PEREZ',
      status: 'ACTIVO',
      region: 'CAPITAL ESTE',
      unidadNegocio: 'LA SANTE',
    },
    expectedAllow: true,
  },
  {
    description: 'Denies creating a Representante with unallowed extra fields',
    collection: 'representantes',
    docId: 'rep-102',
    operation: 'create',
    payload: {
      id: 'rep-102',
      nombre: 'CARLOS PEREZ',
      status: 'ACTIVO',
      maliciousField: 'hack',
    },
    expectedAllow: false,
  },
  {
    description: 'Allows updating a CredencialDrogueria status (Activo / Desactivar)',
    collection: 'credenciales',
    docId: 'cred-1',
    operation: 'update',
    payload: {
      id: 'cred-1',
      drogueria: 'NENA',
      representante: 'MARIA GOMEZ',
      estatus: 'Desactivar',
    },
    expectedAllow: true,
  },
];
