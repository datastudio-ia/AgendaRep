import { Representante, GerenteDistrito, CredencialDrogueria, isRepComercial } from '../types/contact';
import { getAccessToken } from './firebaseAuth';
import { getMappedUnit } from '../App';
import { getStandardRegion } from '../utils/excelExport';

export interface ExportSheetsResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
}

export interface LinkedSpreadsheetInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetTabName?: string;
  lastSyncedAt?: string;
}

export const CANONICAL_DATABASE_TITLE = 'Directorio de Representantes';
export const CANONICAL_SHEET_KEY = 'calox_canonical_linked_sheet_v1';
const LINKED_SHEET_KEY = 'calox_linked_sheet_v1';

export const isValidAppsScriptUrl = (url: string | null | undefined): boolean => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec(\?.*)?$/i.test(trimmed) ||
    /^https:\/\/script\.googleusercontent\.com\/macros\/echo/i.test(trimmed) ||
    /^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\/[a-zA-Z0-9_-]+\/exec(\?.*)?$/i.test(trimmed)
  );
};

export const isValidSpreadsheetId = (id: string | null | undefined): boolean => {
  if (!id || typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (isValidAppsScriptUrl(trimmed)) return true;
  return /^[a-zA-Z0-9-_]{20,}$/.test(trimmed);
};

const isHtmlResponse = (text: string): boolean => {
  const lower = (text || '').trim().toLowerCase();
  return (
    lower.startsWith('<!doctype') ||
    lower.startsWith('<html') ||
    lower.includes('<head>') ||
    lower.includes('<body') ||
    lower.includes('accounts.google.com')
  );
};

export const getDefaultSpreadsheetIdFromEnv = (): string => {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    const raw =
      import.meta.env.VITE_GOOGLE_SHEETS_ID ||
      import.meta.env.VITE_SPREADSHEET_ID ||
      '';
    if (raw && String(raw).trim()) {
      const extracted = extractSpreadsheetId(String(raw).trim());
      if (isValidSpreadsheetId(extracted)) {
        return extracted;
      }
    }
  }
  return '';
};

export const getGoogleSheetsScriptUrl = (): string => {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem('calox_google_sheets_script_url');
    if (saved && saved.trim()) {
      if (isValidAppsScriptUrl(saved)) {
        return saved.trim();
      }
      // Auto-clean corrupted or placeholder values from localStorage
      try {
        localStorage.removeItem('calox_google_sheets_script_url');
      } catch {}
    }
  }
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    const envUrl =
      import.meta.env.VITE_GOOGLE_SHEETS_SCRIPT_URL ||
      import.meta.env.VITE_GOOGLE_APPS_SCRIPT_URL;
    if (envUrl && isValidAppsScriptUrl(String(envUrl))) {
      return String(envUrl).trim();
    }
  }
  return '';
};

export const GOOGLE_SHEETS_SCRIPT_URL = getGoogleSheetsScriptUrl();

export const setGoogleSheetsScriptUrl = (url: string): void => {
  if (typeof localStorage !== 'undefined') {
    const trimmed = (url || '').trim();
    if (trimmed && isValidAppsScriptUrl(trimmed)) {
      localStorage.setItem('calox_google_sheets_script_url', trimmed);
    } else {
      localStorage.removeItem('calox_google_sheets_script_url');
    }
  }
};

const LOCAL_REP_MUTATIONS_KEY = 'calox_local_rep_mutations_v1';

export interface LocalRepMutation {
  rep: Representante;
  originalCedula?: string;
  originalNombre?: string;
  action: 'update' | 'create' | 'delete';
  updatedAt: number;
  syncedRemotely: boolean;
}

export const getLocalRepMutations = (): Record<string, LocalRepMutation> => {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_REP_MUTATIONS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch (e) {
    console.warn('Error reading local rep mutations:', e);
    return {};
  }
};

export const saveLocalRepMutation = (
  rep: Representante,
  action: 'update' | 'create' | 'delete',
  originalRep?: Representante,
  syncedRemotely: boolean = false
): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = getLocalRepMutations();
    const key = rep.id || rep.cedula?.replace(/\D/g, '') || rep.nombre?.trim().toUpperCase();
    if (!key) return;
    current[key] = {
      rep,
      originalCedula: originalRep?.cedula || rep.cedula,
      originalNombre: originalRep?.nombre || rep.nombre,
      action,
      updatedAt: Date.now(),
      syncedRemotely,
    };
    localStorage.setItem(LOCAL_REP_MUTATIONS_KEY, JSON.stringify(current));
  } catch (e) {
    console.warn('Error saving local rep mutation:', e);
  }
};

export const pruneLocalRepMutations = (options?: {
  clearAllSynced?: boolean;
  resolvedKeys?: string[];
  maxSyncedAgeMs?: number;
}): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = getLocalRepMutations();
    const now = Date.now();
    const maxAge = options?.maxSyncedAgeMs ?? 90_000;
    const resolvedSet = new Set(options?.resolvedKeys || []);
    let changed = false;

    for (const [key, mut] of Object.entries(current)) {
      if (resolvedSet.has(key) || resolvedSet.has(mut.rep?.id)) {
        delete current[key];
        changed = true;
      } else if (mut.syncedRemotely && (options?.clearAllSynced || now - (mut.updatedAt || 0) > maxAge)) {
        delete current[key];
        changed = true;
      }
    }

    if (changed) {
      localStorage.setItem(LOCAL_REP_MUTATIONS_KEY, JSON.stringify(current));
    }
  } catch (e) {
    console.warn('Error pruning local rep mutations:', e);
  }
};

const LOCAL_GD_MUTATIONS_KEY = 'calox_local_gd_mutations_v1';
const LOCAL_CRED_MUTATIONS_KEY = 'calox_local_cred_mutations_v1';

export interface LocalGdMutation {
  gd: GerenteDistrito;
  originalNombre?: string;
  action: 'update' | 'create' | 'delete';
  updatedAt: number;
  syncedRemotely: boolean;
}

export interface LocalCredMutation {
  cred: CredencialDrogueria;
  action: 'update' | 'create' | 'delete';
  updatedAt: number;
  syncedRemotely: boolean;
}

export const getLocalGdMutations = (): Record<string, LocalGdMutation> => {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_GD_MUTATIONS_KEY);
    return raw ? JSON.parse(raw) || {} : {};
  } catch {
    return {};
  }
};

export const saveLocalGdMutation = (
  gd: GerenteDistrito,
  action: 'update' | 'create' | 'delete',
  originalNombre?: string,
  syncedRemotely: boolean = false
): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = getLocalGdMutations();
    const key = gd.id || gd.cedula?.replace(/\D/g, '') || gd.nombre?.trim().toUpperCase();
    if (!key) return;
    current[key] = {
      gd,
      originalNombre: originalNombre || gd.nombre,
      action,
      updatedAt: Date.now(),
      syncedRemotely,
    };
    localStorage.setItem(LOCAL_GD_MUTATIONS_KEY, JSON.stringify(current));
  } catch (e) {
    console.warn('Error saving local gd mutation:', e);
  }
};

export const pruneLocalGdMutations = (options?: { clearAllSynced?: boolean; maxSyncedAgeMs?: number }): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = getLocalGdMutations();
    const now = Date.now();
    const maxAge = options?.maxSyncedAgeMs ?? 90_000;
    let changed = false;
    for (const [key, mut] of Object.entries(current)) {
      if (mut.syncedRemotely && (options?.clearAllSynced || now - (mut.updatedAt || 0) > maxAge)) {
        delete current[key];
        changed = true;
      }
    }
    if (changed) localStorage.setItem(LOCAL_GD_MUTATIONS_KEY, JSON.stringify(current));
  } catch {}
};

export const getLocalCredMutations = (): Record<string, LocalCredMutation> => {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_CRED_MUTATIONS_KEY);
    return raw ? JSON.parse(raw) || {} : {};
  } catch {
    return {};
  }
};

export const saveLocalCredMutation = (
  cred: CredencialDrogueria,
  action: 'update' | 'create' | 'delete',
  syncedRemotely: boolean = false
): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = getLocalCredMutations();
    const key =
      cred.id ||
      `${(cred.drogueria || '').trim().toUpperCase()}__${(cred.usuario || cred.representante || '').trim().toUpperCase()}`;
    if (!key) return;
    current[key] = {
      cred,
      action,
      updatedAt: Date.now(),
      syncedRemotely,
    };
    localStorage.setItem(LOCAL_CRED_MUTATIONS_KEY, JSON.stringify(current));
  } catch (e) {
    console.warn('Error saving local cred mutation:', e);
  }
};

export const pruneLocalCredMutations = (options?: { clearAllSynced?: boolean; maxSyncedAgeMs?: number }): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = getLocalCredMutations();
    const now = Date.now();
    const maxAge = options?.maxSyncedAgeMs ?? 90_000;
    let changed = false;
    for (const [key, mut] of Object.entries(current)) {
      if (mut.syncedRemotely && (options?.clearAllSynced || now - (mut.updatedAt || 0) > maxAge)) {
        delete current[key];
        changed = true;
      }
    }
    if (changed) localStorage.setItem(LOCAL_CRED_MUTATIONS_KEY, JSON.stringify(current));
  } catch {}
};

export const clearLocalMutationsForCategory = (category: 'reps' | 'gds' | 'creds'): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    if (category === 'reps') localStorage.removeItem(LOCAL_REP_MUTATIONS_KEY);
    if (category === 'gds') localStorage.removeItem(LOCAL_GD_MUTATIONS_KEY);
    if (category === 'creds') localStorage.removeItem(LOCAL_CRED_MUTATIONS_KEY);
  } catch {}
};

export const getLinkedSpreadsheetInfo = (): LinkedSpreadsheetInfo | null => {
  try {
    if (typeof localStorage !== 'undefined') {
      const normalizeCachedTitle = (info: LinkedSpreadsheetInfo): LinkedSpreadsheetInfo => ({
        ...info,
        title: CANONICAL_DATABASE_TITLE,
      });
      const canonicalRaw = localStorage.getItem(CANONICAL_SHEET_KEY);
      if (canonicalRaw) {
        const parsed = JSON.parse(canonicalRaw);
        if (parsed && isValidSpreadsheetId(parsed.spreadsheetId)) {
          return normalizeCachedTitle(parsed);
        }
        localStorage.removeItem(CANONICAL_SHEET_KEY);
      }
      const raw = localStorage.getItem(LINKED_SHEET_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && isValidSpreadsheetId(parsed.spreadsheetId)) {
          return normalizeCachedTitle(parsed);
        }
        localStorage.removeItem(LINKED_SHEET_KEY);
      }
    }
  } catch (e) {
    console.error('Error reading linked spreadsheet from localStorage:', e);
  }

  // Fallback to Vercel / Vite environment variables so new browsers/devices auto-sync on boot
  const envSheetId = getDefaultSpreadsheetIdFromEnv();
  if (envSheetId) {
    return {
      spreadsheetId: envSheetId,
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${envSheetId}/edit`,
      title: CANONICAL_DATABASE_TITLE,
      sheetTabName: 'Representantes',
    };
  }
  const envScriptUrl = getGoogleSheetsScriptUrl();
  if (envScriptUrl) {
    return {
      spreadsheetId: envScriptUrl,
      spreadsheetUrl: envScriptUrl,
      title: CANONICAL_DATABASE_TITLE,
      sheetTabName: 'Representantes',
    };
  }
  return null;
};

export const setLinkedSpreadsheetInfo = (info: LinkedSpreadsheetInfo | null): void => {
  try {
    if (info) {
      const normalizedInfo: LinkedSpreadsheetInfo = {
        ...info,
        title: CANONICAL_DATABASE_TITLE,
      };
      const serialized = JSON.stringify(normalizedInfo);
      localStorage.setItem(LINKED_SHEET_KEY, serialized);
      localStorage.setItem(CANONICAL_SHEET_KEY, serialized);
    } else {
      localStorage.removeItem(LINKED_SHEET_KEY);
      localStorage.removeItem(CANONICAL_SHEET_KEY);
    }
  } catch (e) {
    console.error('Error saving linked spreadsheet to localStorage:', e);
  }
};

// Standard Origin Sheet Schema matching 2026_9197f05d:
// Cédula | Representante Sales Farma | Ciudad | Estado | Región | Unidad de Negocio | Código Sector | Gerente Distrito / Coordinador | Fecha Ingreso | Teléfono | Correo Electrónico | Estado Actividad
export const CALOX_REP_HEADERS = [
  'Cédula',
  'Representante Sales Farma',
  'Ciudad',
  'Estado',
  'Región',
  'Unidad de Negocio',
  'Código Sector',
  'Gerente Distrito / Coordinador',
  'Fecha Ingreso',
  'Teléfono',
  'Correo Electrónico',
  'Estado Actividad',
];

export const CALOX_GD_HEADERS = [
  'Codigo',
  'Cedula',
  'Líder / Gerente',
  'Telefono',
  'Correo',
  'Ciudad',
  'Estado',
  'Region',
  'Cargo',
  'Supervisor',
  'Fecha de Ingreso',
  'Estatus',
];

export const CALOX_CREDENCIALES_HEADERS = [
  'Droguería',
  'Representante',
  'Cédula',
  'Cargo',
  'Región',
  'Correo',
  'Usuario',
  'Contraseña',
  'Portal URL',
  'Estatus',
];

export const REP_SHEET_HEADERS = CALOX_REP_HEADERS;

export function columnIndexToLetter(colIndex: number): string {
  let temp = colIndex;
  let letter = '';
  while (temp > 0) {
    const mod = (temp - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    temp = Math.floor((temp - mod) / 26);
  }
  return letter || 'A';
}

/**
 * Dynamically maps a representative object into an array of string values
 * strictly matching the order and names of the provided sheet headers.
 */
export const repToRowByHeaders = (r: Representante, headers?: string[]): string[] => {
  const targetHeaders = headers && headers.length > 0 ? headers : CALOX_REP_HEADERS;
  return targetHeaders.map((h) => {
    const lower = (h || '')
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

    if (lower.includes('codigo') || lower.includes('sector')) {
      return r.codigoSector || '';
    }
    if (lower.includes('cedula') || lower === 'ci' || lower === 'c.i.') {
      return r.cedula || '';
    }
    if (lower.includes('representante') || lower.includes('nombre') || lower.includes('asesor')) {
      return r.nombre || '';
    }
    if (lower.includes('tel') || lower.includes('cel') || lower.includes('movil')) {
      return r.telefono || '';
    }
    if (lower.includes('correo') || lower.includes('mail')) {
      return r.correo || '';
    }
    if (lower.includes('ciudad')) {
      return r.ciudad || '';
    }
    if (lower === 'estado' || lower.includes('estado geografico') || lower.includes('entidad')) {
      return r.estado || '';
    }
    if (lower.includes('region')) {
      return getStandardRegion(r.region || '');
    }
    if (lower.includes('unidad') || lower.includes('linea')) {
      return getMappedUnit(r.unidadNegocio || '');
    }
    if (
      lower.includes('gerente') ||
      lower.includes('coordinador') ||
      lower.includes('supervisor') ||
      lower.includes('lider')
    ) {
      return r.gerenteDistrito || '';
    }
    if (lower.includes('fecha') || lower.includes('ingreso')) {
      return r.fechaIngreso || '';
    }
    if (lower.includes('estatus') || lower.includes('status') || lower.includes('actividad')) {
      return r.status || 'ACTIVO';
    }
    if (lower.includes('secuencia')) {
      return r.secuencia || '';
    }
    if (lower === 'n°' || lower === 'no' || lower === 'num' || lower === 'numero') {
      return r.num || '';
    }
    return '';
  });
};

export const repToRowArray = (r: Representante): string[] => {
  return repToRowByHeaders(r, CALOX_REP_HEADERS);
};

export const gdToRowByHeaders = (g: GerenteDistrito, headers?: string[]): string[] => {
  const targetHeaders = headers && headers.length > 0 ? headers : CALOX_GD_HEADERS;
  return targetHeaders.map((h) => {
    const lower = (h || '')
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

    if (lower.includes('codigo') || lower.includes('sector')) return g.codigoSector || '';
    if (lower.includes('cedula') || lower === 'ci' || lower === 'c.i.') return g.cedula || '';
    if (lower.includes('lider') || lower.includes('gerente') || lower.includes('nombre')) return g.nombre || '';
    if (lower.includes('tel') || lower.includes('cel') || lower.includes('movil')) return g.telefono || '';
    if (lower.includes('correo') || lower.includes('mail')) return g.correo || '';
    if (lower.includes('ciudad')) return g.ciudad || '';
    if (lower === 'estado' || lower.includes('estado geografico') || lower.includes('entidad')) return g.estado || '';
    if (lower.includes('region')) return getStandardRegion(g.region || '');
    if (lower.includes('cargo') || lower.includes('puesto')) return g.cargo || '';
    if (lower.includes('supervisor')) return g.supervisor || '';
    if (lower.includes('fecha') || lower.includes('ingreso')) return g.fechaIngreso || '';
    if (lower.includes('estatus') || lower.includes('status')) return g.status || 'ACTIVO';
    return '';
  });
};

export const credToRowByHeaders = (c: CredencialDrogueria, headers?: string[]): string[] => {
  const targetHeaders = headers && headers.length > 0 ? headers : CALOX_CREDENCIALES_HEADERS;
  return targetHeaders.map((h) => {
    const lower = (h || '')
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

    if (lower.includes('drogueria') || lower.includes('drog')) return c.drogueria || '';
    if (lower.includes('representante') || lower.includes('nombre') || lower.includes('asesor')) return c.representante || '';
    if (lower.includes('cedula') || lower === 'ci' || lower === 'c.i.') return c.cedula || '';
    if (lower.includes('cargo')) return c.cargo || '';
    if (lower.includes('region')) return c.region || '';
    if (lower.includes('correo') || lower.includes('mail')) return c.correo || '';
    if (lower.includes('usuario') || lower.includes('login') || lower.includes('user')) return c.usuario || '';
    if (lower.includes('clave') || lower.includes('password') || lower.includes('contrasena')) return c.password || '';
    if (lower.includes('portal') || lower.includes('url') || lower.includes('link')) return c.portalUrl || '';
    if (lower.includes('estatus') || lower.includes('status')) return c.estatus || 'Activo';
    return '';
  });
};

/**
 * Extracts spreadsheet ID from either a full URL or raw ID string.
 */
export const extractSpreadsheetId = (input: string): string => {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return trimmed;
};

/**
 * Universal CSV parser supporting comma and semicolon delimiters, quoted values,
 * and escaped quotes.
 */
export function parseCsvText(csvText: string): { headers: string[]; rows: string[][] } {
  const lines = csvText.split(/\r\n|\n|\r/).filter(l => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

  const firstLine = lines[0];
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = semicolonCount > commaCount ? ';' : ',';

  const parseLine = (line: string): string[] => {
    const fields: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        fields.push(current.trim().replace(/^"|"$/g, ''));
        current = '';
      } else {
        current += char;
      }
    }
    fields.push(current.trim().replace(/^"|"$/g, ''));
    return fields;
  };

  const headers = parseLine(lines[0]);
  const rows = lines.slice(1).map(parseLine);
  return { headers, rows };
}

/**
 * Reads any public or shared Google Sheets document directly via the Google
 * Visualization API CSV export endpoint without requiring OAuth sign-in.
 */
export async function fetchSpreadsheetPublicCsv(
  spreadsheetId: string,
  tabName?: string
): Promise<{ headers: string[]; rows: string[][] }> {
  const cleanId = extractSpreadsheetId(spreadsheetId) || spreadsheetId;
  if (!isValidSpreadsheetId(cleanId) || isValidAppsScriptUrl(cleanId)) {
    throw new Error('El enlace o ID de Google Sheets no es válido.');
  }

  const attemptFetch = async (sheet?: string): Promise<string> => {
    const sheetParam = sheet ? `&sheet=${encodeURIComponent(sheet)}` : '';
    const url = `https://docs.google.com/spreadsheets/d/${cleanId}/gviz/tq?tqx=out:csv${sheetParam}&t=${Date.now()}`;
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(
        `No se pudo leer la hoja (${res.status}). Verifica que la hoja esté compartida como "Cualquiera con el enlace puede ver".`
      );
    }
    const text = await res.text();
    if (isHtmlResponse(text) || text.includes('Sign in')) {
      throw new Error('La hoja requiere inicio de sesión con Google o permisos públicos ("Cualquiera con el enlace puede ver").');
    }
    return text;
  };

  try {
    const text = await attemptFetch(tabName);
    return parseCsvText(text);
  } catch (err) {
    // If a specific tab name failed (e.g., sheet's first tab has a different name like "29/10/2026"), retry default first tab
    if (tabName) {
      const fallbackText = await attemptFetch(undefined);
      return parseCsvText(fallbackText);
    }
    throw err;
  }
}

/**
 * Fetch spreadsheet metadata to locate sheet tabs. Supports both authenticated
 * Google API and public Google Sheets documents without requiring OAuth login.
 */
export async function getSpreadsheetDetails(
  spreadsheetId: string
): Promise<{ title: string; sheets: string[] }> {
  const cleanId = extractSpreadsheetId(spreadsheetId) || spreadsheetId;
  const token = await getAccessToken();

  // Try Google Sheets API v4 if token is present
  if (token && token !== 'local-token') {
    try {
      const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${cleanId}`, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (res.ok) {
        const data = await res.json();
        const sheets = (data.sheets || []).map((s: any) => s.properties?.title as string);
        return {
          title: data.properties?.title || CANONICAL_DATABASE_TITLE,
          sheets,
        };
      }
    } catch (e) {
      console.warn('API v4 fetch failed, trying public GViz probe:', e);
    }
  }

  // Fallback: Probe public Google Sheets GViz CSV export
  try {
    const csvData = await fetchSpreadsheetPublicCsv(cleanId);
    if (csvData.headers.length > 0) {
      return {
        title: CANONICAL_DATABASE_TITLE,
        sheets: ['Representantes', 'Gerentes de Distrito', 'Credenciales'],
      };
    }
  } catch (publicErr: any) {
    if (!token || token === 'local-token') {
      throw new Error(
        'Para acceder a esta hoja: o bien compártela en Google Sheets como "Cualquiera con el enlace puede ver", o conecta tu cuenta de Google.'
      );
    }
    throw publicErr;
  }

  return {
    title: CANONICAL_DATABASE_TITLE,
    sheets: ['Representantes'],
  };
}

/**
 * Generic fetcher for any Google Sheet tab, returning headers and structured object rows.
 */
export async function fetchGenericSpreadsheet(
  spreadsheetId: string,
  tabName?: string
): Promise<{ headers: string[]; rows: Record<string, string>[]; rawRows: string[][] }> {
  const cleanId = extractSpreadsheetId(spreadsheetId) || spreadsheetId;
  const token = await getAccessToken();

  let rows: string[][] = [];
  let headers: string[] = [];

  if (token && token !== 'local-token') {
    try {
      const targetTab = tabName || 'Hoja 1';
      const range = `${encodeURIComponent(targetTab)}!A1:ZZ`;
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${range}`,
        {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
      if (res.ok) {
        const data = await res.json();
        const apiRows: string[][] = data.values || [];
        if (apiRows.length > 0) {
          headers = apiRows[0];
          rows = apiRows.slice(1);
        }
      }
    } catch (err) {
      console.warn('API v4 generic fetch failed, falling back to public csv:', err);
    }
  }

  if (headers.length === 0) {
    const publicData = await fetchSpreadsheetPublicCsv(cleanId, tabName);
    headers = publicData.headers;
    rows = publicData.rows;
  }

  const structuredRows: Record<string, string>[] = rows.map((row) => {
    const item: Record<string, string> = {};
    headers.forEach((h, idx) => {
      item[h || `Columna ${idx + 1}`] = row[idx] !== undefined ? String(row[idx]).trim() : '';
    });
    return item;
  });

  return {
    headers,
    rows: structuredRows,
    rawRows: rows,
  };
}

/**
 * Create a new agenda spreadsheet in Google Drive with initial Reps, GDs, and Credenciales Droguerías.
 */
export async function createAgendaSpreadsheet(
  title: string,
  reps: Representante[],
  gds: GerenteDistrito[],
  credenciales: CredencialDrogueria[] = []
): Promise<ExportSheetsResult> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Debes iniciar sesión con Google para crear una hoja en Google Sheets.');
  }

  const repRows = reps.map(r => repToRowByHeaders(r, CALOX_REP_HEADERS));
  const gdRows = gds.map(g => gdToRowByHeaders(g, CALOX_GD_HEADERS));
  const credRows = credenciales.map(c => credToRowByHeaders(c, CALOX_CREDENCIALES_HEADERS));

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: title || CANONICAL_DATABASE_TITLE,
      },
      sheets: [
        {
          properties: {
            title: 'Representantes',
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
        {
          properties: {
            title: 'Gerentes de Distrito',
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
        {
          properties: {
            title: 'Credenciales Droguerías',
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    console.error('Error creating spreadsheet:', errText);
    throw new Error(`Error de Google Sheets API (${createRes.status}): ${errText}`);
  }

  const createdData = await createRes.json();
  const spreadsheetId = createdData.spreadsheetId;
  const spreadsheetUrl = createdData.spreadsheetUrl;

  const repEndCol = columnIndexToLetter(CALOX_REP_HEADERS.length);
  const gdEndCol = columnIndexToLetter(CALOX_GD_HEADERS.length);
  const credEndCol = columnIndexToLetter(CALOX_CREDENCIALES_HEADERS.length);

  // Batch update initial values for all 3 unified tabs
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `Representantes!A1:${repEndCol}${repRows.length + 1}`,
            values: [CALOX_REP_HEADERS, ...repRows],
          },
          {
            range: `Gerentes de Distrito!A1:${gdEndCol}${gdRows.length + 1}`,
            values: [CALOX_GD_HEADERS, ...gdRows],
          },
          {
            range: `'Credenciales Droguerías'!A1:${credEndCol}${credRows.length + 1}`,
            values: [CALOX_CREDENCIALES_HEADERS, ...credRows],
          },
        ],
      }),
    }
  );

  if (!updateRes.ok) {
    const errText = await updateRes.text();
    console.error('Error populating spreadsheet:', errText);
    throw new Error(`Error al poblar datos en la hoja (${updateRes.status}): ${errText}`);
  }

  // Automatically save as active linked spreadsheet
  const result: ExportSheetsResult = {
    spreadsheetId,
    spreadsheetUrl,
    title: createdData.properties?.title || title,
  };

  setLinkedSpreadsheetInfo({
    spreadsheetId,
    spreadsheetUrl,
    title: result.title,
    sheetTabName: 'Representantes',
    lastSyncedAt: new Date().toISOString(),
  });

  return result;
}

/**
 * Normalizes headers from Google Sheets to property keys.
 */
function buildHeaderColumnMap(headers: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  headers.forEach((h, idx) => {
    if (!h) return;
    const lower = h
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

    if (lower.includes('cedula') || lower === 'ci' || lower === 'c.i.') {
      map['cedula'] = idx;
    } else if (lower.includes('representante') || lower.includes('nombre') || lower.includes('asesor')) {
      map['nombre'] = idx;
    } else if (lower.includes('actividad') || lower.includes('estatus') || lower.includes('status')) {
      map['status'] = idx;
    } else if (lower === 'n°' || lower === 'no' || lower === 'numero' || lower === 'num') {
      map['num'] = idx;
    } else if (lower.includes('ciudad')) {
      map['ciudad'] = idx;
    } else if (lower === 'estado' || lower.includes('estado geografico') || lower.includes('entidad')) {
      map['estado'] = idx;
    } else if (lower.includes('region')) {
      map['region'] = idx;
    } else if (lower.includes('unidad') || lower.includes('linea')) {
      map['unidadNegocio'] = idx;
    } else if (lower.includes('sector') || lower.includes('codigo')) {
      map['codigoSector'] = idx;
    } else if (lower.includes('secuencia')) {
      map['secuencia'] = idx;
    } else if (lower.includes('gerente') || lower.includes('coordinador') || lower.includes('supervisor') || lower.includes('lider')) {
      map['gerenteDistrito'] = idx;
    } else if (lower.includes('fecha') || lower.includes('ingreso')) {
      map['fechaIngreso'] = idx;
    } else if (lower.includes('tel') || lower.includes('cel') || lower.includes('movil')) {
      map['telefono'] = idx;
    } else if (lower.includes('correo') || lower.includes('mail')) {
      map['correo'] = idx;
    }
  });

  return map;
}

export interface PullSyncResult {
  updatedReps: Representante[];
  stats: {
    added: number;
    updated: number;
    unchanged: number;
    totalRemote: number;
  };
  requiresAuth?: boolean;
  message?: string;
}

/**
 * Normalizes any Google Apps Script JSON payload (2D array of strings OR array of objects)
 * into a standard 2D array [headers, ...rows] so buildHeaderColumnMap never crashes.
 */
function normalizeRemoteRows(raw: any): string[][] {
  if (!raw) return [];
  const list = Array.isArray(raw)
    ? raw
    : raw.values || raw.data || raw.rows || raw.items || raw.representantes || raw.gerentes || raw.credenciales || null;

  if (!Array.isArray(list) || list.length === 0) return [];

  // Case 1: Standard 2D array [[header1, header2...], [val1, val2...]]
  if (Array.isArray(list[0])) {
    return list.map((r: any[]) =>
      Array.isArray(r) ? r.map((cell) => (cell !== null && cell !== undefined ? String(cell) : '')) : []
    );
  }

  // Case 2: Array of JSON objects [{ Codigo: "...", Representante: "...", ... }]
  if (typeof list[0] === 'object' && list[0] !== null) {
    const headerSet = new Set<string>();
    list.forEach((item: Record<string, any>) => {
      if (item && typeof item === 'object') {
        Object.keys(item).forEach((k) => headerSet.add(k));
      }
    });
    const headers = Array.from(headerSet);
    if (headers.length === 0) return [];
    const dataRows = list.map((item: Record<string, any>) =>
      headers.map((h) => (item && item[h] !== null && item[h] !== undefined ? String(item[h]) : ''))
    );
    return [headers, ...dataRows];
  }

  return [];
}

/**
 * Helper to fetch fresh un-cached rows from a sheet tab via:
 * 1) Google Apps Script Web App GET (?t=Date.now() & cache: 'no-store')
 * 2) Google Sheets REST API v4 (cache: 'no-store')
 * 3) Google Sheets Public GViz CSV (&t=Date.now() & cache: 'no-store')
 */
async function fetchSheetTabRows(
  spreadsheetId: string,
  tabName?: string
): Promise<{
  rows: string[][];
  source: 'apps_script' | 'sheets_api_v4' | 'gviz_csv' | 'none';
  requiresAuth?: boolean;
}> {
  const token = await getAccessToken();
  const isScriptOnlyId = Boolean(spreadsheetId && spreadsheetId.includes('script.google.com'));
  const scriptEndpoint = (isScriptOnlyId ? spreadsheetId : '') || getGoogleSheetsScriptUrl();
  let targetTab = tabName;

  // 1. Google Apps Script Web App GET (strongly consistent, zero CDN cache)
  if (scriptEndpoint && isValidAppsScriptUrl(scriptEndpoint)) {
    try {
      const glue = scriptEndpoint.includes('?') ? '&' : '?';
      const tabParam = targetTab ? `&sheetName=${encodeURIComponent(targetTab)}` : '';
      const sheetIdParam = !isScriptOnlyId && spreadsheetId && isValidSpreadsheetId(spreadsheetId) ? `&spreadsheetId=${encodeURIComponent(spreadsheetId)}` : '';
      const scriptUrl = `${scriptEndpoint}${glue}t=${Date.now()}${tabParam}${sheetIdParam}`;
      const scriptRes = await fetch(scriptUrl, {
        method: 'GET',
        cache: 'no-store',
        redirect: 'follow',
      });
      if (scriptRes.ok) {
        const text = await scriptRes.text();
        if (!isHtmlResponse(text)) {
          try {
            const json = JSON.parse(text);
            const normalized = normalizeRemoteRows(json);
            if (normalized.length > 0) {
              return { rows: normalized, source: 'apps_script' };
            }
          } catch {
            const parsed = parseCsvText(text);
            if (parsed.headers.length > 0) {
              return { rows: [parsed.headers, ...parsed.rows], source: 'apps_script' };
            }
          }
        }
      }
    } catch (scriptErr) {
      console.warn('Apps Script GET fetch failed, trying next source:', scriptErr);
    }
  }

  // 2. Google Sheets API v4 (strongly consistent, zero CDN cache)
  if (token && token !== 'local-token' && spreadsheetId && !isScriptOnlyId) {
    try {
      if (!targetTab) {
        const details = await getSpreadsheetDetails(spreadsheetId);
        targetTab =
          details.sheets.find((s) => s.toLowerCase().includes('representante')) ||
          details.sheets[0] ||
          'Representantes';
      }
      const range = `${encodeURIComponent(targetTab)}!A1:Z`;
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`,
        {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
      if (res.ok) {
        const data = await res.json();
        const apiRows = normalizeRemoteRows(data.values || []);
        if (apiRows.length > 0) {
          return { rows: apiRows, source: 'sheets_api_v4' };
        }
      }
    } catch (apiErr) {
      console.warn('API v4 pull failed, falling back to public CSV pull:', apiErr);
    }
  }

  // 3. Public GViz CSV export
  if (spreadsheetId && !isScriptOnlyId) {
    try {
      const publicData = await fetchSpreadsheetPublicCsv(spreadsheetId, targetTab);
      if (publicData.headers.length > 0) {
        return { rows: [publicData.headers, ...publicData.rows], source: 'gviz_csv' };
      }
    } catch (publicErr) {
      if (!token || token === 'local-token') {
        return { rows: [], source: 'none', requiresAuth: true };
      }
      throw publicErr;
    }
  }

  return { rows: [], source: 'none' };
}

/**
 * PULL SYNC: Fetch all rows from Google Sheets, compare against existing local reps,
 * add new representatives, update modified ones, and reflect deletions cleanly.
 */
export async function pullRepsFromSpreadsheet(
  spreadsheetId: string,
  localReps: Representante[],
  tabName?: string
): Promise<PullSyncResult> {
  const { rows, source, requiresAuth } = await fetchSheetTabRows(spreadsheetId, tabName);

  if (requiresAuth) {
    return {
      updatedReps: localReps,
      stats: { added: 0, updated: 0, unchanged: localReps.length, totalRemote: 0 },
      requiresAuth: true,
      message:
        'Para sincronizar esta hoja: asegúrate de que esté compartida en Google Sheets como "Cualquiera con el enlace puede ver", o conecta tu cuenta de Google.',
    };
  }

  if (rows.length < 2) {
    return {
      updatedReps: localReps,
      stats: { added: 0, updated: 0, unchanged: localReps.length, totalRemote: 0 },
    };
  }

  // Strongly consistent sources (Apps Script / API v4) reflect writes immediately,
  // so clear any old already-synced local mutations so remote edits/deletes from other devices always win.
  const isStronglyConsistent = source === 'apps_script' || source === 'sheets_api_v4';
  if (isStronglyConsistent) {
    pruneLocalRepMutations({ clearAllSynced: true });
  } else {
    pruneLocalRepMutations({ maxSyncedAgeMs: 90_000 });
  }

  const headers = rows[0];
  const colMap = buildHeaderColumnMap(headers);
  const dataRows = rows.slice(1);

  if (colMap['nombre'] === undefined && colMap['cedula'] === undefined) {
    console.warn('La respuesta de Google Sheets no contiene columnas reconocibles de Representantes (Nombre/Cédula). Se conservan los datos locales.');
    return {
      updatedReps: localReps,
      stats: { added: 0, updated: 0, unchanged: localReps.length, totalRemote: 0 },
      message: 'La pestaña conectada no contiene columnas de Representante o Cédula.',
    };
  }

  let addedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  const mutations = getLocalRepMutations();
  const mutationList = Object.values(mutations);
  const resolvedMutationKeys: string[] = [];

  // Build the authoritative representative list from remote spreadsheet rows + pending local mutations
  const freshReps: Representante[] = [];
  const matchedMutationIds = new Set<string>();

  dataRows.forEach((row, rowIdx) => {
    const getVal = (colKey: string): string => {
      const idx = colMap[colKey];
      return idx !== undefined && row[idx] !== undefined ? String(row[idx]).trim() : '';
    };

    const nombre = getVal('nombre');
    const cedula = getVal('cedula');

    // Skip empty ghost rows
    if (!nombre && !cedula) return;

    const cleanCedula = cedula ? cedula.replace(/\D/g, '') : '';
    const cleanNombre = nombre ? nombre.trim().toUpperCase() : '';

    // Only apply local mutations if they are unsynced locally OR guarding GViz CSV cache lag
    const matchingMutation = mutationList.find((m) => {
      if (isStronglyConsistent && m.syncedRemotely) return false;
      const mOrigCed = (m.originalCedula || '').replace(/\D/g, '');
      const mNewCed = (m.rep.cedula || '').replace(/\D/g, '');
      const mOrigNom = (m.originalNombre || '').trim().toUpperCase();
      const mNewNom = (m.rep.nombre || '').trim().toUpperCase();

      return (
        (cleanCedula && (cleanCedula === mOrigCed || cleanCedula === mNewCed)) ||
        (cleanNombre && (cleanNombre === mOrigNom || cleanNombre === mNewNom))
      );
    });

    if (matchingMutation) {
      matchedMutationIds.add(matchingMutation.rep.id);
      if (matchingMutation.action === 'delete') {
        return; // Skip deleted row
      }
    }

    const rawSheetUnit = getVal('unidadNegocio');
    const normalizedSheetUnit = getMappedUnit(rawSheetUnit);
    const gerenteDistritoVal = getVal('gerenteDistrito');

    const isCom =
      gerenteDistritoVal.match(/(VICTORIA|KERVIN|DANA|ELIZABETH|DOUGLAS|JUANITA|JUAN MENDEZ|YESSICA)/i) !== null ||
      rawSheetUnit.toUpperCase().includes('COMERCIAL');

    const repFromSheet: Partial<Representante> = {
      status: getVal('status') || 'ACTIVO',
      num: getVal('num') || String(rowIdx + 1),
      cedula: cedula,
      nombre: nombre,
      ciudad: getVal('ciudad'),
      estado: getVal('estado'),
      region: getVal('region'),
      unidadNegocio: normalizedSheetUnit,
      codigoSector: getVal('codigoSector'),
      secuencia: getVal('secuencia'),
      gerenteDistrito: gerenteDistritoVal,
      fechaIngreso: getVal('fechaIngreso'),
      telefono: getVal('telefono'),
      correo: getVal('correo'),
      tipoRepresentante: isCom ? 'Comercial' : 'Visita Médica',
    };

    // Match with existing local rep to preserve stable IDs across updates
    const existing = localReps.find((r) => {
      const rCedula = r.cedula ? r.cedula.replace(/\D/g, '') : '';
      const rNombre = r.nombre ? r.nombre.trim().toUpperCase() : '';
      return (
        (matchingMutation && r.id === matchingMutation.rep.id) ||
        (cleanCedula && rCedula && cleanCedula === rCedula) ||
        (cleanNombre && rNombre && cleanNombre === rNombre)
      );
    });

    if (matchingMutation && (matchingMutation.action === 'update' || matchingMutation.action === 'create')) {
      const sheetReflectsMutation =
        cleanNombre === (matchingMutation.rep.nombre || '').trim().toUpperCase() &&
        cleanCedula === (matchingMutation.rep.cedula || '').replace(/\D/g, '') &&
        (repFromSheet.telefono || '') === (matchingMutation.rep.telefono || '') &&
        (repFromSheet.correo || '').toLowerCase() === (matchingMutation.rep.correo || '').toLowerCase() &&
        (repFromSheet.ciudad || '').toUpperCase() === (matchingMutation.rep.ciudad || '').toUpperCase() &&
        getStandardRegion(repFromSheet.region || '') === getStandardRegion(matchingMutation.rep.region || '') &&
        (repFromSheet.unidadNegocio || '').toUpperCase() === (matchingMutation.rep.unidadNegocio || '').toUpperCase() &&
        (repFromSheet.gerenteDistrito || '').toUpperCase() === (matchingMutation.rep.gerenteDistrito || '').toUpperCase() &&
        (repFromSheet.codigoSector || '') === (matchingMutation.rep.codigoSector || '');

      if (sheetReflectsMutation) {
        resolvedMutationKeys.push(matchingMutation.rep.id);
      } else {
        freshReps.push({
          ...(existing || {}),
          ...repFromSheet,
          ...matchingMutation.rep,
        } as Representante);
        unchangedCount++;
        return;
      }
    }

    if (existing) {
      const hasChanges =
        (repFromSheet.nombre && repFromSheet.nombre !== existing.nombre) ||
        (repFromSheet.cedula && repFromSheet.cedula !== existing.cedula) ||
        (repFromSheet.status && repFromSheet.status !== existing.status) ||
        (repFromSheet.ciudad && repFromSheet.ciudad !== existing.ciudad) ||
        (repFromSheet.estado && repFromSheet.estado !== existing.estado) ||
        (repFromSheet.region && repFromSheet.region !== existing.region) ||
        (repFromSheet.unidadNegocio && repFromSheet.unidadNegocio !== existing.unidadNegocio) ||
        (repFromSheet.codigoSector && repFromSheet.codigoSector !== existing.codigoSector) ||
        (repFromSheet.gerenteDistrito && repFromSheet.gerenteDistrito !== existing.gerenteDistrito) ||
        (repFromSheet.telefono && repFromSheet.telefono !== existing.telefono) ||
        (repFromSheet.correo && repFromSheet.correo !== existing.correo);

      freshReps.push({
        ...existing,
        ...repFromSheet,
        tipoRepresentante: repFromSheet.unidadNegocio?.toUpperCase().includes('COMERCIAL')
          ? 'Comercial'
          : 'Visita Médica',
      } as Representante);

      if (hasChanges) {
        updatedCount++;
      } else {
        unchangedCount++;
      }
    } else {
      // Deterministic ID so keys and edits remain stable across reloads
      const stableId = cleanCedula
        ? `rep-ci-${cleanCedula}`
        : `rep-nom-${cleanNombre.replace(/[^A-Z0-9]+/g, '-').toLowerCase()}-${rowIdx}`;
      const newRep: Representante = {
        id: stableId,
        status: repFromSheet.status || 'ACTIVO',
        num: repFromSheet.num || String(freshReps.length + 1),
        cedula: repFromSheet.cedula || '',
        nombre: repFromSheet.nombre || 'REPRESENTANTE NUEVO',
        ciudad: repFromSheet.ciudad || '',
        estado: repFromSheet.estado || '',
        region: repFromSheet.region || 'CENTRO',
        unidadNegocio: repFromSheet.unidadNegocio || 'LA SANTE',
        codigoSector: repFromSheet.codigoSector || '',
        secuencia: repFromSheet.secuencia || '',
        gerenteDistrito: repFromSheet.gerenteDistrito || '',
        fechaIngreso: repFromSheet.fechaIngreso || '',
        telefono: repFromSheet.telefono || '',
        correo: repFromSheet.correo || '',
        tipoRepresentante: repFromSheet.unidadNegocio?.toUpperCase().includes('COMERCIAL')
          ? 'Comercial'
          : 'Visita Médica',
      };
      freshReps.push(newRep);
      addedCount++;
    }
  });

  // Also ensure any pending unsynced (or GViz-lagging) created local reps remain in the list
  mutationList.forEach((m) => {
    if (isStronglyConsistent && m.syncedRemotely) return;
    if (m.action === 'create' && !matchedMutationIds.has(m.rep.id)) {
      const alreadyInFresh = freshReps.some(
        (r) =>
          r.id === m.rep.id ||
          (r.cedula && m.rep.cedula && r.cedula.replace(/\D/g, '') === m.rep.cedula.replace(/\D/g, ''))
      );
      if (!alreadyInFresh) {
        freshReps.push(m.rep);
      }
    }
  });

  if (resolvedMutationKeys.length > 0) {
    pruneLocalRepMutations({ resolvedKeys: resolvedMutationKeys });
  }

  // Update last sync time
  const currentInfo = getLinkedSpreadsheetInfo();
  if (currentInfo && currentInfo.spreadsheetId === spreadsheetId) {
    setLinkedSpreadsheetInfo({
      ...currentInfo,
      lastSyncedAt: new Date().toISOString(),
    });
  }

  if (freshReps.length === 0 && localReps.length > 0) {
    return {
      updatedReps: localReps,
      stats: { added: 0, updated: 0, unchanged: localReps.length, totalRemote: 0 },
      message: 'No se encontraron representantes válidos en la hoja remota. Se conservan los datos locales.',
    };
  }

  return {
    updatedReps: freshReps,
    stats: {
      added: addedCount,
      updated: updatedCount,
      unchanged: unchangedCount,
      totalRemote: dataRows.length,
    },
  };
}

/**
 * PULL SYNC GDs: Fetch fresh Gerentes de Distrito & Coordinadores from Google Sheets.
 */
export async function pullGdsFromSpreadsheet(
  spreadsheetId: string,
  localGds: GerenteDistrito[],
  tabName: string = 'Gerentes de Distrito'
): Promise<GerenteDistrito[] | null> {
  const { rows, source } = await fetchSheetTabRows(spreadsheetId, tabName);
  if (rows.length < 2) return null;

  const isStronglyConsistent = source === 'apps_script' || source === 'sheets_api_v4';
  if (isStronglyConsistent) {
    pruneLocalGdMutations({ clearAllSynced: true });
  } else {
    pruneLocalGdMutations({ maxSyncedAgeMs: 90_000 });
  }

  const headers = rows[0];
  const normalizedHeaders = headers.map((h) =>
    (h || '')
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
  );

  // Verify this tab is actually a Gerentes/Líderes tab (has cargo or supervisor column)
  const hasCargoCol = normalizedHeaders.some((h) => h.includes('cargo') || h.includes('puesto') || h.includes('supervisor'));
  if (!hasCargoCol) return null;

  const findIdx = (matcher: (h: string) => boolean) => normalizedHeaders.findIndex(matcher);
  const idxCodigo = findIdx((h) => h.includes('codigo') || h.includes('sector'));
  const idxCedula = findIdx((h) => h.includes('cedula') || h === 'ci' || h === 'c.i.');
  const idxNombre = findIdx((h) => h.includes('lider') || h.includes('gerente') || h.includes('nombre'));
  const idxTel = findIdx((h) => h.includes('tel') || h.includes('cel') || h.includes('movil'));
  const idxCorreo = findIdx((h) => h.includes('correo') || h.includes('mail'));
  const idxCiudad = findIdx((h) => h.includes('ciudad'));
  const idxEstado = findIdx((h) => h === 'estado' || h.includes('entidad'));
  const idxRegion = findIdx((h) => h.includes('region'));
  const idxCargo = findIdx((h) => h.includes('cargo') || h.includes('puesto'));
  const idxSupervisor = findIdx((h) => h.includes('supervisor'));
  const idxFecha = findIdx((h) => h.includes('fecha') || h.includes('ingreso'));
  const idxStatus = findIdx((h) => h.includes('estatus') || h.includes('status'));

  const gdMutations = Object.values(getLocalGdMutations()).filter(
    (m) => !(isStronglyConsistent && m.syncedRemotely)
  );
  const matchedMutIds = new Set<string>();

  const freshGds: GerenteDistrito[] = [];
  rows.slice(1).forEach((row, rowIdx) => {
    const get = (idx: number) => (idx >= 0 && row[idx] !== undefined ? String(row[idx]).trim() : '');
    const nombre = get(idxNombre);
    const cedula = get(idxCedula);
    if (!nombre && !cedula) return;

    const cleanCed = cedula.replace(/\D/g, '');
    const cleanNom = nombre.toUpperCase();

    const mut = gdMutations.find((m) => {
      const mCed = (m.gd.cedula || '').replace(/\D/g, '');
      const mNom = (m.gd.nombre || '').trim().toUpperCase();
      const mOrig = (m.originalNombre || '').trim().toUpperCase();
      return (
        (cleanCed && mCed && cleanCed === mCed) ||
        (cleanNom && (cleanNom === mNom || cleanNom === mOrig))
      );
    });
    if (mut) {
      matchedMutIds.add(mut.gd.id);
      if (mut.action === 'delete') return;
      freshGds.push(mut.gd);
      return;
    }

    const existing = localGds.find(
      (g) =>
        (cleanCed && g.cedula?.replace(/\D/g, '') === cleanCed) ||
        (cleanNom && g.nombre?.trim().toUpperCase() === cleanNom)
    );

    freshGds.push({
      id: existing?.id || (cleanCed ? `GD-${cleanCed}` : `GD-row-${rowIdx}`),
      status: get(idxStatus) || existing?.status || 'ACTIVO',
      cedula: cedula || existing?.cedula || '',
      nombre: nombre || existing?.nombre || '',
      cargo: get(idxCargo) || existing?.cargo || 'GERENTE DE DISTRITO',
      region: get(idxRegion) || existing?.region || '',
      ciudad: get(idxCiudad) || existing?.ciudad || '',
      estado: get(idxEstado) || existing?.estado || '',
      codigoSector: get(idxCodigo) || existing?.codigoSector || '',
      supervisor: get(idxSupervisor) || existing?.supervisor || '',
      fechaIngreso: get(idxFecha) || existing?.fechaIngreso || '',
      telefono: get(idxTel) || existing?.telefono || '',
      correo: get(idxCorreo) || existing?.correo || '',
    });
  });

  gdMutations.forEach((m) => {
    if (m.action === 'create' && !matchedMutIds.has(m.gd.id)) {
      freshGds.push(m.gd);
    }
  });

  return freshGds.length > 0 ? freshGds : null;
}

/**
 * PULL SYNC CREDENCIALES: Fetch fresh Credenciales Droguerías from Google Sheets.
 */
export async function pullCredencialesFromSpreadsheet(
  spreadsheetId: string,
  localCreds: CredencialDrogueria[],
  tabName: string = 'Credenciales Droguerías'
): Promise<CredencialDrogueria[] | null> {
  const { rows, source } = await fetchSheetTabRows(spreadsheetId, tabName);
  if (rows.length < 2) return null;

  const isStronglyConsistent = source === 'apps_script' || source === 'sheets_api_v4';
  if (isStronglyConsistent) {
    pruneLocalCredMutations({ clearAllSynced: true });
  } else {
    pruneLocalCredMutations({ maxSyncedAgeMs: 90_000 });
  }

  const headers = rows[0];
  const normalizedHeaders = headers.map((h) =>
    (h || '')
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
  );

  const hasDrogueriaCol = normalizedHeaders.some((h) => h.includes('drogueria') || h.includes('usuario'));
  if (!hasDrogueriaCol) return null;

  const findIdx = (matcher: (h: string) => boolean) => normalizedHeaders.findIndex(matcher);
  const idxDrog = findIdx((h) => h.includes('drogueria') || h.includes('drog'));
  const idxRep = findIdx((h) => h.includes('representante') || h.includes('nombre') || h.includes('asesor'));
  const idxCedula = findIdx((h) => h.includes('cedula') || h === 'ci' || h === 'c.i.');
  const idxCargo = findIdx((h) => h.includes('cargo'));
  const idxRegion = findIdx((h) => h.includes('region'));
  const idxCorreo = findIdx((h) => h.includes('correo') || h.includes('mail'));
  const idxUser = findIdx((h) => h.includes('usuario') || h.includes('login') || h.includes('user'));
  const idxPass = findIdx((h) => h.includes('clave') || h.includes('password') || h.includes('contrasena'));
  const idxPortal = findIdx((h) => h.includes('portal') || h.includes('url') || h.includes('link'));
  const idxStatus = findIdx((h) => h.includes('estatus') || h.includes('status'));

  const credMutations = Object.values(getLocalCredMutations()).filter(
    (m) => !(isStronglyConsistent && m.syncedRemotely)
  );
  const matchedMutIds = new Set<string>();

  const freshCreds: CredencialDrogueria[] = [];
  const matchedLocalIds = new Set<string>();
  const seenKeys = new Set<string>();

  const buildCredKey = (drog: string, ced: string, repName: string, user: string) => {
    const d = (drog || '').trim().toUpperCase();
    const c = (ced || '').replace(/\D/g, '');
    const n = (repName || '').trim().toUpperCase();
    const u = (user || '').trim().toUpperCase();
    return `${d}|${c || n}|${u}`;
  };

  rows.slice(1).forEach((row, rowIdx) => {
    const get = (idx: number) => (idx >= 0 && row[idx] !== undefined ? String(row[idx]).trim() : '');
    let drogueria = get(idxDrog).toUpperCase();
    const representante = get(idxRep);
    const usuario = get(idxUser);
    const portalUrl = get(idxPortal);
    if (!drogueria && !representante && !usuario) return;

    if (portalUrl.toLowerCase().includes('zakipharma') && drogueria !== 'ZAKIPHARMA') {
      drogueria = 'ZAKIPHARMA';
    }

    const cedulaVal = get(idxCedula);
    const existing = localCreds.find(
      (c) =>
        c.drogueria?.trim().toUpperCase() === drogueria &&
        ((usuario && c.usuario?.trim().toUpperCase() === usuario.toUpperCase()) ||
          (!usuario && representante && c.representante?.trim().toUpperCase() === representante.toUpperCase()))
    );
    if (existing) {
      matchedLocalIds.add(existing.id);
    }

    const mut = credMutations.find((m) => {
      const sameDrog = (m.cred.drogueria || '').trim().toUpperCase() === drogueria;
      const sameUser = usuario && (m.cred.usuario || '').trim().toUpperCase() === usuario.toUpperCase();
      const sameRep = representante && (m.cred.representante || '').trim().toUpperCase() === representante.toUpperCase();
      return (existing && m.cred.id === existing.id) || (sameDrog && (sameUser || sameRep));
    });
    if (mut) {
      matchedMutIds.add(mut.cred.id);
      if (mut.action === 'delete') return;
      const key = buildCredKey(mut.cred.drogueria, mut.cred.cedula, mut.cred.representante, mut.cred.usuario);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        freshCreds.push(mut.cred);
      }
      return;
    }

    const mergedRecord: CredencialDrogueria = {
      id: existing?.id || `cred-${drogueria.replace(/\W+/g, '')}-${usuario || rowIdx}`.toLowerCase(),
      drogueria: drogueria || existing?.drogueria || '',
      representante: representante || existing?.representante || '',
      cedula: cedulaVal || existing?.cedula || '',
      cargo: get(idxCargo) || existing?.cargo || '',
      region: get(idxRegion) || existing?.region || '',
      correo: get(idxCorreo) || existing?.correo || '',
      usuario: usuario || existing?.usuario || '',
      password: get(idxPass) || existing?.password || '',
      portalUrl: portalUrl || existing?.portalUrl || '',
      estatus: get(idxStatus) || existing?.estatus || 'Activo',
      contactId: existing?.contactId,
      contactType: existing?.contactType,
    };

    const key = buildCredKey(mergedRecord.drogueria, mergedRecord.cedula, mergedRecord.representante, mergedRecord.usuario);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      freshCreds.push(mergedRecord);
    }
  });

  // Preserve local/bundled credentials not yet present in the remote Google Sheet
  // (unless explicitly deleted via local mutations) so an outdated sheet never hides records.
  localCreds.forEach((localCred) => {
    if (matchedLocalIds.has(localCred.id)) return;
    const isDeleted = credMutations.some(
      (m) => m.action === 'delete' && m.cred.id === localCred.id
    );
    if (isDeleted) return;
    const key = buildCredKey(localCred.drogueria, localCred.cedula, localCred.representante, localCred.usuario);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      freshCreds.push(localCred);
    }
  });

  credMutations.forEach((m) => {
    if (m.action === 'create' && !matchedMutIds.has(m.cred.id)) {
      const key = buildCredKey(m.cred.drogueria, m.cred.cedula, m.cred.representante, m.cred.usuario);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        freshCreds.push(m.cred);
      }
    }
  });

  return freshCreds.length > 0 ? freshCreds : null;
}

export interface PushSyncResult {
  action: 'updated' | 'created';
  rowNumber: number;
  sheetTitle: string;
}

/**
 * PUSH SYNC: When adding or editing a representative in the app,
 * insert or update the corresponding row in the linked Google Sheet
 * via Google Apps Script Web App (POST with text/plain;charset=utf-8 to avoid CORS preflight)
 * or Google Sheets REST API v4.
 */
export async function syncRepToSpreadsheet(
  spreadsheetId: string,
  rep: Representante,
  tabName?: string,
  originalRep?: Representante,
  isEdit: boolean = true
): Promise<PushSyncResult> {
  // Always persist the mutation locally first so reloads never lose data
  saveLocalRepMutation(rep, isEdit ? 'update' : 'create', originalRep, false);

  const scriptEndpoint =
    (spreadsheetId && spreadsheetId.includes('script.google.com') ? spreadsheetId : '') ||
    getGoogleSheetsScriptUrl();

  const defaultTab = tabName || 'Representantes';

  // 1. Priority Path: Google Apps Script Web App Endpoint (POST with text/plain;charset=utf-8 for CORS compatibility)
  if (scriptEndpoint) {
    const glue = scriptEndpoint.includes('?') ? '&' : '?';
    const postUrl = `${scriptEndpoint}${glue}t=${Date.now()}`;
    const payload = {
      action: isEdit ? 'update' : 'create',
      id: rep.id,
      originalId: originalRep?.id || rep.id,
      originalCedula: (originalRep?.cedula || rep.cedula || '').replace(/\D/g, ''),
      originalNombre: (originalRep?.nombre || rep.nombre || '').trim().toUpperCase(),
      originalCodigoSector: (originalRep?.codigoSector || rep.codigoSector || '').trim(),
      cedula: (rep.cedula || '').replace(/\D/g, ''),
      nombre: (rep.nombre || '').trim().toUpperCase(),
      codigoSector: (rep.codigoSector || '').trim(),
      telefono: rep.telefono || '',
      correo: rep.correo || '',
      ciudad: rep.ciudad || '',
      estado: rep.estado || '',
      region: rep.region || '',
      unidadNegocio: rep.unidadNegocio || '',
      gerenteDistrito: rep.gerenteDistrito || '',
      fechaIngreso: rep.fechaIngreso || '',
      status: rep.status || 'ACTIVO',
      tipoRepresentante: rep.tipoRepresentante || 'Visita Médica',
      sheetName: defaultTab,
      spreadsheetId: spreadsheetId && !spreadsheetId.includes('script.google.com') ? spreadsheetId : '',
      data: rep,
      rowValues: repToRowByHeaders(rep, CALOX_REP_HEADERS),
      headers: CALOX_REP_HEADERS,
    };

    const scriptRes = await fetch(postUrl, {
      method: 'POST',
      mode: 'cors',
      cache: 'no-store',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (!scriptRes.ok) {
      const errText = await scriptRes.text().catch(() => '');
      throw new Error(`Error al guardar en Google Apps Script (${scriptRes.status}): ${errText || scriptRes.statusText}`);
    }

    const responseText = await scriptRes.text();
    let parsedResult: any = null;
    try {
      parsedResult = JSON.parse(responseText);
    } catch {
      // Apps Script may return plain text or HTML if misconfigured
      if (isHtmlResponse(responseText)) {
        throw new Error(
          'El Web App de Google Apps Script devolvió una página de permisos. Asegúrate de implementarlo con acceso para "Cualquier persona" (Anyone).'
        );
      }
    }

    if (parsedResult && (parsedResult.status === 'error' || parsedResult.ok === false || parsedResult.error)) {
      throw new Error(parsedResult.message || parsedResult.error || 'Error reportado por Google Apps Script al actualizar la fila.');
    }

    saveLocalRepMutation(rep, isEdit ? 'update' : 'create', originalRep, true);

    return {
      action: parsedResult?.action === 'created' || !isEdit ? 'created' : 'updated',
      rowNumber: Number(parsedResult?.row || parsedResult?.rowNumber || 1),
      sheetTitle: parsedResult?.sheetName || defaultTab,
    };
  }

  // 2. Secondary Path: Direct Google Sheets API v4 (requires Google OAuth access token)
  const token = await getAccessToken();
  if (!token || token === 'local-token') {
    throw new Error(
      'Para guardar cambios en Google Sheets sin iniciar sesión con OAuth, configura la URL de tu Google Apps Script (doPost) en la pestaña "Google Sheets", o inicia sesión con tu cuenta de Google.'
    );
  }

  let targetTab = tabName;
  if (!targetTab) {
    const details = await getSpreadsheetDetails(spreadsheetId);
    targetTab = details.sheets.find(s => s.toLowerCase().includes('representante')) || details.sheets[0] || 'Representantes';
  }

  // Read existing rows across all columns to find matches and inspect actual headers
  const readRange = `${encodeURIComponent(targetTab)}!A1:Z`;
  const readRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${readRange}`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!readRes.ok) {
    const err = await readRes.text();
    throw new Error(`Error al verificar la hoja (${readRes.status}): ${err}`);
  }

  const readData = await readRes.json();
  const rows: string[][] = readData.values || [];

  const headers = rows.length > 0 ? rows[0] : CALOX_REP_HEADERS;
  const colMap = buildHeaderColumnMap(headers);
  const endColLetter = columnIndexToLetter(headers.length);

  let targetRowIndex = -1; // 1-indexed for Sheets

  const cleanCedula = rep.cedula?.replace(/\D/g, '') || '';
  const cleanNombre = rep.nombre?.trim().toUpperCase() || '';
  const origCleanCedula = originalRep?.cedula?.replace(/\D/g, '') || cleanCedula;
  const origCleanNombre = originalRep?.nombre?.trim().toUpperCase() || cleanNombre;

  if (rows.length > 1) {
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const cedulaIdx = colMap['cedula'];
      const nombreIdx = colMap['nombre'];

      const rowCedula = cedulaIdx !== undefined && row[cedulaIdx] ? String(row[cedulaIdx]).replace(/\D/g, '') : '';
      const rowNombre = nombreIdx !== undefined && row[nombreIdx] ? String(row[nombreIdx]).trim().toUpperCase() : '';

      const directCedulaMatch =
        (origCleanCedula && rowCedula && origCleanCedula === rowCedula) ||
        (cleanCedula && rowCedula && cleanCedula === rowCedula);
      const directNombreMatch =
        (origCleanNombre && rowNombre && origCleanNombre === rowNombre) ||
        (cleanNombre && rowNombre && cleanNombre === rowNombre);

      // Robust check: also search across any cell in the row in case previous data was shifted
      const anyCellCedulaMatch =
        (origCleanCedula && row.some(cell => String(cell).replace(/\D/g, '') === origCleanCedula)) ||
        (cleanCedula && row.some(cell => String(cell).replace(/\D/g, '') === cleanCedula));
      const anyCellNombreMatch =
        (origCleanNombre && row.some(cell => String(cell).trim().toUpperCase() === origCleanNombre)) ||
        (cleanNombre && row.some(cell => String(cell).trim().toUpperCase() === cleanNombre));

      if (directCedulaMatch || directNombreMatch || anyCellCedulaMatch || anyCellNombreMatch) {
        targetRowIndex = i + 1; // 1-indexed in Google Sheets
        break;
      }
    }
  }

  // Build row values strictly mapped to the exact column positions of this sheet
  const rowValues = repToRowByHeaders(rep, headers);

  if (targetRowIndex > 0) {
    // UPDATE existing row with properly aligned values
    const updateRange = `${encodeURIComponent(targetTab)}!A${targetRowIndex}:${endColLetter}${targetRowIndex}`;
    const updateRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${updateRange}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [rowValues],
        }),
      }
    );

    if (!updateRes.ok) {
      const err = await updateRes.text();
      throw new Error(`Error al actualizar fila en Google Sheets (${updateRes.status}): ${err}`);
    }

    saveLocalRepMutation(rep, 'update', originalRep, true);

    return {
      action: 'updated',
      rowNumber: targetRowIndex,
      sheetTitle: targetTab,
    };
  } else {
    // APPEND new row
    if (rows.length === 0) {
      // If the sheet was completely empty, ensure header row exists first
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(targetTab)}!A1:${endColLetter}1?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            values: [CALOX_REP_HEADERS],
          }),
        }
      );
    }

    const appendRange = `${encodeURIComponent(targetTab)}!A:${endColLetter}`;
    const appendRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${appendRange}:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [rowValues],
        }),
      }
    );

    if (!appendRes.ok) {
      const err = await appendRes.text();
      throw new Error(`Error al agregar fila en Google Sheets (${appendRes.status}): ${err}`);
    }

    saveLocalRepMutation(rep, 'create', originalRep, true);

    return {
      action: 'created',
      rowNumber: rows.length + 1,
      sheetTitle: targetTab,
    };
  }
}

/**
 * Ensures the app connects to the exact SAME canonical spreadsheet database.
 * If one is already linked, it verifies access.
 * If not, it searches Google Drive for an existing database sheet, or creates it once.
 */
export async function getOrCreateCanonicalSpreadsheet(
  reps: Representante[],
  gds: GerenteDistrito[],
  credenciales: CredencialDrogueria[] = []
): Promise<LinkedSpreadsheetInfo> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Inicia sesión con Google para conectar la base de datos de Google Sheets.');
  }

  // 1. Check existing linked sheet info
  const existing = getLinkedSpreadsheetInfo();
  if (existing && existing.spreadsheetId) {
    try {
      const details = await getSpreadsheetDetails(existing.spreadsheetId);
      const updatedInfo: LinkedSpreadsheetInfo = {
        ...existing,
        title: CANONICAL_DATABASE_TITLE,
        sheetTabName: existing.sheetTabName || details.sheets.find(s => s.toLowerCase().includes('representante')) || details.sheets[0] || 'Representantes',
      };
      setLinkedSpreadsheetInfo(updatedInfo);
      return updatedInfo;
    } catch (e) {
      console.warn('Existing linked sheet inaccessible, will search Drive:', e);
    }
  }

  // 2. Search user's Drive for existing database file
  try {
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=mimeType='application/vnd.google-apps.spreadsheet' and trashed=false&fields=files(id, name)&pageSize=20`,
      {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    if (searchRes.ok) {
      const data = await searchRes.json();
      const files: Array<{ id: string; name: string }> = data.files || [];
      const match = files.find(
        f =>
          f.name === CANONICAL_DATABASE_TITLE ||
          f.name.toLowerCase().includes('directorio de representantes') ||
          f.name.toLowerCase().includes('agenda de representantes') ||
          f.name.toLowerCase().includes('directorio farma')
      );
      if (match) {
        const details = await getSpreadsheetDetails(match.id);
        const linked: LinkedSpreadsheetInfo = {
          spreadsheetId: match.id,
          spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${match.id}/edit`,
          title: CANONICAL_DATABASE_TITLE,
          sheetTabName: details.sheets.find(s => s.toLowerCase().includes('representante')) || details.sheets[0] || 'Representantes',
          lastSyncedAt: new Date().toISOString(),
        };
        setLinkedSpreadsheetInfo(linked);
        return linked;
      }
    }
  } catch (searchErr) {
    console.warn('Error searching existing spreadsheet in Drive:', searchErr);
  }

  // 3. Create the canonical spreadsheet database once
  const created = await createAgendaSpreadsheet(CANONICAL_DATABASE_TITLE, reps, gds, credenciales);
  const newLinked: LinkedSpreadsheetInfo = {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    title: created.title,
    sheetTabName: 'Representantes',
    lastSyncedAt: new Date().toISOString(),
  };
  setLinkedSpreadsheetInfo(newLinked);
  return newLinked;
}

/**
 * Removes a representative row from Google Sheets database when deleted from the app.
 */
export async function deleteRepFromSpreadsheet(
  spreadsheetId: string,
  repId: string,
  cedula?: string,
  nombre?: string,
  tabName?: string
): Promise<boolean> {
  // Record deletion locally first
  saveLocalRepMutation(
    {
      id: repId,
      num: '',
      nombre: nombre || '',
      cedula: cedula || '',
      telefono: '',
      correo: '',
      status: 'INACTIVO',
      region: '',
      ciudad: '',
      estado: '',
      unidadNegocio: '',
      tipoRepresentante: 'Visita Médica',
      gerenteDistrito: '',
      codigoSector: '',
      secuencia: '',
      fechaIngreso: '',
    },
    'delete',
    undefined,
    false
  );

  const scriptEndpoint =
    (spreadsheetId && spreadsheetId.includes('script.google.com') ? spreadsheetId : '') ||
    getGoogleSheetsScriptUrl();

  if (scriptEndpoint) {
    const glue = scriptEndpoint.includes('?') ? '&' : '?';
    const postUrl = `${scriptEndpoint}${glue}t=${Date.now()}`;
    const res = await fetch(postUrl, {
      method: 'POST',
      mode: 'cors',
      cache: 'no-store',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'delete',
        id: repId,
        originalCedula: (cedula || '').replace(/\D/g, ''),
        originalNombre: (nombre || '').trim().toUpperCase(),
        cedula: (cedula || '').replace(/\D/g, ''),
        nombre: (nombre || '').trim().toUpperCase(),
        sheetName: tabName || 'Representantes',
        spreadsheetId: spreadsheetId && !spreadsheetId.includes('script.google.com') ? spreadsheetId : '',
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Error al eliminar en Google Apps Script (${res.status}): ${errText || res.statusText}`);
    }

    const responseText = await res.text();
    let parsedResult: any = null;
    try {
      parsedResult = JSON.parse(responseText);
    } catch {
      if (isHtmlResponse(responseText)) {
        throw new Error(
          'El Web App de Google Apps Script devolvió una página de permisos. Verifica que esté implementado con acceso para "Cualquier persona".'
        );
      }
    }
    if (parsedResult && (parsedResult.status === 'error' || parsedResult.ok === false || parsedResult.error)) {
      throw new Error(parsedResult.message || parsedResult.error || 'Error al eliminar la fila en Google Sheets.');
    }

    saveLocalRepMutation(
      {
        id: repId,
        num: '',
        nombre: nombre || '',
        cedula: cedula || '',
        telefono: '',
        correo: '',
        status: 'INACTIVO',
        region: '',
        ciudad: '',
        estado: '',
        unidadNegocio: '',
        tipoRepresentante: 'Visita Médica',
        gerenteDistrito: '',
        codigoSector: '',
        secuencia: '',
        fechaIngreso: '',
      },
      'delete',
      undefined,
      true
    );
    return true;
  }

  const token = await getAccessToken();
  if (!token || token === 'local-token') return false;

  try {
    let targetTab = tabName;
    if (!targetTab) {
      const details = await getSpreadsheetDetails(spreadsheetId);
      targetTab = details.sheets.find(s => s.toLowerCase().includes('representante')) || details.sheets[0] || 'Representantes';
    }

    const readRange = `${encodeURIComponent(targetTab)}!A1:Z`;
    const readRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${readRange}`,
      {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    if (!readRes.ok) return false;

    const readData = await readRes.json();
    const rows: string[][] = readData.values || [];
    if (rows.length <= 1) return false;

    const headers = rows[0];
    const colMap = buildHeaderColumnMap(headers);
    const cleanCedula = cedula?.replace(/\D/g, '') || '';
    const cleanNombre = nombre?.trim().toUpperCase() || '';

    let targetRowIndex = -1; // 1-indexed in Google Sheets
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const rowCedula = colMap['cedula'] !== undefined && row[colMap['cedula']] ? String(row[colMap['cedula']]).replace(/\D/g, '') : '';
      const rowNombre = colMap['nombre'] !== undefined && row[colMap['nombre']] ? String(row[colMap['nombre']]).trim().toUpperCase() : '';

      if (
        (cleanCedula && rowCedula === cleanCedula) ||
        (cleanNombre && rowNombre === cleanNombre) ||
        (cleanCedula && row.some(c => String(c).replace(/\D/g, '') === cleanCedula)) ||
        (cleanNombre && row.some(c => String(c).trim().toUpperCase() === cleanNombre))
      ) {
        targetRowIndex = i + 1;
        break;
      }
    }

    if (targetRowIndex > 0) {
      const metaRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (metaRes.ok) {
        const metaData = await metaRes.json();
        const sheetObj = metaData.sheets?.find((s: any) => s.properties?.title === targetTab);
        const numericSheetId = sheetObj?.properties?.sheetId || 0;

        const delRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            requests: [
              {
                deleteDimension: {
                  range: {
                    sheetId: numericSheetId,
                    dimension: 'ROWS',
                    startIndex: targetRowIndex - 1,
                    endIndex: targetRowIndex,
                  },
                },
              },
            ],
          }),
        });
        return delRes.ok;
      }
    }
  } catch (err) {
    console.error('Error deleting row from spreadsheet:', err);
  }
  return false;
}

/**
 * Ensures that a given tab exists in the Google Spreadsheet.
 * If not, it creates the tab and initializes it with the provided default headers.
 */
export async function ensureSheetTabExists(
  spreadsheetId: string,
  desiredTabName: string,
  defaultHeaders: string[]
): Promise<string> {
  const token = await getAccessToken();
  if (!token) throw new Error('Token de Google no disponible.');

  const metaRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`, {
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!metaRes.ok) {
    const errText = await metaRes.text();
    throw new Error(`Error al inspeccionar la hoja (${metaRes.status}): ${errText}`);
  }

  const metaData = await metaRes.json();
  const sheets: Array<{ properties: { sheetId: number; title: string } }> = metaData.sheets || [];

  const found = sheets.find(
    (s) =>
      s.properties.title.toLowerCase().trim() === desiredTabName.toLowerCase().trim() ||
      s.properties.title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim() ===
        desiredTabName
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
  );

  if (found) {
    return found.properties.title;
  }

  // Create the sheet tab
  const addRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: desiredTabName,
              gridProperties: {
                frozenRowCount: 1,
              },
            },
          },
        },
      ],
    }),
  });

  if (!addRes.ok) {
    const errText = await addRes.text();
    console.error('Error adding sheet tab:', errText);
    throw new Error(`Error al crear la pestaña "${desiredTabName}" (${addRes.status}): ${errText}`);
  }

  // Initialize header row
  const endCol = columnIndexToLetter(defaultHeaders.length);
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      desiredTabName
    )}!A1:${endCol}1?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [defaultHeaders],
      }),
    }
  );

  return desiredTabName;
}

/**
 * PUSH SYNC GD: When adding or editing a Gerente de Distrito / Coordinador,
 * insert or update the corresponding row in the linked Google Sheet.
 */
export async function syncGdToSpreadsheet(
  spreadsheetId: string,
  gd: GerenteDistrito,
  tabName?: string,
  originalName?: string
): Promise<PushSyncResult> {
  const defaultTab = tabName || 'Gerentes de Distrito';
  const scriptEndpoint =
    (spreadsheetId && spreadsheetId.includes('script.google.com') ? spreadsheetId : '') ||
    getGoogleSheetsScriptUrl();

  if (scriptEndpoint) {
    const glue = scriptEndpoint.includes('?') ? '&' : '?';
    const postUrl = `${scriptEndpoint}${glue}t=${Date.now()}`;
    const res = await fetch(postUrl, {
      method: 'POST',
      mode: 'cors',
      cache: 'no-store',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'update',
        entityType: 'gd',
        id: gd.id,
        originalCedula: (gd.cedula || '').replace(/\D/g, ''),
        originalNombre: (originalName || gd.nombre || '').trim().toUpperCase(),
        cedula: (gd.cedula || '').replace(/\D/g, ''),
        nombre: (gd.nombre || '').trim().toUpperCase(),
        sheetName: defaultTab,
        spreadsheetId: spreadsheetId && !spreadsheetId.includes('script.google.com') ? spreadsheetId : '',
        data: gd,
        rowValues: gdToRowByHeaders(gd, CALOX_GD_HEADERS),
        headers: CALOX_GD_HEADERS,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Error al guardar líder en Google Apps Script (${res.status}): ${errText || res.statusText}`);
    }
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      if (isHtmlResponse(text)) {
        throw new Error('El Web App de Google Apps Script requiere acceso para "Cualquier persona".');
      }
    }
    if (parsed && (parsed.status === 'error' || parsed.ok === false || parsed.error)) {
      throw new Error(parsed.message || parsed.error || 'Error reportado por Apps Script.');
    }
    return {
      action: parsed?.action === 'created' ? 'created' : 'updated',
      rowNumber: Number(parsed?.row || parsed?.rowNumber || 1),
      sheetTitle: parsed?.sheetName || defaultTab,
    };
  }

  const token = await getAccessToken();
  if (!token || token === 'local-token') throw new Error('Debes iniciar sesión con Google o configurar Apps Script para sincronizar con la hoja.');

  const targetTab = tabName || (await ensureSheetTabExists(spreadsheetId, 'Gerentes de Distrito', CALOX_GD_HEADERS));

  const readRange = `${encodeURIComponent(targetTab)}!A1:Z`;
  const readRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${readRange}`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!readRes.ok) {
    const err = await readRes.text();
    throw new Error(`Error al verificar la hoja (${readRes.status}): ${err}`);
  }

  const readData = await readRes.json();
  const rows: string[][] = readData.values || [];

  const headers = rows.length > 0 ? rows[0] : CALOX_GD_HEADERS;
  const colMap = buildHeaderColumnMap(headers);
  const endColLetter = columnIndexToLetter(headers.length);

  let targetRowIndex = -1;

  const cleanCedula = gd.cedula?.replace(/\D/g, '') || '';
  const cleanNombre = gd.nombre?.trim().toUpperCase() || '';

  if (rows.length > 1) {
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const cedulaIdx = colMap['cedula'];
      const nombreIdx = colMap['nombre'] !== undefined ? colMap['nombre'] : colMap['gerenteDistrito'];

      const rowCedula = cedulaIdx !== undefined && row[cedulaIdx] ? String(row[cedulaIdx]).replace(/\D/g, '') : '';
      const rowNombre = nombreIdx !== undefined && row[nombreIdx] ? String(row[nombreIdx]).trim().toUpperCase() : '';

      const directCedulaMatch = cleanCedula && rowCedula && cleanCedula === rowCedula;
      const directNombreMatch = cleanNombre && rowNombre && cleanNombre === rowNombre;
      const anyCellCedulaMatch = cleanCedula && row.some(cell => String(cell).replace(/\D/g, '') === cleanCedula);
      const anyCellNombreMatch = cleanNombre && row.some(cell => String(cell).trim().toUpperCase() === cleanNombre);

      if (directCedulaMatch || directNombreMatch || anyCellCedulaMatch || anyCellNombreMatch) {
        targetRowIndex = i + 1;
        break;
      }
    }
  }

  const rowValues = gdToRowByHeaders(gd, headers);

  if (targetRowIndex > 0) {
    const updateRange = `${encodeURIComponent(targetTab)}!A${targetRowIndex}:${endColLetter}${targetRowIndex}`;
    const updateRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${updateRange}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [rowValues],
        }),
      }
    );

    if (!updateRes.ok) {
      const err = await updateRes.text();
      throw new Error(`Error al actualizar fila de líder en Google Sheets (${updateRes.status}): ${err}`);
    }

    return {
      action: 'updated',
      rowNumber: targetRowIndex,
      sheetTitle: targetTab,
    };
  } else {
    const appendRange = `${encodeURIComponent(targetTab)}!A:${endColLetter}`;
    const appendRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${appendRange}:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [rowValues],
        }),
      }
    );

    if (!appendRes.ok) {
      const err = await appendRes.text();
      throw new Error(`Error al agregar fila de líder en Google Sheets (${appendRes.status}): ${err}`);
    }

    return {
      action: 'created',
      rowNumber: rows.length + 1,
      sheetTitle: targetTab,
    };
  }
}

/**
 * Removes a Gerente de Distrito row from Google Sheets when deleted from the app.
 */
export async function deleteGdFromSpreadsheet(
  spreadsheetId: string,
  gdId: string,
  cedula?: string,
  nombre?: string,
  tabName?: string
): Promise<boolean> {
  const defaultTab = tabName || 'Gerentes de Distrito';
  const scriptEndpoint =
    (spreadsheetId && spreadsheetId.includes('script.google.com') ? spreadsheetId : '') ||
    getGoogleSheetsScriptUrl();

  if (scriptEndpoint) {
    const glue = scriptEndpoint.includes('?') ? '&' : '?';
    const res = await fetch(`${scriptEndpoint}${glue}t=${Date.now()}`, {
      method: 'POST',
      mode: 'cors',
      cache: 'no-store',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'delete',
        entityType: 'gd',
        id: gdId,
        originalCedula: (cedula || '').replace(/\D/g, ''),
        originalNombre: (nombre || '').trim().toUpperCase(),
        cedula: (cedula || '').replace(/\D/g, ''),
        nombre: (nombre || '').trim().toUpperCase(),
        sheetName: defaultTab,
        spreadsheetId: spreadsheetId && !spreadsheetId.includes('script.google.com') ? spreadsheetId : '',
      }),
    });
    if (!res.ok) {
      throw new Error(`Error al eliminar líder en Google Apps Script (${res.status})`);
    }
    return true;
  }

  const token = await getAccessToken();
  if (!token || token === 'local-token') return false;

  try {
    const targetTab = tabName || (await ensureSheetTabExists(spreadsheetId, 'Gerentes de Distrito', CALOX_GD_HEADERS));
    const readRange = `${encodeURIComponent(targetTab)}!A1:Z`;
    const readRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${readRange}`,
      {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    if (!readRes.ok) return false;

    const readData = await readRes.json();
    const rows: string[][] = readData.values || [];
    if (rows.length <= 1) return false;

    const headers = rows[0];
    const colMap = buildHeaderColumnMap(headers);
    const cleanCedula = cedula?.replace(/\D/g, '') || '';
    const cleanNombre = nombre?.trim().toUpperCase() || '';

    let targetRowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const rowCedula = colMap['cedula'] !== undefined && row[colMap['cedula']] ? String(row[colMap['cedula']]).replace(/\D/g, '') : '';
      const rowNombre = colMap['nombre'] !== undefined && row[colMap['nombre']] ? String(row[colMap['nombre']]).trim().toUpperCase() : '';

      if (
        (cleanCedula && rowCedula === cleanCedula) ||
        (cleanNombre && rowNombre === cleanNombre) ||
        (cleanCedula && row.some(c => String(c).replace(/\D/g, '') === cleanCedula)) ||
        (cleanNombre && row.some(c => String(c).trim().toUpperCase() === cleanNombre))
      ) {
        targetRowIndex = i + 1;
        break;
      }
    }

    if (targetRowIndex > 0) {
      const metaRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (metaRes.ok) {
        const sheetObj = (await metaRes.json()).sheets?.find((s: any) => s.properties?.title === targetTab);
        const numericSheetId = sheetObj?.properties?.sheetId || 0;

        const delRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            requests: [
              {
                deleteDimension: {
                  range: {
                    sheetId: numericSheetId,
                    dimension: 'ROWS',
                    startIndex: targetRowIndex - 1,
                    endIndex: targetRowIndex,
                  },
                },
              },
            ],
          }),
        });
        return delRes.ok;
      }
    }
  } catch (err) {
    console.error('Error deleting GD row from spreadsheet:', err);
  }
  return false;
}

/**
 * PUSH SYNC CREDENCIAL: When adding or editing a Credencial Droguería,
 * insert or update the corresponding row in Google Sheets.
 */
export async function syncCredencialToSpreadsheet(
  spreadsheetId: string,
  cred: CredencialDrogueria,
  tabName?: string
): Promise<PushSyncResult> {
  const defaultTab = tabName || 'Credenciales Droguerías';
  const scriptEndpoint =
    (spreadsheetId && spreadsheetId.includes('script.google.com') ? spreadsheetId : '') ||
    getGoogleSheetsScriptUrl();

  if (scriptEndpoint) {
    const glue = scriptEndpoint.includes('?') ? '&' : '?';
    const res = await fetch(`${scriptEndpoint}${glue}t=${Date.now()}`, {
      method: 'POST',
      mode: 'cors',
      cache: 'no-store',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'update',
        entityType: 'credencial',
        id: cred.id,
        originalCedula: (cred.cedula || '').replace(/\D/g, ''),
        originalNombre: (cred.representante || '').trim().toUpperCase(),
        drogueria: (cred.drogueria || '').trim().toUpperCase(),
        usuario: (cred.usuario || '').trim().toUpperCase(),
        sheetName: defaultTab,
        spreadsheetId: spreadsheetId && !spreadsheetId.includes('script.google.com') ? spreadsheetId : '',
        data: cred,
        rowValues: credToRowByHeaders(cred, CALOX_CREDENCIALES_HEADERS),
        headers: CALOX_CREDENCIALES_HEADERS,
      }),
    });
    if (!res.ok) {
      throw new Error(`Error al guardar credencial en Google Apps Script (${res.status})`);
    }
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {}
    if (parsed && (parsed.status === 'error' || parsed.ok === false || parsed.error)) {
      throw new Error(parsed.message || parsed.error || 'Error reportado por Apps Script.');
    }
    return {
      action: parsed?.action === 'created' ? 'created' : 'updated',
      rowNumber: Number(parsed?.row || parsed?.rowNumber || 1),
      sheetTitle: parsed?.sheetName || defaultTab,
    };
  }

  const token = await getAccessToken();
  if (!token || token === 'local-token') throw new Error('Debes iniciar sesión con Google o configurar Apps Script para sincronizar con la hoja.');

  const targetTab = tabName || (await ensureSheetTabExists(spreadsheetId, 'Credenciales Droguerías', CALOX_CREDENCIALES_HEADERS));

  const readRange = `${encodeURIComponent(targetTab)}!A1:Z`;
  const readRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${readRange}`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!readRes.ok) {
    const err = await readRes.text();
    throw new Error(`Error al verificar la hoja (${readRes.status}): ${err}`);
  }

  const readData = await readRes.json();
  const rows: string[][] = readData.values || [];

  const headers = rows.length > 0 ? rows[0] : CALOX_CREDENCIALES_HEADERS;
  const endColLetter = columnIndexToLetter(headers.length);

  let targetRowIndex = -1;

  const cleanDrog = cred.drogueria?.trim().toUpperCase() || '';
  const cleanUsuario = cred.usuario?.trim().toUpperCase() || '';
  const cleanCedula = cred.cedula?.replace(/\D/g, '') || '';
  const cleanNombre = cred.representante?.trim().toUpperCase() || '';

  if (rows.length > 1) {
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const rowText = row.map(c => String(c).trim().toUpperCase());
      const hasDrog = cleanDrog && rowText.some(c => c === cleanDrog);
      const hasUser = cleanUsuario && rowText.some(c => c === cleanUsuario);
      const hasCedula = cleanCedula && row.some(c => String(c).replace(/\D/g, '') === cleanCedula);
      const hasNombre = cleanNombre && rowText.some(c => c === cleanNombre);

      if ((hasDrog && hasUser) || (hasDrog && hasCedula) || (hasDrog && hasNombre)) {
        targetRowIndex = i + 1;
        break;
      }
    }
  }

  const rowValues = credToRowByHeaders(cred, headers);

  if (targetRowIndex > 0) {
    const updateRange = `${encodeURIComponent(targetTab)}!A${targetRowIndex}:${endColLetter}${targetRowIndex}`;
    const updateRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${updateRange}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [rowValues],
        }),
      }
    );

    if (!updateRes.ok) {
      const err = await updateRes.text();
      throw new Error(`Error al actualizar credencial en Google Sheets (${updateRes.status}): ${err}`);
    }

    return {
      action: 'updated',
      rowNumber: targetRowIndex,
      sheetTitle: targetTab,
    };
  } else {
    const appendRange = `${encodeURIComponent(targetTab)}!A:${endColLetter}`;
    const appendRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${appendRange}:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [rowValues],
        }),
      }
    );

    if (!appendRes.ok) {
      const err = await appendRes.text();
      throw new Error(`Error al registrar credencial en Google Sheets (${appendRes.status}): ${err}`);
    }

    return {
      action: 'created',
      rowNumber: rows.length + 1,
      sheetTitle: targetTab,
    };
  }
}

/**
 * Removes a Credencial Droguería row from Google Sheets when deleted from the app.
 */
export async function deleteCredencialFromSpreadsheet(
  spreadsheetId: string,
  credId: string,
  drogueria?: string,
  usuario?: string,
  cedula?: string,
  representante?: string,
  tabName?: string
): Promise<boolean> {
  const defaultTab = tabName || 'Credenciales Droguerías';
  const scriptEndpoint =
    (spreadsheetId && spreadsheetId.includes('script.google.com') ? spreadsheetId : '') ||
    getGoogleSheetsScriptUrl();

  if (scriptEndpoint) {
    const glue = scriptEndpoint.includes('?') ? '&' : '?';
    const res = await fetch(`${scriptEndpoint}${glue}t=${Date.now()}`, {
      method: 'POST',
      mode: 'cors',
      cache: 'no-store',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'delete',
        entityType: 'credencial',
        id: credId,
        drogueria: (drogueria || '').trim().toUpperCase(),
        usuario: (usuario || '').trim().toUpperCase(),
        originalCedula: (cedula || '').replace(/\D/g, ''),
        originalNombre: (representante || '').trim().toUpperCase(),
        sheetName: defaultTab,
        spreadsheetId: spreadsheetId && !spreadsheetId.includes('script.google.com') ? spreadsheetId : '',
      }),
    });
    if (!res.ok) {
      throw new Error(`Error al eliminar credencial en Google Apps Script (${res.status})`);
    }
    return true;
  }

  const token = await getAccessToken();
  if (!token || token === 'local-token') return false;

  try {
    const targetTab = tabName || (await ensureSheetTabExists(spreadsheetId, 'Credenciales Droguerías', CALOX_CREDENCIALES_HEADERS));
    const readRange = `${encodeURIComponent(targetTab)}!A1:Z`;
    const readRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${readRange}`,
      {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    if (!readRes.ok) return false;

    const readData = await readRes.json();
    const rows: string[][] = readData.values || [];
    if (rows.length <= 1) return false;

    const cleanDrog = drogueria?.trim().toUpperCase() || '';
    const cleanUsuario = usuario?.trim().toUpperCase() || '';
    const cleanCedula = cedula?.replace(/\D/g, '') || '';
    const cleanNombre = representante?.trim().toUpperCase() || '';

    let targetRowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const rowText = row.map(c => String(c).trim().toUpperCase());
      const hasDrog = cleanDrog && rowText.some(c => c === cleanDrog);
      const hasUser = cleanUsuario && rowText.some(c => c === cleanUsuario);
      const hasCedula = cleanCedula && row.some(c => String(c).replace(/\D/g, '') === cleanCedula);
      const hasNombre = cleanNombre && rowText.some(c => c === cleanNombre);

      if ((hasDrog && hasUser) || (hasDrog && hasCedula) || (hasDrog && hasNombre)) {
        targetRowIndex = i + 1;
        break;
      }
    }

    if (targetRowIndex > 0) {
      const metaRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (metaRes.ok) {
        const metaData = await metaRes.json();
        const sheetObj = metaData.sheets?.find((s: any) => s.properties?.title === targetTab);
        const numericSheetId = sheetObj?.properties?.sheetId || 0;

        const delRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            requests: [
              {
                deleteDimension: {
                  range: {
                    sheetId: numericSheetId,
                    dimension: 'ROWS',
                    startIndex: targetRowIndex - 1,
                    endIndex: targetRowIndex,
                  },
                },
              },
            ],
          }),
        });
        return delRes.ok;
      }
    }
  } catch (err) {
    console.error('Error deleting credencial row from spreadsheet:', err);
  }
  return false;
}

/**
 * Full batch migration of Representantes, Gerentes de Distrito, and Credenciales
 * to the linked Google Sheet (via Apps Script Web App or Google Sheets API v4).
 */
export async function migrateAllDataToSpreadsheet(
  spreadsheetId: string,
  reps: Representante[],
  gds: GerenteDistrito[],
  credenciales: CredencialDrogueria[],
  tabName?: string
): Promise<{ migratedReps: number; migratedGds: number; migratedCreds: number }> {
  const isScriptOnlyId = Boolean(spreadsheetId && spreadsheetId.includes('script.google.com'));
  const scriptEndpoint = (isScriptOnlyId ? spreadsheetId : '') || getGoogleSheetsScriptUrl();
  const targetRepTab = tabName || 'Representantes';

  // 1. If Google Apps Script endpoint is configured, try batch migrate_all first, falling back to row-by-row sync
  if (scriptEndpoint) {
    const glue = scriptEndpoint.includes('?') ? '&' : '?';
    const postUrl = `${scriptEndpoint}${glue}t=${Date.now()}`;
    const repRows = reps.map((r) => repToRowByHeaders(r, CALOX_REP_HEADERS));
    const gdRows = gds.map((g) => gdToRowByHeaders(g, CALOX_GD_HEADERS));
    const credRows = credenciales.map((c) => credToRowByHeaders(c, CALOX_CREDENCIALES_HEADERS));

    try {
      const batchRes = await fetch(postUrl, {
        method: 'POST',
        mode: 'cors',
        cache: 'no-store',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'migrate_all',
          spreadsheetId: !isScriptOnlyId && spreadsheetId ? spreadsheetId : '',
          sheetName: targetRepTab,
          repHeaders: CALOX_REP_HEADERS,
          repRows,
          gdHeaders: CALOX_GD_HEADERS,
          gdRows,
          credHeaders: CALOX_CREDENCIALES_HEADERS,
          credRows,
          reps: { headers: CALOX_REP_HEADERS, rows: repRows, items: reps },
          gds: { headers: CALOX_GD_HEADERS, rows: gdRows, items: gds },
          credenciales: { headers: CALOX_CREDENCIALES_HEADERS, rows: credRows, items: credenciales },
        }),
      });

      if (batchRes.ok) {
        const text = await batchRes.text();
        let parsed: any = null;
        try {
          parsed = JSON.parse(text);
        } catch {}
        if (parsed && parsed.ok !== false && parsed.status !== 'error') {
          if (parsed.action === 'migrated_all') {
            clearLocalMutationsForCategory('reps');
            clearLocalMutationsForCategory('gds');
            clearLocalMutationsForCategory('creds');
            return {
              migratedReps: reps.length,
              migratedGds: gds.length,
              migratedCreds: credenciales.length,
            };
          }
        }
      }
    } catch (e) {
      console.warn('Batch migrate_all not supported by script, syncing rows:', e);
    }

    // Fallback: sync each representative, leader, and credential to the origin sheet
    for (const rep of reps) {
      await syncRepToSpreadsheet(spreadsheetId, rep, targetRepTab, rep, true);
    }
    for (const gd of gds) {
      await syncGdToSpreadsheet(spreadsheetId, gd);
    }
    for (const cred of credenciales) {
      await syncCredencialToSpreadsheet(spreadsheetId, cred);
    }
    clearLocalMutationsForCategory('reps');
    clearLocalMutationsForCategory('gds');
    clearLocalMutationsForCategory('creds');
    return {
      migratedReps: reps.length,
      migratedGds: gds.length,
      migratedCreds: credenciales.length,
    };
  }

  // 2. Google Sheets API v4 (with OAuth token) — write ALL 3 unified tabs
  const token = await getAccessToken();
  if (!token || token === 'local-token' || !spreadsheetId || isScriptOnlyId) {
    throw new Error(
      'Inicia sesión con tu cuenta de Google o configura la URL de Google Apps Script para migrar los datos a la hoja de origen.'
    );
  }

  const details = await getSpreadsheetDetails(spreadsheetId);
  const actualRepTab =
    details.sheets.find((s) => s.toLowerCase() === targetRepTab.toLowerCase()) ||
    details.sheets.find((s) => s.toLowerCase().includes('representante')) ||
    details.sheets[0] ||
    'Representantes';

  // Helper to clear and write any tab cleanly via Google Sheets API v4
  const overwriteTabValues = async (
    sheetTab: string,
    headers: string[],
    rows: string[][]
  ) => {
    const endCol = columnIndexToLetter(headers.length);
    const quotedTab = `'${sheetTab.replace(/'/g, "''")}'`;

    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${quotedTab}!A1:Z2000`)}:clear`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const writeRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${quotedTab}!A1:${endCol}${rows.length + 1}`)}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [headers, ...rows],
        }),
      }
    );

    if (!writeRes.ok) {
      const errText = await writeRes.text();
      throw new Error(`Error al escribir datos en la pestaña "${sheetTab}" (${writeRes.status}): ${errText}`);
    }
  };

  // 2a. Representantes — inspect existing headers on the origin sheet so we respect its exact column layout
  const headerRange = `${encodeURIComponent(`'${actualRepTab.replace(/'/g, "''")}'!A1:Z1`)}`;
  let targetRepHeaders = CALOX_REP_HEADERS;
  try {
    const hRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${headerRange}`,
      {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (hRes.ok) {
      const hData = await hRes.json();
      if (Array.isArray(hData.values?.[0]) && hData.values[0].length >= 5) {
        targetRepHeaders = hData.values[0];
      }
    }
  } catch {}

  const repRows = reps.map((r) => repToRowByHeaders(r, targetRepHeaders));
  await overwriteTabValues(actualRepTab, targetRepHeaders, repRows);

  // 2b. Gerentes de Distrito
  const actualGdTab = await ensureSheetTabExists(
    spreadsheetId,
    'Gerentes de Distrito',
    CALOX_GD_HEADERS
  );
  const gdRows = gds.map((g) => gdToRowByHeaders(g, CALOX_GD_HEADERS));
  await overwriteTabValues(actualGdTab, CALOX_GD_HEADERS, gdRows);

  // 2c. Credenciales Droguerías
  const actualCredTab = await ensureSheetTabExists(
    spreadsheetId,
    'Credenciales Droguerías',
    CALOX_CREDENCIALES_HEADERS
  );
  const credRows = credenciales.map((c) => credToRowByHeaders(c, CALOX_CREDENCIALES_HEADERS));
  await overwriteTabValues(actualCredTab, CALOX_CREDENCIALES_HEADERS, credRows);

  // 2d. Ensure spreadsheet document title matches canonical name
  try {
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              updateSpreadsheetProperties: {
                properties: { title: CANONICAL_DATABASE_TITLE },
                fields: 'title',
              },
            },
          ],
        }),
      }
    );
  } catch (renameErr) {
    console.warn('No se pudo actualizar el título del documento en Google Sheets:', renameErr);
  }

  clearLocalMutationsForCategory('reps');
  clearLocalMutationsForCategory('gds');
  clearLocalMutationsForCategory('creds');
  return {
    migratedReps: reps.length,
    migratedGds: gds.length,
    migratedCreds: credenciales.length,
  };
}

