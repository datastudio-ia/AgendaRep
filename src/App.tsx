import React, { useState, useEffect, useMemo, useRef } from 'react';
import rawReps from './data/representantes.json';
import rawGds from './data/gerentes.json';
import rawCredenciales from './data/credencialesDroguerias.json';
import {
  Representante,
  GerenteDistrito,
  CredencialDrogueria,
  CustomDatabase,
  ActiveTab,
  ViewMode,
  isRepComercial,
  isRepActive,
  isGdActive,
  isCredencialActive,
} from './types/contact';
import {
  unifyCredentialsWithDirectory,
  propagateContactUpdateToCredentials,
} from './utils/directoryCredentialsSync';
import { Header } from './components/Header';
import { MetricStrip } from './components/MetricStrip';
import { TypeSelector } from './components/TypeSelector';
import { RepresentantesList } from './components/RepresentantesList';
import { GerentesList } from './components/GerentesList';
import { CredencialesDrogueriasView } from './components/CredencialesDrogueriasView';
import { CustomDatabaseView } from './components/CustomDatabaseView';
import { HierarchyTree } from './components/HierarchyTree';
import { CoverageMap } from './components/CoverageMap';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { PdfExportModal } from './components/PdfExportModal';
import { GoogleSheetsSync } from './components/GoogleSheetsSync';
import { ContactModal } from './components/ContactModal';
import { RepFormModal } from './components/RepFormModal';
import { GdFormModal } from './components/GdFormModal';
import { CredencialModal } from './components/CredencialModal';
import { ThemeSelectorModal } from './components/ThemeSelectorModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ThemeId, APP_THEMES } from './types/theme';
import {
  AuthUser,
  initAuth,
  googleSignIn,
  logout,
  getAccessToken,
} from './services/firebaseAuth';
import {
  LinkedSpreadsheetInfo,
  getLinkedSpreadsheetInfo,
  setLinkedSpreadsheetInfo,
  pullRepsFromSpreadsheet,
  pullGdsFromSpreadsheet,
  pullCredencialesFromSpreadsheet,
  syncRepToSpreadsheet,
  deleteRepFromSpreadsheet,
  syncGdToSpreadsheet,
  deleteGdFromSpreadsheet,
  syncCredencialToSpreadsheet,
  deleteCredencialFromSpreadsheet,
  getOrCreateCanonicalSpreadsheet,
  fetchGenericSpreadsheet,
  getGoogleSheetsScriptUrl,
  saveLocalRepMutation,
  saveLocalGdMutation,
  saveLocalCredMutation,
  clearLocalMutationsForCategory,
  migrateAllDataToSpreadsheet,
  CANONICAL_DATABASE_TITLE,
} from './services/sheetsService';
import { exportToCsvFile } from './utils/phoneUtils';
import { exportRepsToExcel, exportGdsToExcel, exportCredencialesToExcel, getStandardRegion } from './utils/excelExport';
import {
  Pill,
  CheckCircle2,
  AlertCircle,
  Info,
  RefreshCw,
  X,
  Plus,
  Pencil,
  Users,
  Search,
  LayoutGrid,
  Table2,
  FileSpreadsheet,
  Lock,
  KeyRound,
} from 'lucide-react';

export const REGION_OPTIONS = [
  'CAPITAL ESTE',
  'CAPITAL OESTE',
  'CENTRO',
  'ANDES',
  'OCCIDENTE',
  'ORIENTE',
  'CENTRO OCCIDENTE',
];

export const UNIDADES_OPTIONS = [
  'COMERCIAL',
  'LA SANTE',
  'LINEA 1',
  'LINEA 2',
  'LINEA 3',
  'LINEA HIBRIDA 1',
  'LINEA HIBRIDA 2',
  'LINEA HIBRIDA 3',
  'OTC',
];

export const GERENTES_DISTRITO_OPTIONS = [
  'ANDREA ALARCON',
  'MARAHY CHURION',
  'RANDOLPH GRAMCKO',
  'RICARDO GUEVARA',
  'TONNY ESPINOZA',
  'JHOSELYN SANCHEZ',
  'GD ORIENTE VACANTE',
];

export const COORDINADORES_OPTIONS = [
  'DANA RIERA',
  'JUAN MENDEZ',
  'KERVIN PALOMO',
  'VICTORIA HERNANDEZ',
  'YESSICA NOGUERA',
];

export const getMappedUnit = (rawUnit: string): string => {
  const upper = (rawUnit || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (upper.includes('COMERCIAL')) return 'COMERCIAL';
  if (upper.includes('HIBRIDA_1') || upper.includes('HIBRIDA 1') || upper === 'LINEA HIBRIDA 1') return 'LINEA HIBRIDA 1';
  if (upper.includes('HIBRIDA_2') || upper.includes('HIBRIDA 2') || upper === 'LINEA HIBRIDA 2') return 'LINEA HIBRIDA 2';
  if (upper.includes('HIBRIDA_3') || upper.includes('HIBRIDA 3') || upper === 'LINEA HIBRIDA 3') return 'LINEA HIBRIDA 3';
  if (upper.includes('LINEA_1') || upper.includes('LINEA 1') || upper === 'LINEA 1') return 'LINEA 1';
  if (upper.includes('LINEA_2') || upper.includes('LINEA 2') || upper === 'LINEA 2') return 'LINEA 2';
  if (upper.includes('LINEA_3') || upper.includes('LINEA 3') || upper === 'LINEA 3') return 'LINEA 3';
  if (upper.includes('OTC')) return 'OTC';
  if (upper.includes('LA SANTE') || upper.includes('SANTE')) return 'LA SANTE';
  return upper || 'LA SANTE';
};

export const getCleanRegion = (rawRegion: string): string => {
  return getStandardRegion(rawRegion);
};

export const matchGerenteOrCoord = (repManager: string, targetName: string): boolean => {
  if (!repManager) return false;
  const m = repManager.toUpperCase();
  const t = targetName.toUpperCase();
  if (m.includes(t) || t.includes(m)) return true;
  if (t.includes('RICARDO GUEVARA') && m.includes('CENTRO VACANTE')) return true;
  if ((t.includes('ORIENTE') || t.includes('EI-LING')) && (m.includes('EI-LING') || m.includes('ORIENTE'))) return true;
  return false;
};

export const sortRepsAlphabetically = (reps: Representante[]): Representante[] => {
  return [...reps].sort((a, b) =>
    (a.nombre || '').trim().localeCompare((b.nombre || '').trim(), 'es', { sensitivity: 'base' })
  );
};

const APP_VERSION = '1.5.0';
const STORAGE_REPS_KEY = 'calox_reps_data_v2';
const STORAGE_GDS_KEY = 'calox_gds_data_v2';
const STORAGE_CREDENCIALES_KEY = 'calox_credenciales_droguerias_v1';
const STORAGE_VERSION_KEY = 'calox_data_version';
const STORAGE_REPS_HASH_KEY = 'calox_reps_bundle_hash_v1';
const STORAGE_GDS_HASH_KEY = 'calox_gds_bundle_hash_v1';
const STORAGE_CREDS_HASH_KEY = 'calox_creds_bundle_hash_v2';

// Deterministic FNV-1a fingerprint so any update to src/data/*.json deployed to Vercel
// automatically invalidates stale browser localStorage caches for all visitors.
const computeBundleFingerprint = (data: unknown): string => {
  const str = JSON.stringify(data) || '';
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `h_${(hash >>> 0).toString(36)}_${str.length}`;
};

const BUNDLE_REPS_HASH = computeBundleFingerprint(rawReps);
const BUNDLE_GDS_HASH = computeBundleFingerprint(rawGds);
const BUNDLE_CREDS_HASH = computeBundleFingerprint(rawCredenciales);
const CURRENT_DATA_VERSION = `${BUNDLE_REPS_HASH}_${BUNDLE_GDS_HASH}_${BUNDLE_CREDS_HASH}`;

const normalizeRepUnits = (reps: Representante[]): Representante[] => {
  return reps.map((r) => ({
    ...r,
    unidadNegocio: getMappedUnit(r.unidadNegocio),
  }));
};

export default function App() {
  const [repsData, setRepsData] = useState<Representante[]>(() => {
    try {
      const savedHash = localStorage.getItem(STORAGE_REPS_HASH_KEY);
      if (savedHash === BUNDLE_REPS_HASH) {
        const saved = localStorage.getItem(STORAGE_REPS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const normalized = normalizeRepUnits(parsed);
            localStorage.setItem(STORAGE_REPS_KEY, JSON.stringify(normalized));
            return sortRepsAlphabetically(normalized);
          }
        }
      } else {
        // Bundled representantes.json changed on deploy: clear stale local mutations
        clearLocalMutationsForCategory('reps');
      }
    } catch (e) {
      console.error('Error loading reps from localStorage:', e);
    }
    const initial = sortRepsAlphabetically(normalizeRepUnits(rawReps as Representante[]));
    try {
      localStorage.setItem(STORAGE_VERSION_KEY, CURRENT_DATA_VERSION);
      localStorage.setItem(STORAGE_REPS_HASH_KEY, BUNDLE_REPS_HASH);
      localStorage.setItem(STORAGE_REPS_KEY, JSON.stringify(initial));
    } catch (e) {
      console.error('Error saving initial reps to localStorage:', e);
    }
    return initial;
  });

  const [gdsData, setGdsData] = useState<GerenteDistrito[]>(() => {
    const rawList = rawGds as GerenteDistrito[];
    try {
      const savedHash = localStorage.getItem(STORAGE_GDS_HASH_KEY);
      if (savedHash === BUNDLE_GDS_HASH) {
        const saved = localStorage.getItem(STORAGE_GDS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map((item) => {
              const rawMatch = rawList.find((r) => r.id === item.id || r.nombre === item.nombre);
              return {
                ...item,
                ciudad: item.ciudad || rawMatch?.ciudad || '',
                estado: item.estado || rawMatch?.estado || '',
              };
            });
          }
        }
      } else {
        clearLocalMutationsForCategory('gds');
      }
    } catch (e) {
      console.error('Error loading gds from localStorage:', e);
    }
    try {
      localStorage.setItem(STORAGE_GDS_HASH_KEY, BUNDLE_GDS_HASH);
      localStorage.setItem(STORAGE_GDS_KEY, JSON.stringify(rawList));
    } catch (e) {
      console.error('Error saving initial gds to localStorage:', e);
    }
    return rawList;
  });

  // Credenciales Droguerías state
  const [credencialesData, setCredencialesData] = useState<CredencialDrogueria[]>(() => {
    const rawList = rawCredenciales as CredencialDrogueria[];
    try {
      const savedHash = localStorage.getItem(STORAGE_CREDS_HASH_KEY);
      if (savedHash === BUNDLE_CREDS_HASH) {
        const saved = localStorage.getItem(STORAGE_CREDENCIALES_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      } else {
        clearLocalMutationsForCategory('creds');
      }
    } catch (e) {
      console.error('Error loading credenciales from localStorage:', e);
    }
    try {
      localStorage.setItem(STORAGE_CREDS_HASH_KEY, BUNDLE_CREDS_HASH);
      localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(rawList));
    } catch (e) {
      console.error('Error saving initial credenciales to localStorage:', e);
    }
    return rawList;
  });

  // Always-fresh refs to prevent stale closures in async Google Sheets handlers
  const repsDataRef = useRef<Representante[]>(repsData);
  const gdsDataRef = useRef<GerenteDistrito[]>(gdsData);
  const credencialesDataRef = useRef<CredencialDrogueria[]>(credencialesData);
  const lastSyncTimestampRef = useRef<number>(0);

  useEffect(() => {
    repsDataRef.current = repsData;
  }, [repsData]);

  useEffect(() => {
    gdsDataRef.current = gdsData;
  }, [gdsData]);

  useEffect(() => {
    credencialesDataRef.current = credencialesData;
  }, [credencialesData]);

  // Credenciales action handlers are defined below getActiveSpreadsheet with automatic Google Sheets synchronization

  // App navigation state
  const [activeTab, setActiveTab] = useState<ActiveTab>('reps');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  // Multi-select filter states
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [selectedGerentes, setSelectedGerentes] = useState<string[]>([]);
  const [selectedCoordinadores, setSelectedCoordinadores] = useState<string[]>([]);
  const [selectedDateYears, setSelectedDateYears] = useState<string[]>([]);
  const [dateStart, setDateStart] = useState<string>('');
  const [dateEnd, setDateEnd] = useState<string>('');

  // Modal inspection state
  const [selectedContact, setSelectedContact] = useState<
    Representante | GerenteDistrito | null
  >(null);
  const [isRepModal, setIsRepModal] = useState(true);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);

  // Theme state
  const [currentTheme, setCurrentTheme] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem('calox_theme') as ThemeId;
      if (saved && (saved === 'calox' || saved === 'nordic' || saved === 'emerald')) {
        return saved;
      }
    } catch (e) {
      console.error(e);
    }
    return 'calox';
  });
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme);
  }, [currentTheme]);

  // User Role state: Invitado (false, primary default read-only) vs Administrador (true, secondary full access)
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState<boolean>(false);

  // Representative Form Modal state (Create & Edit)
  const [isRepFormOpen, setIsRepFormOpen] = useState(false);
  const [repToEdit, setRepToEdit] = useState<Representante | null>(null);

  const handleOpenCreateRep = () => {
    if (!isAdmin) {
      setIsAdminModalOpen(true);
      return;
    }
    setRepToEdit(null);
    setIsRepFormOpen(true);
  };

  const handleOpenEditRep = (rep: Representante) => {
    if (!isAdmin) {
      setIsAdminModalOpen(true);
      return;
    }
    setRepToEdit(rep);
    setIsRepFormOpen(true);
  };

  // Gerente/Coordinador Form Modal state (Create & Edit)
  const [isGdFormOpen, setIsGdFormOpen] = useState(false);
  const [gdToEdit, setGdToEdit] = useState<GerenteDistrito | null>(null);

  const handleOpenCreateGd = () => {
    if (!isAdmin) {
      setIsAdminModalOpen(true);
      return;
    }
    setGdToEdit(null);
    setIsGdFormOpen(true);
  };

  const handleOpenEditGd = (gd: GerenteDistrito) => {
    if (!isAdmin) {
      setIsAdminModalOpen(true);
      return;
    }
    setGdToEdit(gd);
    setIsGdFormOpen(true);
  };

  // Credencial Droguería Form Modal state (Create & Edit)
  const [isCredencialModalOpen, setIsCredencialModalOpen] = useState(false);
  const [credencialToEdit, setCredencialToEdit] = useState<CredencialDrogueria | null>(null);
  const [prefillCredContact, setPrefillCredContact] = useState<{
    contact: Representante | GerenteDistrito;
    isRep: boolean;
  } | null>(null);

  const handleOpenCreateCredencial = () => {
    if (!isAdmin) {
      setIsAdminModalOpen(true);
      return;
    }
    setCredencialToEdit(null);
    setPrefillCredContact(null);
    setIsCredencialModalOpen(true);
  };

  const handleOpenCreateCredencialForContact = (
    contact: Representante | GerenteDistrito,
    isRep: boolean
  ) => {
    if (!isAdmin) {
      setIsAdminModalOpen(true);
      return;
    }
    setCredencialToEdit(null);
    setPrefillCredContact({ contact, isRep });
    setIsCredencialModalOpen(true);
  };

  const handleOpenEditCredencial = (cred: CredencialDrogueria) => {
    if (!isAdmin) {
      setIsAdminModalOpen(true);
      return;
    }
    setPrefillCredContact(null);
    setCredencialToEdit(cred);
    setIsCredencialModalOpen(true);
  };

  // Live unified credentials view synchronized with Representantes & Gerentes/Coordinadores
  const unifiedCredencialesData = useMemo(() => {
    return unifyCredentialsWithDirectory(credencialesData, repsData, gdsData);
  }, [credencialesData, repsData, gdsData]);

  // Google Sheets integration state
  const [linkedSheet, setLinkedSheet] = useState<LinkedSpreadsheetInfo | null>(() => getLinkedSpreadsheetInfo());
  const [isPullSyncing, setIsPullSyncing] = useState(false);
  const [isSavingToSheets, setIsSavingToSheets] = useState(false);
  const [syncStats, setSyncStats] = useState<{ added: number; updated: number; unchanged: number; totalRemote: number } | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncToast, setSyncToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Auto-dismiss notification toast
  useEffect(() => {
    if (!syncToast) return;
    const timer = setTimeout(() => {
      setSyncToast(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [syncToast]);

  // Helper to get or connect the active canonical Google Sheets database
  const getActiveSpreadsheet = async (): Promise<LinkedSpreadsheetInfo | null> => {
    if (linkedSheet && linkedSheet.spreadsheetId) {
      return linkedSheet;
    }
    const storedSheet = getLinkedSpreadsheetInfo();
    if (storedSheet && storedSheet.spreadsheetId) {
      setLinkedSheet(storedSheet);
      return storedSheet;
    }
    const scriptUrl = getGoogleSheetsScriptUrl();
    if (scriptUrl) {
      return {
        spreadsheetId: scriptUrl,
        spreadsheetUrl: scriptUrl,
        title: CANONICAL_DATABASE_TITLE,
        sheetTabName: 'Representantes',
      };
    }
    const token = await getAccessToken();
    if (!token || token === 'local-token') return null;
    try {
      const canonical = await getOrCreateCanonicalSpreadsheet(
        repsDataRef.current,
        gdsDataRef.current,
        unifyCredentialsWithDirectory(credencialesDataRef.current, repsDataRef.current, gdsDataRef.current)
      );
      if (canonical) {
        setLinkedSheet(canonical);
        return canonical;
      }
    } catch (e) {
      console.warn('No se pudo resolver la hoja canónica activa en Google Sheets:', e);
    }
    return null;
  };

  // Determines whether a real remote write channel (Apps Script Web App or Google OAuth) is configured
  const hasRemoteWriteAccess = async (activeSheet: LinkedSpreadsheetInfo | null): Promise<boolean> => {
    const scriptUrl = getGoogleSheetsScriptUrl();
    if (scriptUrl) return true;
    if (activeSheet?.spreadsheetId && activeSheet.spreadsheetId.includes('script.google.com')) return true;
    if (activeSheet) {
      const token = await getAccessToken();
      if (token && token !== 'local-token') return true;
    }
    return false;
  };

  const handleSaveCredencial = async (savedCred: CredencialDrogueria) => {
    const prev = credencialesDataRef.current;
    const index = prev.findIndex((c) => c.id === savedCred.id);
    let updated: CredencialDrogueria[];
    if (index >= 0) {
      updated = [...prev];
      updated[index] = savedCred;
    } else {
      updated = [savedCred, ...prev];
    }
    credencialesDataRef.current = updated;
    setCredencialesData(updated);
    try {
      localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Error saving credencial to localStorage:', e);
    }

    const credAction: 'create' | 'update' = index >= 0 ? 'update' : 'create';
    const activeSheet = await getActiveSpreadsheet();
    const canWriteRemotely = await hasRemoteWriteAccess(activeSheet);
    if (canWriteRemotely) {
      const targetId = activeSheet?.spreadsheetId || getGoogleSheetsScriptUrl();
      try {
        await syncCredencialToSpreadsheet(targetId, savedCred);
        saveLocalCredMutation(savedCred, credAction, true);
        setSyncToast({
          type: 'success',
          message:
            index >= 0
              ? `Credencial de "${savedCred.representante}" (${savedCred.drogueria}) actualizada en Google Sheets.`
              : `Credencial de "${savedCred.representante}" (${savedCred.drogueria}) agregada en Google Sheets.`,
        });
      } catch (err: any) {
        console.warn('Error auto-syncing credencial to Google Sheets:', err);
        saveLocalCredMutation(savedCred, credAction, false);
        setSyncToast({
          type: 'error',
          message: `Credencial guardada localmente. Error en Google Sheets: ${err?.message || 'Error'}`,
        });
      }
    } else {
      saveLocalCredMutation(savedCred, credAction, false);
      setSyncToast({
        type: 'success',
        message:
          index >= 0
            ? `Credencial de "${savedCred.representante}" (${savedCred.drogueria}) actualizada.`
            : `Credencial de "${savedCred.representante}" (${savedCred.drogueria}) agregada.`,
      });
    }
  };

  const handleDeleteCredencial = async (credId: string) => {
    const credToDelete = credencialesDataRef.current.find((c) => c.id === credId);
    const updated = credencialesDataRef.current.filter((c) => c.id !== credId);
    credencialesDataRef.current = updated;
    setCredencialesData(updated);
    try {
      localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Error saving credenciales to localStorage:', e);
    }

    const activeSheet = await getActiveSpreadsheet();
    const canWriteRemotely = await hasRemoteWriteAccess(activeSheet);
    if (canWriteRemotely && credToDelete) {
      const targetId = activeSheet?.spreadsheetId || getGoogleSheetsScriptUrl();
      try {
        await deleteCredencialFromSpreadsheet(
          targetId,
          credId,
          credToDelete.drogueria,
          credToDelete.usuario,
          credToDelete.cedula,
          credToDelete.representante
        );
        saveLocalCredMutation(credToDelete, 'delete', true);
        setSyncToast({
          type: 'info',
          message: `Credencial de "${credToDelete.representante}" eliminada de Google Sheets.`,
        });
      } catch (e: any) {
        console.warn('Error removing credencial from Google Sheets:', e);
        saveLocalCredMutation(credToDelete, 'delete', false);
        setSyncToast({
          type: 'error',
          message: `Credencial eliminada localmente. Error en Google Sheets: ${e?.message || 'Error'}`,
        });
      }
    } else {
      if (credToDelete) saveLocalCredMutation(credToDelete, 'delete', false);
      setSyncToast({
        type: 'info',
        message: `Credencial${credToDelete ? ` de "${credToDelete.representante}"` : ''} eliminada.`,
      });
    }
  };

  const handleToggleCredencialStatus = async (credId: string) => {
    let updatedCred: CredencialDrogueria | null = null;
    const updated = credencialesDataRef.current.map((c) => {
      if (c.id === credId) {
        const currentIsActivo = isCredencialActive(c);
        const nextStatus = currentIsActivo ? 'Desactivado' : 'Activo';
        updatedCred = { ...c, estatus: nextStatus };
        return updatedCred;
      }
      return c;
    });
    credencialesDataRef.current = updated;
    setCredencialesData(updated);
    try {
      localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Error saving credenciales status to localStorage:', e);
    }

    if (updatedCred) {
      const credObj = updatedCred as CredencialDrogueria;
      const activeSheet = await getActiveSpreadsheet();
      const canWriteRemotely = await hasRemoteWriteAccess(activeSheet);
      if (canWriteRemotely) {
        const targetId = activeSheet?.spreadsheetId || getGoogleSheetsScriptUrl();
        try {
          await syncCredencialToSpreadsheet(targetId, credObj);
          saveLocalCredMutation(credObj, 'update', true);
          setSyncToast({
            type: credObj.estatus === 'Activo' ? 'success' : 'info',
            message: `Usuario "${credObj.representante}" marcado como ${credObj.estatus} en Google Sheets.`,
          });
        } catch (e: any) {
          console.warn('Error auto-syncing credencial status to Google Sheets:', e);
          saveLocalCredMutation(credObj, 'update', false);
          setSyncToast({
            type: 'error',
            message: `Estatus actualizado localmente. Error en Google Sheets: ${e?.message || 'Error'}`,
          });
        }
      } else {
        saveLocalCredMutation(credObj, 'update', false);
        setSyncToast({
          type: credObj.estatus === 'Activo' ? 'success' : 'info',
          message: `Usuario "${credObj.representante}" marcado como ${credObj.estatus}.`,
        });
      }
    }
  };

  const handleBatchToggleCredencialStatus = async (credIds: string[], newStatus: 'Activo' | 'Desactivado') => {
    const affectedCreds: CredencialDrogueria[] = [];
    const idSet = new Set(credIds);
    const updated = credencialesDataRef.current.map((c) => {
      if (idSet.has(c.id)) {
        const up = { ...c, estatus: newStatus };
        affectedCreds.push(up);
        return up;
      }
      return c;
    });
    credencialesDataRef.current = updated;
    setCredencialesData(updated);
    try {
      localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Error saving batch credenciales status to localStorage:', e);
    }

    const activeSheet = await getActiveSpreadsheet();
    const canWriteRemotely = await hasRemoteWriteAccess(activeSheet);
    if (canWriteRemotely && affectedCreds.length > 0) {
      const targetId = activeSheet?.spreadsheetId || getGoogleSheetsScriptUrl();
      try {
        for (const cred of affectedCreds) {
          await syncCredencialToSpreadsheet(targetId, cred);
          saveLocalCredMutation(cred, 'update', true);
        }
        setSyncToast({
          type: 'success',
          message: `${credIds.length} usuarios marcados como ${newStatus} en Google Sheets.`,
        });
      } catch (e: any) {
        console.warn('Error batch syncing credenciales to Google Sheets:', e);
        affectedCreds.forEach((cred) => saveLocalCredMutation(cred, 'update', false));
        setSyncToast({
          type: 'info',
          message: `${credIds.length} usuarios marcados como ${newStatus}.`,
        });
      }
    } else {
      affectedCreds.forEach((cred) => saveLocalCredMutation(cred, 'update', false));
      setSyncToast({
        type: 'info',
        message: `${credIds.length} usuarios marcados como ${newStatus}.`,
      });
    }
  };

  // Custom databases created by user to generate new menus
  const STORAGE_CUSTOM_DBS_KEY = 'calox_custom_databases_v1';
  const [customDatabases, setCustomDatabases] = useState<CustomDatabase[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CUSTOM_DBS_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error('Error loading custom databases from localStorage:', e);
    }
    return [];
  });

  const handleAddCustomDatabase = (db: CustomDatabase) => {
    const updated = [...customDatabases, db];
    setCustomDatabases(updated);
    try {
      localStorage.setItem(STORAGE_CUSTOM_DBS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Error saving custom databases to localStorage:', e);
    }
    setActiveTab(db.id);
    setSyncToast({
      type: 'success',
      message: `Menú "${db.name}" agregado exitosamente (${db.totalRows} registros).`,
    });
  };

  const handleDeleteCustomDatabase = (id: string) => {
    const updated = customDatabases.filter((d) => d.id !== id);
    setCustomDatabases(updated);
    try {
      localStorage.setItem(STORAGE_CUSTOM_DBS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Error deleting custom database from localStorage:', e);
    }
    if (activeTab === id) {
      setActiveTab('sheets');
    }
    setSyncToast({
      type: 'success',
      message: 'Menú eliminado correctamente.',
    });
  };

  const handleSyncCustomDatabase = async (id: string) => {
    const target = customDatabases.find((d) => d.id === id);
    if (!target || !target.spreadsheetId) return;
    setIsPullSyncing(true);
    try {
      const res = await fetchGenericSpreadsheet(target.spreadsheetId, target.sheetTabName);
      const updatedDb: CustomDatabase = {
        ...target,
        headers: res.headers,
        rows: res.rows,
        totalRows: res.rows.length,
        lastSyncedAt: new Date().toISOString(),
      };
      const updatedList = customDatabases.map((d) => (d.id === id ? updatedDb : d));
      setCustomDatabases(updatedList);
      localStorage.setItem(STORAGE_CUSTOM_DBS_KEY, JSON.stringify(updatedList));
      setSyncToast({
        type: 'success',
        message: `"${target.name}" sincronizado con éxito desde Google Sheets (${res.rows.length} registros).`,
      });
    } catch (err: any) {
      setSyncToast({
        type: 'error',
        message: err?.message || 'Error al sincronizar base de datos.',
      });
    } finally {
      setIsPullSyncing(false);
    }
  };

  // Recarga en tiempo real de datos desde Google Sheets (fetchData) sin caché
  const fetchData = async (
    sheetOverride?: LinkedSpreadsheetInfo,
    currentRepsOverride?: Representante[]
  ) => {
    const scriptUrl = getGoogleSheetsScriptUrl();
    const targetSheet =
      sheetOverride ||
      linkedSheet ||
      getLinkedSpreadsheetInfo() ||
      (scriptUrl
        ? {
            spreadsheetId: scriptUrl,
            spreadsheetUrl: scriptUrl,
            title: CANONICAL_DATABASE_TITLE,
            sheetTabName: 'Representantes',
          }
        : null);

    if (!targetSheet || !targetSheet.spreadsheetId) return null;
    setIsPullSyncing(true);
    setSyncError(null);
    lastSyncTimestampRef.current = Date.now();
    try {
      const baseReps = currentRepsOverride || repsDataRef.current;
      const [repsOutcome, gdsOutcome, credsOutcome] = await Promise.allSettled([
        pullRepsFromSpreadsheet(targetSheet.spreadsheetId, baseReps, targetSheet.sheetTabName),
        pullGdsFromSpreadsheet(targetSheet.spreadsheetId, gdsDataRef.current),
        pullCredencialesFromSpreadsheet(targetSheet.spreadsheetId, credencialesDataRef.current),
      ]);

      // Apply fresh Gerentes de Distrito if available
      if (gdsOutcome.status === 'fulfilled' && Array.isArray(gdsOutcome.value) && gdsOutcome.value.length > 0) {
        gdsDataRef.current = gdsOutcome.value;
        setGdsData(gdsOutcome.value);
        try {
          localStorage.setItem(STORAGE_GDS_KEY, JSON.stringify(gdsOutcome.value));
        } catch (e) {
          console.error('Error saving updated gds:', e);
        }
      }

      // Apply fresh Credenciales Droguerías if available
      if (credsOutcome.status === 'fulfilled' && Array.isArray(credsOutcome.value) && credsOutcome.value.length > 0) {
        credencialesDataRef.current = credsOutcome.value;
        setCredencialesData(credsOutcome.value);
        try {
          localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(credsOutcome.value));
        } catch (e) {
          console.error('Error saving updated credenciales:', e);
        }
      }

      if (repsOutcome.status === 'rejected') {
        throw repsOutcome.reason;
      }

      const result = repsOutcome.value;
      if (result.requiresAuth) {
        if (result.message) setSyncError(result.message);
        return null;
      }
      if (!Array.isArray(result.updatedReps) || (result.updatedReps.length === 0 && repsDataRef.current.length > 0)) {
        if (result.message) setSyncError(result.message);
        return null;
      }
      const sorted = sortRepsAlphabetically(normalizeRepUnits(result.updatedReps));
      repsDataRef.current = sorted;
      setRepsData(sorted);
      try {
        localStorage.setItem(STORAGE_REPS_KEY, JSON.stringify(sorted));
      } catch (e) {
        console.error('Error saving updated reps:', e);
      }
      setSyncStats(result.stats);
      const updatedInfo: LinkedSpreadsheetInfo = {
        ...targetSheet,
        title: CANONICAL_DATABASE_TITLE,
        lastSyncedAt: new Date().toISOString(),
      };
      setLinkedSheet(updatedInfo);
      setLinkedSpreadsheetInfo(updatedInfo);
      return sorted;
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      console.warn('Sincronización con Google Sheets pospuesta:', errMsg);
      setSyncError(errMsg);
      return null;
    } finally {
      setIsPullSyncing(false);
    }
  };

  // Carga de representantes en tiempo real (Re-fetch desde Google Sheets)
  const cargarRepresentantes = async (
    sheetOverride?: LinkedSpreadsheetInfo,
    currentRepsOverride?: Representante[]
  ) => {
    return await fetchData(sheetOverride, currentRepsOverride);
  };

  // Pull sync: wrapper around fetchData for manual and scheduled syncs
  const handlePullSync = async (silent: boolean = false, sheetOverride?: LinkedSpreadsheetInfo) => {
    const targetSheet = sheetOverride || linkedSheet || (await getActiveSpreadsheet());
    if (!targetSheet) {
      if (!silent) setActiveTab('sheets');
      return;
    }
    const sorted = await cargarRepresentantes(targetSheet);
    if (!silent && sorted) {
      setSyncToast({
        type: 'success',
        message: 'Directorio sincronizado exitosamente con Google Sheets.',
      });
    }
  };

  // Migrar todos los datos (Representantes, Líderes y Credenciales) a la hoja de Google Sheets de origen
  const handleMigrateAllToSheets = async (targetSheetOverride?: LinkedSpreadsheetInfo) => {
    const activeSheet = targetSheetOverride || (await getActiveSpreadsheet());
    const scriptUrl = getGoogleSheetsScriptUrl();
    const targetId = activeSheet?.spreadsheetId || scriptUrl;
    if (!targetId) {
      setSyncToast({
        type: 'error',
        message: 'Vincula tu hoja de Google Sheets de origen o configura la URL de Google Apps Script antes de migrar.',
      });
      return;
    }
    setIsSavingToSheets(true);
    try {
      const unifiedCreds = unifyCredentialsWithDirectory(
        credencialesDataRef.current,
        repsDataRef.current,
        gdsDataRef.current
      );
      const res = await migrateAllDataToSpreadsheet(
        targetId,
        repsDataRef.current,
        gdsDataRef.current,
        unifiedCreds,
        activeSheet?.sheetTabName || 'Representantes'
      );
      clearLocalMutationsForCategory('reps');
      clearLocalMutationsForCategory('gds');
      clearLocalMutationsForCategory('creds');
      if (activeSheet && activeSheet.title !== CANONICAL_DATABASE_TITLE) {
        const renamedSheet: LinkedSpreadsheetInfo = {
          ...activeSheet,
          title: CANONICAL_DATABASE_TITLE,
          lastSyncedAt: new Date().toISOString(),
        };
        setLinkedSpreadsheetInfo(renamedSheet);
        setLinkedSheet(renamedSheet);
      }
      setSyncToast({
        type: 'success',
        message: `¡Migración completada al Sheets de origen! (${res.migratedReps} representantes, ${res.migratedGds} líderes y ${res.migratedCreds} credenciales).`,
      });
    } catch (err: any) {
      console.error('Error migrando datos a Google Sheets:', err);
      setSyncToast({
        type: 'error',
        message: `Error al migrar al Sheets de origen: ${err?.message || 'Verifica permisos o el endpoint Apps Script.'}`,
      });
      throw err;
    } finally {
      setIsSavingToSheets(false);
    }
  };

  const applyLocalRepUpdate = (normalizedSavedRep: Representante): Representante[] => {
    const currentReps = repsDataRef.current;
    const index = currentReps.findIndex((r) => r.id === normalizedSavedRep.id);
    let updated: Representante[];
    if (index >= 0) {
      updated = [...currentReps];
      updated[index] = normalizedSavedRep;
    } else {
      updated = [normalizedSavedRep, ...currentReps];
    }
    const sorted = sortRepsAlphabetically(updated);
    repsDataRef.current = sorted;
    setRepsData(sorted);
    try {
      localStorage.setItem(STORAGE_REPS_KEY, JSON.stringify(sorted));
    } catch (e) {
      console.error('Error saving to localStorage:', e);
    }

    setSelectedContact((current) => {
      if (current && (current as Representante).id === normalizedSavedRep.id) {
        return normalizedSavedRep;
      }
      return current;
    });

    return sorted;
  };

  const handleSaveRep = async (
    savedRep: Representante,
    _syncToSheets: boolean = true,
    originalRep?: Representante
  ) => {
    const normalizedSavedRep: Representante = {
      ...savedRep,
      unidadNegocio: getMappedUnit(savedRep.unidadNegocio),
    };

    const existingRep = originalRep || repsDataRef.current.find((r) => r.id === normalizedSavedRep.id);
    const isEdit = Boolean(existingRep);

    setIsSavingToSheets(true);
    try {
      // 1. Actualizar estado local inmediatamente
      applyLocalRepUpdate(normalizedSavedRep);

      // 1b. Propagar cambios a credenciales de droguerías vinculadas
      const { updatedCreds, affectedCreds } = propagateContactUpdateToCredentials(
        credencialesDataRef.current,
        normalizedSavedRep,
        existingRep,
        true,
        false
      );
      if (affectedCreds.length > 0) {
        credencialesDataRef.current = updatedCreds;
        setCredencialesData(updatedCreds);
        try {
          localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(updatedCreds));
        } catch (e) {
          console.error('Error saving unified credenciales to localStorage:', e);
        }
      }

      // 2. Sincronizar con Google Sheets de origen
      const activeSheet = await getActiveSpreadsheet();
      const scriptUrl = getGoogleSheetsScriptUrl();
      const hasRemoteWriteEndpoint = await hasRemoteWriteAccess(activeSheet);
      if (hasRemoteWriteEndpoint) {
        const targetSpreadsheetId = activeSheet?.spreadsheetId || scriptUrl;
        const targetTabName = activeSheet?.sheetTabName || 'Representantes';
        await syncRepToSpreadsheet(
          targetSpreadsheetId,
          normalizedSavedRep,
          targetTabName,
          existingRep,
          isEdit
        );
        saveLocalRepMutation(normalizedSavedRep, isEdit ? 'update' : 'create', existingRep, true);
        setSyncToast({
          type: 'success',
          message: isEdit
            ? `"${savedRep.nombre}" actualizado y sincronizado en Google Sheets.`
            : `"${savedRep.nombre}" registrado y sincronizado en Google Sheets.`,
        });
      } else {
        saveLocalRepMutation(normalizedSavedRep, isEdit ? 'update' : 'create', existingRep, false);
        setSyncToast({
          type: 'success',
          message: isEdit
            ? `"${savedRep.nombre}" actualizado en el directorio.`
            : `"${savedRep.nombre}" registrado en el directorio.`,
        });
      }
    } catch (err: any) {
      console.error('Error saving representative to Google Sheets:', err);
      saveLocalRepMutation(normalizedSavedRep, isEdit ? 'update' : 'create', existingRep, false);
      setSyncToast({
        type: 'error',
        message: `Guardado localmente. Error al sincronizar en Google Sheets: ${err?.message || 'Error de conexión'}`,
      });
    } finally {
      setIsSavingToSheets(false);
    }
  };

  const handleDeleteRep = async (repId: string) => {
    const repToDelete = repsDataRef.current.find((r) => r.id === repId);
    setIsSavingToSheets(true);

    const updatedLocalReps = sortRepsAlphabetically(
      repsDataRef.current.filter((r) => r.id !== repId)
    );
    repsDataRef.current = updatedLocalReps;
    setRepsData(updatedLocalReps);
    try {
      localStorage.setItem(STORAGE_REPS_KEY, JSON.stringify(updatedLocalReps));
    } catch (e) {
      console.error('Error saving to localStorage:', e);
    }
    setSelectedContact((current) => {
      if (current && (current as Representante).id === repId) {
        return null;
      }
      return current;
    });

    try {
      const activeSheet = await getActiveSpreadsheet();
      const scriptUrl = getGoogleSheetsScriptUrl();
      const hasRemoteWriteEndpoint = await hasRemoteWriteAccess(activeSheet);
      if (hasRemoteWriteEndpoint && repToDelete) {
        const targetSpreadsheetId = activeSheet?.spreadsheetId || scriptUrl;
        const targetTabName = activeSheet?.sheetTabName || 'Representantes';
        await deleteRepFromSpreadsheet(
          targetSpreadsheetId,
          repId,
          repToDelete.cedula,
          repToDelete.nombre,
          targetTabName
        );
        saveLocalRepMutation(repToDelete, 'delete', repToDelete, true);
        setSyncToast({
          type: 'info',
          message: `"${repToDelete?.nombre || 'Representante'}" eliminado de Google Sheets.`,
        });
      } else {
        if (repToDelete) {
          saveLocalRepMutation(repToDelete, 'delete', repToDelete, false);
        }
        setSyncToast({
          type: 'info',
          message: `"${repToDelete?.nombre || 'Representante'}" eliminado del directorio.`,
        });
      }
    } catch (e: any) {
      console.error('Error deleting rep from Google Sheets:', e);
      if (repToDelete) {
        saveLocalRepMutation(repToDelete, 'delete', repToDelete, false);
      }
      setSyncToast({
        type: 'error',
        message: `Eliminado localmente. Error en Google Sheets: ${e?.message || 'Error de conexión'}`,
      });
    } finally {
      setIsSavingToSheets(false);
    }
  };

  const handleToggleRepStatus = async (rep: Representante) => {
    const isCurrentlyActive = (rep.status || 'ACTIVO').toUpperCase() === 'ACTIVO';
    const newStatus = isCurrentlyActive ? 'INACTIVO' : 'ACTIVO';
    const updatedRep: Representante = { ...rep, status: newStatus };

    const updatedLocalReps = sortRepsAlphabetically(
      repsDataRef.current.map((r) => (r.id === rep.id ? updatedRep : r))
    );
    repsDataRef.current = updatedLocalReps;
    setRepsData(updatedLocalReps);
    try {
      localStorage.setItem(STORAGE_REPS_KEY, JSON.stringify(updatedLocalReps));
    } catch (e) {
      console.error('Error saving reps to localStorage:', e);
    }

    // Sincronizar estatus de credenciales vinculadas con el estado del representante
    const { updatedCreds, affectedCreds } = propagateContactUpdateToCredentials(
      credencialesDataRef.current,
      updatedRep,
      rep,
      true,
      true
    );
    if (affectedCreds.length > 0) {
      credencialesDataRef.current = updatedCreds;
      setCredencialesData(updatedCreds);
      try {
        localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(updatedCreds));
      } catch (e) {
        console.error('Error saving unified credenciales status:', e);
      }
    }

    try {
      const activeSheet = await getActiveSpreadsheet();
      const scriptUrl = getGoogleSheetsScriptUrl();
      const hasRemoteWriteEndpoint = await hasRemoteWriteAccess(activeSheet);
      if (hasRemoteWriteEndpoint) {
        const targetSpreadsheetId = activeSheet?.spreadsheetId || scriptUrl;
        const targetTabName = activeSheet?.sheetTabName || 'Representantes';
        await syncRepToSpreadsheet(targetSpreadsheetId, updatedRep, targetTabName, rep, true);
        saveLocalRepMutation(updatedRep, 'update', rep, true);
        setSyncToast({
          type: newStatus === 'ACTIVO' ? 'success' : 'info',
          message: `"${rep.nombre}" ahora está ${newStatus} (sincronizado en Google Sheets).`,
        });
      } else {
        saveLocalRepMutation(updatedRep, 'update', rep, false);
        setSyncToast({
          type: newStatus === 'ACTIVO' ? 'success' : 'info',
          message: `"${rep.nombre}" ahora está ${newStatus}.`,
        });
      }
    } catch (e: any) {
      console.error('Error syncing rep status to Google Sheets:', e);
      saveLocalRepMutation(updatedRep, 'update', rep, false);
      setSyncToast({
        type: 'error',
        message: `Estatus actualizado localmente. Error en Google Sheets: ${e?.message || 'Error de conexión'}`,
      });
    }
  };

  // Funciones específicas para manipulación de representantes
  const agregarRepresentante = async (nuevoRep: Representante) => {
    return await handleSaveRep(nuevoRep, true);
  };

  const editarRepresentante = async (repEditado: Representante) => {
    return await handleSaveRep(repEditado, true);
  };

  const eliminarRepresentante = async (repId: string) => {
    return await handleDeleteRep(repId);
  };

  const handleSaveGd = async (
    updatedGd: GerenteDistrito,
    updateAssignedReps: boolean,
    originalName?: string
  ) => {
    const currentGds = gdsDataRef.current;
    const exists = currentGds.some((g) => g.id === updatedGd.id);
    const newGds = exists
      ? currentGds.map((g) => (g.id === updatedGd.id ? updatedGd : g))
      : [...currentGds, updatedGd];

    gdsDataRef.current = newGds;
    setGdsData(newGds);
    try {
      localStorage.setItem(STORAGE_GDS_KEY, JSON.stringify(newGds));
    } catch (e) {
      console.error('Error saving gds to localStorage:', e);
    }

    // Cascade update to matching representatives if name changed
    const cascadedReps: Representante[] = [];
    let updatedRepsList: Representante[] = repsDataRef.current;
    if (originalName && updateAssignedReps && originalName.toUpperCase() !== updatedGd.nombre.toUpperCase()) {
      updatedRepsList = repsDataRef.current.map((rep) => {
        if (matchGerenteOrCoord(rep.gerenteDistrito, originalName)) {
          const cascaded = { ...rep, gerenteDistrito: updatedGd.nombre };
          cascadedReps.push(cascaded);
          return cascaded;
        }
        return rep;
      });
      if (cascadedReps.length > 0) {
        repsDataRef.current = updatedRepsList;
        setRepsData(updatedRepsList);
        try {
          localStorage.setItem(STORAGE_REPS_KEY, JSON.stringify(updatedRepsList));
        } catch (e) {
          console.error('Error saving cascaded reps to localStorage:', e);
        }
      }
    }

    // Update selectedContact if open
    setSelectedContact((current) => {
      if (current && (current as GerenteDistrito).id === updatedGd.id) {
        return updatedGd;
      }
      return current;
    });

    // Propagar cambios de líder a credenciales de droguerías vinculadas
    const existingGd = currentGds.find((g) => g.id === updatedGd.id);
    const { updatedCreds, affectedCreds } = propagateContactUpdateToCredentials(
      credencialesDataRef.current,
      updatedGd,
      existingGd,
      false,
      false
    );
    if (affectedCreds.length > 0) {
      credencialesDataRef.current = updatedCreds;
      setCredencialesData(updatedCreds);
      try {
        localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(updatedCreds));
      } catch (e) {
        console.error('Error saving unified GD credenciales:', e);
      }
    }

    const gdAction: 'create' | 'update' = exists ? 'update' : 'create';
    try {
      const activeSheet = await getActiveSpreadsheet();
      const canWriteRemotely = await hasRemoteWriteAccess(activeSheet);
      if (canWriteRemotely) {
        const targetId = activeSheet?.spreadsheetId || getGoogleSheetsScriptUrl();
        await syncGdToSpreadsheet(targetId, updatedGd, undefined, originalName);
        saveLocalGdMutation(updatedGd, gdAction, originalName, true);
        setSyncToast({
          type: 'success',
          message: exists
            ? `Líder "${updatedGd.nombre}" actualizado en Google Sheets.`
            : `Líder "${updatedGd.nombre}" agregado en Google Sheets.`,
        });
      } else {
        saveLocalGdMutation(updatedGd, gdAction, originalName, false);
        setSyncToast({
          type: 'success',
          message: exists
            ? `Líder "${updatedGd.nombre}" actualizado.`
            : `Líder "${updatedGd.nombre}" agregado.`,
        });
      }
    } catch (e: any) {
      console.error('Error saving GD to Google Sheets:', e);
      saveLocalGdMutation(updatedGd, gdAction, originalName, false);
      setSyncToast({
        type: 'error',
        message: `Líder guardado localmente. Error en Google Sheets: ${e?.message || 'Error de conexión'}`,
      });
    }
  };

  const handleDeleteGd = async (gdId: string) => {
    const gdToDelete = gdsDataRef.current.find((g) => g.id === gdId);
    const updated = gdsDataRef.current.filter((g) => g.id !== gdId);
    gdsDataRef.current = updated;
    setGdsData(updated);
    try {
      localStorage.setItem(STORAGE_GDS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Error deleting gd from localStorage:', e);
    }
    setSelectedContact((current) => {
      if (current && (current as GerenteDistrito).id === gdId) {
        return null;
      }
      return current;
    });

    try {
      const activeSheet = await getActiveSpreadsheet();
      const canWriteRemotely = await hasRemoteWriteAccess(activeSheet);
      if (canWriteRemotely && gdToDelete) {
        const targetId = activeSheet?.spreadsheetId || getGoogleSheetsScriptUrl();
        await deleteGdFromSpreadsheet(targetId, gdId, gdToDelete.cedula, gdToDelete.nombre);
        saveLocalGdMutation(gdToDelete, 'delete', gdToDelete.nombre, true);
        setSyncToast({
          type: 'info',
          message: `Líder "${gdToDelete?.nombre || ''}" eliminado de Google Sheets.`,
        });
      } else {
        if (gdToDelete) {
          saveLocalGdMutation(gdToDelete, 'delete', gdToDelete.nombre, false);
        }
        setSyncToast({
          type: 'info',
          message: `Líder "${gdToDelete?.nombre || ''}" eliminado.`,
        });
      }
    } catch (e: any) {
      console.error('Error deleting GD from Google Sheets:', e);
      if (gdToDelete) {
        saveLocalGdMutation(gdToDelete, 'delete', gdToDelete.nombre, false);
      }
      setSyncToast({
        type: 'error',
        message: `Eliminado localmente. Error en Google Sheets: ${e?.message || 'Error'}`,
      });
    }
  };

  const handleToggleGdStatus = async (gd: GerenteDistrito) => {
    const isCurrentlyActive = (gd.status || 'ACTIVO').toUpperCase() === 'ACTIVO';
    const newStatus = isCurrentlyActive ? 'INACTIVO' : 'ACTIVO';
    const updatedGd: GerenteDistrito = { ...gd, status: newStatus };
    const updated = gdsDataRef.current.map((g) => (g.id === gd.id ? updatedGd : g));
    gdsDataRef.current = updated;
    setGdsData(updated);
    try {
      localStorage.setItem(STORAGE_GDS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Error saving gds to localStorage:', e);
    }

    // Sincronizar estatus de credenciales vinculadas con el estado del líder
    const { updatedCreds, affectedCreds } = propagateContactUpdateToCredentials(
      credencialesDataRef.current,
      updatedGd,
      gd,
      false,
      true
    );
    if (affectedCreds.length > 0) {
      credencialesDataRef.current = updatedCreds;
      setCredencialesData(updatedCreds);
      try {
        localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(updatedCreds));
      } catch (e) {
        console.error('Error saving unified GD credenciales status:', e);
      }
    }

    try {
      const activeSheet = await getActiveSpreadsheet();
      const canWriteRemotely = await hasRemoteWriteAccess(activeSheet);
      if (canWriteRemotely) {
        const targetId = activeSheet?.spreadsheetId || getGoogleSheetsScriptUrl();
        await syncGdToSpreadsheet(targetId, updatedGd);
        saveLocalGdMutation(updatedGd, 'update', gd.nombre, true);
        setSyncToast({
          type: newStatus === 'ACTIVO' ? 'success' : 'info',
          message: `Líder "${gd.nombre}" ahora está ${newStatus} (sincronizado en Google Sheets).`,
        });
      } else {
        saveLocalGdMutation(updatedGd, 'update', gd.nombre, false);
        setSyncToast({
          type: newStatus === 'ACTIVO' ? 'success' : 'info',
          message: `Líder "${gd.nombre}" ahora está ${newStatus}.`,
        });
      }
    } catch (e: any) {
      console.error('Error syncing GD status to Google Sheets:', e);
      saveLocalGdMutation(updatedGd, 'update', gd.nombre, false);
      setSyncToast({
        type: 'error',
        message: `Estatus actualizado localmente. Error en Google Sheets: ${e?.message || 'Error'}`,
      });
    }
  };

  const handleImportDataBundle = async (bundle: {
    reps?: Representante[];
    gds?: GerenteDistrito[];
    credenciales?: CredencialDrogueria[];
  }) => {
    const importedParts: string[] = [];

    if (Array.isArray(bundle.reps) && bundle.reps.length > 0) {
      const normalized = sortRepsAlphabetically(normalizeRepUnits(bundle.reps));
      repsDataRef.current = normalized;
      setRepsData(normalized);
      try {
        localStorage.setItem(STORAGE_REPS_KEY, JSON.stringify(normalized));
        localStorage.setItem(STORAGE_REPS_HASH_KEY, BUNDLE_REPS_HASH);
        clearLocalMutationsForCategory('reps');
      } catch {}
      importedParts.push(`${normalized.length} representantes`);
    }
    if (Array.isArray(bundle.gds) && bundle.gds.length > 0) {
      gdsDataRef.current = bundle.gds;
      setGdsData(bundle.gds);
      try {
        localStorage.setItem(STORAGE_GDS_KEY, JSON.stringify(bundle.gds));
        localStorage.setItem(STORAGE_GDS_HASH_KEY, BUNDLE_GDS_HASH);
        clearLocalMutationsForCategory('gds');
      } catch {}
      importedParts.push(`${bundle.gds.length} líderes`);
    }
    if (Array.isArray(bundle.credenciales) && bundle.credenciales.length > 0) {
      credencialesDataRef.current = bundle.credenciales;
      setCredencialesData(bundle.credenciales);
      try {
        localStorage.setItem(STORAGE_CREDENCIALES_KEY, JSON.stringify(bundle.credenciales));
        localStorage.setItem(STORAGE_CREDS_HASH_KEY, BUNDLE_CREDS_HASH);
        clearLocalMutationsForCategory('creds');
      } catch {}
      importedParts.push(`${bundle.credenciales.length} credenciales`);
    }
    if (importedParts.length > 0) {
      setSyncToast({
        type: 'success',
        message: `Respaldo importado exitosamente: ${importedParts.join(', ')}.`,
      });
    }
  };

  const handleResetRepsData = async () => {
    const resetSorted = sortRepsAlphabetically(normalizeRepUnits(rawReps as Representante[]));
    repsDataRef.current = resetSorted;
    setRepsData(resetSorted);
    try {
      localStorage.setItem(STORAGE_VERSION_KEY, CURRENT_DATA_VERSION);
      localStorage.setItem(STORAGE_REPS_HASH_KEY, BUNDLE_REPS_HASH);
      localStorage.setItem(STORAGE_REPS_KEY, JSON.stringify(resetSorted));
      clearLocalMutationsForCategory('reps');
    } catch (e) {
      console.error('Error resetting reps:', e);
    }
  };

  // Auth state
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initAuth(
      (currentUser) => {
        setUser(currentUser);
      },
      () => {
        setUser(null);
      }
    );
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const res = await googleSignIn();
      if (res?.user) {
        setUser(res.user);
      }
    } catch (err: any) {
      console.info('Aviso de inicio de sesión:', err?.message || err);
      const isCancelled =
        err?.message?.includes('cancelado') ||
        err?.message?.includes('popup') ||
        err?.message?.includes('closed');
      setLoginError(
        isCancelled
          ? 'La ventana de Google fue cerrada o cancelada. Puedes volver a intentarlo o usar el Modo Directo.'
          : (err?.message || 'Error al conectar con Google.')
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      setUser(null);
      setLoginError(null);
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  // Auto-connect and auto-sync logic
  const [isAutoConnecting, setIsAutoConnecting] = useState(false);
  const initialAutoSyncTriggeredRef = useRef(false);

  // One-click automatic connection: authenticates, binds to canonical spreadsheet database, and syncs
  const handleAutoConnect = async () => {
    setIsAutoConnecting(true);
    setLoginError(null);
    try {
      let currentUser = user;
      if (!currentUser) {
        const res = await googleSignIn();
        if (res?.user) {
          currentUser = res.user;
          setUser(res.user);
        }
      }
      if (!currentUser) throw new Error('No se pudo verificar la sesión de Google.');

      // Resolve the permanent canonical database sheet
      const canonical = await getOrCreateCanonicalSpreadsheet(repsData, gdsData, unifiedCredencialesData);
      setLinkedSheet(canonical);
      await handlePullSync(false, canonical);
      setSyncToast({
        type: 'success',
        message: `Conexión automática exitosa con "${canonical.title}". Sincronización continua activa.`,
      });
    } catch (err: any) {
      console.error('Auto-connect error:', err);
      setSyncToast({
        type: 'error',
        message: err.message || 'Error al conectar con Google Sheets.',
      });
    } finally {
      setIsAutoConnecting(false);
    }
  };

  // Carga en tiempo real: consulta desde el cliente (client-side fetch) en el useEffect principal al cargar la pantalla
  useEffect(() => {
    const initialSheet = getLinkedSpreadsheetInfo();
    const scriptUrl = getGoogleSheetsScriptUrl();
    if (initialSheet && initialSheet.spreadsheetId) {
      fetchData(initialSheet);
    } else if (scriptUrl) {
      fetchData({
        spreadsheetId: scriptUrl,
        spreadsheetUrl: scriptUrl,
        title: CANONICAL_DATABASE_TITLE,
        sheetTabName: 'Representantes',
      });
    }
  }, []);

  // 1. Silent automatic sync on startup when user & linked sheet are detected
  useEffect(() => {
    if (!user) return;

    if (!linkedSheet) {
      // Auto-bind canonical sheet if user is logged in
      getOrCreateCanonicalSpreadsheet(repsData, gdsData, unifiedCredencialesData)
        .then((sheet) => {
          setLinkedSheet(sheet);
          return handlePullSync(true, sheet);
        })
        .catch((e) => console.warn('Could not auto-bind canonical database:', e));
    } else if (!initialAutoSyncTriggeredRef.current) {
      initialAutoSyncTriggeredRef.current = true;
      handlePullSync(true, linkedSheet);
    }
  }, [user, linkedSheet]);

  // 2. Periodic background auto-sync every 2 minutes (works with Apps Script, public sheet, or OAuth)
  useEffect(() => {
    const hasSource = Boolean(linkedSheet?.spreadsheetId || getGoogleSheetsScriptUrl());
    if (!hasSource) return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        handlePullSync(true, linkedSheet || undefined);
      }
    }, 120000);
    return () => clearInterval(interval);
  }, [linkedSheet, user]);

  // 3. Auto-sync on window focus or tab becoming visible (throttled to avoid duplicate requests)
  useEffect(() => {
    const triggerFreshSync = () => {
      const hasSource = Boolean(linkedSheet?.spreadsheetId || getGoogleSheetsScriptUrl());
      if (!hasSource) return;
      if (Date.now() - lastSyncTimestampRef.current < 5000) return;
      handlePullSync(true, linkedSheet || undefined);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerFreshSync();
      }
    };
    window.addEventListener('focus', triggerFreshSync);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', triggerFreshSync);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [linkedSheet, user]);

  // Contabilizar ÚNICAMENTE representantes y líderes activos
  const activeRepsData = useMemo(() => {
    return repsData.filter((r) => isRepActive(r));
  }, [repsData]);

  const activeGdsData = useMemo(() => {
    return gdsData.filter((g) => isGdActive(g));
  }, [gdsData]);

  // Team counts lookup: manager name -> number of reps (with alias and canonical matching, ONLY active reps)
  const teamCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    gdsData.forEach((gd) => {
      counts[gd.nombre.trim()] = 0;
    });
    activeRepsData.forEach((rep) => {
      const mgr = rep.gerenteDistrito?.trim();
      if (!mgr) return;
      const matched = gdsData.find((gd) => matchGerenteOrCoord(mgr, gd.nombre));
      if (matched) {
        counts[matched.nombre.trim()] = (counts[matched.nombre.trim()] || 0) + 1;
      } else {
        counts[mgr] = (counts[mgr] || 0) + 1;
      }
    });
    return counts;
  }, [activeRepsData, gdsData]);

  // Total baseline counts by category (ONLY active reps)
  const totalComerciales = useMemo(() => {
    return activeRepsData.filter((r) => isRepComercial(r)).length;
  }, [activeRepsData]);

  const totalVisitaMedica = useMemo(() => {
    return activeRepsData.filter((r) => !isRepComercial(r)).length;
  }, [activeRepsData]);

  const countGerentesDistrito = useMemo(() => {
    return activeGdsData.filter((g) => g.cargo.toUpperCase().includes('GERENTE')).length;
  }, [activeGdsData]);

  const countCoordinadores = useMemo(() => {
    return activeGdsData.filter((g) => g.cargo.toUpperCase().includes('COORDINADOR')).length;
  }, [activeGdsData]);

  // Tipo de Representante options with counts (ONLY active reps)
  const typeSelectOptions = useMemo(() => {
    return [
      { label: 'Comerciales', value: 'Comerciales', count: totalComerciales },
      { label: 'Visita Médica', value: 'Visita Médica', count: totalVisitaMedica },
    ];
  }, [totalComerciales, totalVisitaMedica]);

  // Region options with counts (ONLY active reps)
  const regionSelectOptions = useMemo(() => {
    return REGION_OPTIONS.map((reg) => {
      const count = activeRepsData.filter((r) => getCleanRegion(r.region) === reg).length;
      return { label: reg, value: reg, count };
    });
  }, [activeRepsData]);

  // Unit options with counts (ONLY active reps)
  const unitSelectOptions = useMemo(() => {
    return UNIDADES_OPTIONS.map((unit) => {
      const count = activeRepsData.filter((r) => getMappedUnit(r.unidadNegocio) === unit).length;
      return { label: unit, value: unit, count };
    });
  }, [activeRepsData]);

  // Dynamic list of GDs and Coordinadores
  const currentGerentesList = useMemo(() => {
    const fromGds = activeGdsData
      .filter((g) => g.cargo.toUpperCase().includes('GERENTE'))
      .map((g) => g.nombre.trim());
    return Array.from(new Set([...fromGds, ...GERENTES_DISTRITO_OPTIONS]));
  }, [activeGdsData]);

  const currentCoordinadoresList = useMemo(() => {
    const fromCoords = activeGdsData
      .filter((g) => g.cargo.toUpperCase().includes('COORDINADOR'))
      .map((g) => g.nombre.trim());
    return Array.from(new Set([...fromCoords, ...COORDINADORES_OPTIONS]));
  }, [activeGdsData]);

  // Gerente de Distrito options with counts (ONLY active reps)
  const gerenteSelectOptions = useMemo(() => {
    return currentGerentesList.map((g) => {
      const count = activeRepsData.filter((r) => matchGerenteOrCoord(r.gerenteDistrito, g)).length;
      return { label: g, value: g, count };
    });
  }, [activeRepsData, currentGerentesList]);

  // Coordinador options with counts (ONLY active reps)
  const coordinadorSelectOptions = useMemo(() => {
    return currentCoordinadoresList.map((c) => {
      const count = activeRepsData.filter((r) => matchGerenteOrCoord(r.gerenteDistrito, c)).length;
      return { label: c, value: c, count };
    });
  }, [activeRepsData, currentCoordinadoresList]);

  // Fecha de Ingreso: Año de ingreso options with counts (ONLY active reps)
  const dateYearSelectOptions = useMemo(() => {
    const yearCounts: Record<string, number> = {};
    activeRepsData.forEach((rep) => {
      const parts = (rep.fechaIngreso || '').trim().split('/');
      const year = parts.length === 3 ? parts[2] : '';
      if (year) {
        yearCounts[year] = (yearCounts[year] || 0) + 1;
      }
    });
    return Object.keys(yearCounts)
      .sort((a, b) => Number(b) - Number(a))
      .map((year) => ({
        label: year,
        value: year,
        count: yearCounts[year],
      }));
  }, [activeRepsData]);

  // Filtered Reps (Multi-select) sorted alphabetically by name
  const filteredReps = useMemo(() => {
    const filtered = repsData.filter((rep) => {
      // 0. Tipo de Representante filter (multi-select: 'Comerciales', 'Visita Médica')
      if (selectedTypes.length > 0) {
        const isComercial = isRepComercial(rep);
        const matchesComercial = selectedTypes.includes('Comerciales') && isComercial;
        const matchesVisita = selectedTypes.includes('Visita Médica') && !isComercial;
        if (!matchesComercial && !matchesVisita) {
          return false;
        }
      }

      // 1. Region filter (multi-select)
      if (selectedRegions.length > 0) {
        const cleanReg = getCleanRegion(rep.region);
        if (!selectedRegions.includes(cleanReg)) {
          return false;
        }
      }

      // 2. Unit filter (multi-select)
      if (selectedUnits.length > 0) {
        const mappedUnit = getMappedUnit(rep.unidadNegocio);
        if (!selectedUnits.includes(mappedUnit)) {
          return false;
        }
      }

      // 3. Manager / Coordinator filters (multi-select)
      if (selectedGerentes.length > 0 && selectedCoordinadores.length === 0) {
        const matchesG = selectedGerentes.some((g) => matchGerenteOrCoord(rep.gerenteDistrito, g));
        if (!matchesG) return false;
      } else if (selectedCoordinadores.length > 0 && selectedGerentes.length === 0) {
        const matchesC = selectedCoordinadores.some((c) => matchGerenteOrCoord(rep.gerenteDistrito, c));
        if (!matchesC) return false;
      } else if (selectedGerentes.length > 0 && selectedCoordinadores.length > 0) {
        const matchesG = selectedGerentes.some((g) => matchGerenteOrCoord(rep.gerenteDistrito, g));
        const matchesC = selectedCoordinadores.some((c) => matchGerenteOrCoord(rep.gerenteDistrito, c));
        if (!matchesG && !matchesC) return false;
      }

      // 4. Fecha de Ingreso: Filtrado por Años seleccionados
      if (selectedDateYears.length > 0) {
        const parts = (rep.fechaIngreso || '').trim().split('/');
        const year = parts.length === 3 ? parts[2] : '';
        if (!selectedDateYears.includes(year)) {
          return false;
        }
      }

      // 5. Fecha de Ingreso: Rango de Fechas específico (Desde / Hasta)
      if (dateStart || dateEnd) {
        const repDateStr = (rep.fechaIngreso || '').trim();
        const parts = repDateStr.split('/');
        if (parts.length === 3) {
          // DD/MM/YYYY -> YYYY-MM-DD
          const repIso = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
          if (dateStart && repIso < dateStart) return false;
          if (dateEnd && repIso > dateEnd) return false;
        } else if (dateStart || dateEnd) {
          return false;
        }
      }

      // 6. Search term
      if (searchTerm) {
        const terms = searchTerm.toLowerCase().trim().split(/\s+/).filter(Boolean);
        const searchableText = `${rep.nombre} ${rep.cedula} ${rep.ciudad} ${rep.estado} ${rep.region} ${getMappedUnit(rep.unidadNegocio)} ${rep.gerenteDistrito} ${rep.codigoSector} ${rep.telefono} ${rep.correo} ${rep.fechaIngreso || ''}`.toLowerCase();
        const allTermsMatch = terms.every((t) => searchableText.includes(t));
        if (!allTermsMatch) return false;
      }

      return true;
    });
    return sortRepsAlphabetically(filtered);
  }, [
    repsData,
    searchTerm,
    selectedTypes,
    selectedRegions,
    selectedUnits,
    selectedGerentes,
    selectedCoordinadores,
    selectedDateYears,
    dateStart,
    dateEnd,
  ]);


  // Segmented filtered representatives
  const repsComerciales = useMemo(() => {
    return filteredReps.filter((r) => isRepComercial(r));
  }, [filteredReps]);

  const repsVisitaMedica = useMemo(() => {
    return filteredReps.filter((r) => !isRepComercial(r));
  }, [filteredReps]);

  // Business Unit Segmentation (La Sante, Pharmetique, OTC)
  const isPharmetiqueRep = (r: Representante): boolean => {
    const mapped = getMappedUnit(r.unidadNegocio);
    return (
      mapped === 'LINEA 1' ||
      mapped === 'LINEA 2' ||
      mapped === 'LINEA 3' ||
      mapped === 'LINEA HIBRIDA 1' ||
      mapped === 'LINEA HIBRIDA 2' ||
      mapped === 'LINEA HIBRIDA 3'
    );
  };

  const totalLaSante = useMemo(() => {
    return activeRepsData.filter((r) => getMappedUnit(r.unidadNegocio) === 'LA SANTE').length;
  }, [activeRepsData]);

  const totalPharmetique = useMemo(() => {
    return activeRepsData.filter((r) => isPharmetiqueRep(r)).length;
  }, [activeRepsData]);

  const totalOtc = useMemo(() => {
    return activeRepsData.filter((r) => getMappedUnit(r.unidadNegocio) === 'OTC').length;
  }, [activeRepsData]);

  const repsLaSante = useMemo(() => {
    return filteredReps.filter((r) => getMappedUnit(r.unidadNegocio) === 'LA SANTE');
  }, [filteredReps]);

  const repsPharmetique = useMemo(() => {
    return filteredReps.filter((r) => isPharmetiqueRep(r));
  }, [filteredReps]);

  const repsOtc = useMemo(() => {
    return filteredReps.filter((r) => getMappedUnit(r.unidadNegocio) === 'OTC');
  }, [filteredReps]);

  // Filtered GDs (in the Gerentes tab, filters were removed; search applies)
  const filteredGds = useMemo(() => {
    return gdsData.filter((gd) => {
      // Search term
      if (searchTerm) {
        const terms = searchTerm.toLowerCase().trim().split(/\s+/).filter(Boolean);
        const searchableText = `${gd.nombre} ${gd.cedula} ${gd.cargo} ${gd.region} ${gd.ciudad || ''} ${gd.estado || ''} ${gd.supervisor} ${gd.telefono} ${gd.correo} ${gd.codigoSector}`.toLowerCase();
        const allTermsMatch = terms.every((t) => searchableText.includes(t));
        if (!allTermsMatch) return false;
      }

      return true;
    });
  }, [gdsData, searchTerm]);

  // Actions
  const handleClearFilters = () => {
    setSearchTerm('');
    setSelectedTypes([]);
    setSelectedRegions([]);
    setSelectedUnits([]);
    setSelectedGerentes([]);
    setSelectedCoordinadores([]);
    setSelectedDateYears([]);
    setDateStart('');
    setDateEnd('');
  };

  const handleSelectRep = (rep: Representante) => {
    setSelectedContact(rep);
    setIsRepModal(true);
  };

  const handleSelectGd = (gd: GerenteDistrito) => {
    setSelectedContact(gd);
    setIsRepModal(false);
  };

  const handleViewTeam = (gdName: string) => {
    const isCoord = COORDINADORES_OPTIONS.some((c) => matchGerenteOrCoord(gdName, c));
    if (isCoord) {
      const matched = COORDINADORES_OPTIONS.find((c) => matchGerenteOrCoord(gdName, c));
      if (matched) setSelectedCoordinadores([matched]);
    } else {
      const matched = GERENTES_DISTRITO_OPTIONS.find((g) => matchGerenteOrCoord(gdName, g));
      if (matched) setSelectedGerentes([matched]);
    }
    setActiveTab('reps');
  };

  const handleFilterByManager = (managerName: string) => {
    const isCoord = COORDINADORES_OPTIONS.some((c) => matchGerenteOrCoord(managerName, c));
    if (isCoord) {
      const matched = COORDINADORES_OPTIONS.find((c) => matchGerenteOrCoord(managerName, c));
      if (matched) setSelectedCoordinadores([matched]);
    } else {
      const matched = GERENTES_DISTRITO_OPTIONS.find((g) => matchGerenteOrCoord(managerName, g));
      if (matched) setSelectedGerentes([matched]);
    }
  };

  const handleFilterByRegion = (regionName: string) => {
    const clean = getCleanRegion(regionName);
    if (REGION_OPTIONS.includes(clean)) {
      setSelectedRegions([clean]);
    }
  };

  const handleSelectManagerFromModal = (managerName: string) => {
    const foundGd = gdsData.find(
      (g) => g.nombre.trim().toLowerCase() === managerName.trim().toLowerCase()
    );
    if (foundGd) {
      setSelectedContact(foundGd);
      setIsRepModal(false);
    } else {
      handleFilterByManager(managerName);
      setActiveTab('reps');
    }
  };

  const handleExportExcel = async () => {
    try {
      if (activeTab === 'credenciales') {
        await exportCredencialesToExcel(unifiedCredencialesData, 'Credenciales de Droguerias.xlsx');
      } else if (activeTab === 'gds') {
        await exportGdsToExcel(filteredGds, 'Gerentes_Distrito_Calox.xlsx');
      } else {
        await exportRepsToExcel(filteredReps, 'Directorio de Representantes.xlsx');
      }
    } catch (err) {
      console.error('Error exporting to Excel:', err);
    }
  };

  return (
    <div
      className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col transition-colors duration-200"
      style={{ backgroundColor: 'var(--app-bg)', color: 'var(--app-text)' }}
    >
      {/* 0. Offline Mode Banner for PWA */}
      <OfflineIndicator />

      {/* 1. Header with Branding, Role Switching & Theme Switching */}
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        user={user}
        onLogin={handleLogin}
        onLogout={handleLogout}
        isLoggingIn={isLoggingIn}
        currentTheme={currentTheme}
        onOpenThemeModal={() => setIsThemeModalOpen(true)}
        onAddRep={isAdmin ? handleOpenCreateRep : undefined}
        onAddGd={isAdmin ? handleOpenCreateGd : undefined}
        totalRepsCount={activeRepsData.length}
        totalCredencialesCount={credencialesData.length}
        customDatabases={customDatabases}
        isAdmin={isAdmin}
        onOpenAdminModal={() => setIsAdminModalOpen(true)}
        onLogoutAdmin={() => {
          setIsAdmin(false);
          if (activeTab === 'credenciales') {
            setActiveTab('reps');
          }
          setSyncToast({
            type: 'info',
            message: 'Sesión cambiada a modo Invitado (Solo lectura).',
          });
        }}
      />

      {/* 2. Quantitative Metric Strip */}
      <MetricStrip
        activeTab={activeTab}
        countComercial={totalComerciales}
        countVisitaMedica={totalVisitaMedica}
        countGerentesDistrito={countGerentesDistrito}
        countCoordinadores={countCoordinadores}
        countLaSante={totalLaSante}
        countPharmetique={totalPharmetique}
        countOtc={totalOtc}
        countRegiones={REGION_OPTIONS.length}
        countRegionesCubiertas={15}
        countRegionesSinReps={9}
      />


      {/* 4. Main Body Container */}
      <main className="flex-1 w-full max-w-full md:max-w-[1440px] overflow-x-hidden mx-auto px-2.5 sm:px-6 lg:px-8 py-2.5 sm:py-6 flex flex-col">
        {activeTab === 'reps' && (
          <div className="flex flex-col gap-3 sm:gap-6 w-full max-w-full">
            {/* Directorio Unificado de Representantes con Buscador, Modo y Filtros integrados */}
            <TypeSelector
              reps={filteredReps}
              repsComerciales={repsComerciales}
              repsVisitaMedica={repsVisitaMedica}
              totalComerciales={totalComerciales}
              totalVisitaMedica={totalVisitaMedica}
              totalOriginal={activeRepsData.length}
              viewMode={viewMode}
              onSelectRep={handleSelectRep}
              onFilterByManager={handleFilterByManager}
              onFilterByRegion={handleFilterByRegion}
              onAddRep={isAdmin ? handleOpenCreateRep : undefined}
              onEditRep={isAdmin ? handleOpenEditRep : undefined}
              onDeleteRep={isAdmin ? handleDeleteRep : undefined}
              onToggleStatus={isAdmin ? handleToggleRepStatus : undefined}
              countLaSante={totalLaSante}
              countPharmetique={totalPharmetique}
              countOtc={totalOtc}
              onPullSync={() => handlePullSync(false)}
              isPullSyncing={isPullSyncing}
              linkedSheet={linkedSheet}
              onAutoConnect={handleAutoConnect}
              isAutoConnecting={isAutoConnecting}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              onViewModeChange={setViewMode}
              onExportExcel={handleExportExcel}
              onOpenPdfModal={() => setIsPdfModalOpen(true)}
              showFilters={true}
              selectedTypes={selectedTypes}
              onTypesChange={setSelectedTypes}
              typeOptions={typeSelectOptions}
              selectedRegions={selectedRegions}
              onRegionsChange={setSelectedRegions}
              regionOptions={regionSelectOptions}
              selectedUnits={selectedUnits}
              onUnitsChange={setSelectedUnits}
              unitOptions={unitSelectOptions}
              selectedGerentes={selectedGerentes}
              onGerentesChange={setSelectedGerentes}
              gerenteOptions={gerenteSelectOptions}
              selectedCoordinadores={selectedCoordinadores}
              onCoordinadoresChange={setSelectedCoordinadores}
              coordinadorOptions={coordinadorSelectOptions}
              selectedDateYears={selectedDateYears}
              onDateYearsChange={setSelectedDateYears}
              dateYearOptions={dateYearSelectOptions}
              dateStart={dateStart}
              onDateStartChange={setDateStart}
              dateEnd={dateEnd}
              onDateEndChange={setDateEnd}
              onClearFilters={handleClearFilters}
            />
          </div>
        )}

        {activeTab === 'gds' && (
          <div className="flex flex-col gap-3 sm:gap-6 w-full max-w-full">
            <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-6 border border-[#EAE5E1] shadow-2xs flex flex-col gap-2.5 sm:gap-5 w-full max-w-full">
              {/* Fila superior: Título con ícono y Botón Agregar GD / Coordinador */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 w-full">
                <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                  <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl theme-gradient-bg text-white flex items-center justify-center shadow-2xs shrink-0">
                    <Users className="w-4 h-4 sm:w-6 sm:h-6" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-xl font-black text-[#1A1A1E] tracking-tight truncate">
                      Gerentes de Distrito y Coordinadores
                    </h3>
                    <p className="text-xs text-slate-500 font-medium truncate mt-0.5">
                      Líderes de gerencias de distrito, comercialización y trade marketing.
                    </p>
                  </div>
                </div>

                {/* Botón de acción: Nuevo GD / Coordinador (Solo Administrador) */}
                {isAdmin && (
                  <button
                    onClick={handleOpenCreateGd}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-3 sm:px-5 py-2 sm:py-2.5 bg-theme-primary hover:bg-theme-primary-hover text-white text-sm font-bold rounded-xl sm:rounded-full shadow-2xs transition-all cursor-pointer shrink-0"
                    title="Agregar nuevo GD o Coordinador"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Nuevo GD / Coordinador</span>
                  </button>
                )}
              </div>

              {/* Fila inferior: Buscador, Selector de Modo y Botón Exportar a Excel */}
              <div className="pt-2 sm:pt-4 border-t border-[#EAE5E1]/80 w-full flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 sm:gap-3">
                {/* Panel de búsqueda */}
                <div className="relative flex-1 w-full max-w-full">
                  <Search className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-theme-primary" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar líder, cédula, cargo, región..."
                    className="w-full max-w-full pl-9 sm:pl-10 pr-8 sm:pr-9 py-2 sm:py-2.5 text-sm bg-[#F8F4F2] border border-[#EAE5E1] rounded-xl sm:rounded-full focus:bg-white focus:outline-none focus:ring-2 focus:ring-theme-primary focus:border-transparent transition-all placeholder:text-slate-400 font-medium text-[#1A1A1E]"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      title="Limpiar búsqueda"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Selector de modo tarjeta o tabla y Exportar a Excel */}
                <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap sm:flex-nowrap shrink-0">
                  <div className="inline-flex bg-[#F8F4F2] p-0.5 sm:p-1 rounded-xl sm:rounded-full border border-[#EAE5E1] shrink-0">
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 sm:px-3 rounded-lg sm:rounded-full text-xs font-bold transition-all cursor-pointer ${
                        viewMode === 'grid'
                          ? 'bg-theme-primary text-white shadow-2xs'
                          : 'text-slate-600 hover:text-theme-primary'
                      }`}
                      title="Ver en cuadrícula de tarjetas"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>Tarjetas</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 sm:px-3 rounded-lg sm:rounded-full text-xs font-bold transition-all cursor-pointer ${
                        viewMode === 'table'
                          ? 'bg-theme-primary text-white shadow-2xs'
                          : 'text-slate-600 hover:text-theme-primary'
                      }`}
                      title="Ver en formato tabla compacta"
                    >
                      <Table2 className="w-3.5 h-3.5" />
                      <span>Tabla</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="inline-flex items-center justify-center gap-1.5 py-1.5 px-3 sm:px-3.5 rounded-xl sm:rounded-full border border-emerald-300 text-xs font-bold bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-400 transition-all cursor-pointer shadow-2xs shrink-0"
                    title="Exportar a Excel (.xlsx)"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Exportar</span>
                  </button>
                </div>
              </div>
            </div>

            <GerentesList
              gds={filteredGds}
              viewMode={viewMode}
              teamCounts={teamCounts}
              onSelectGd={handleSelectGd}
              onEditGd={isAdmin ? handleOpenEditGd : undefined}
              onAddGd={isAdmin ? handleOpenCreateGd : undefined}
              onViewTeam={handleViewTeam}
              onFilterByRegion={handleFilterByRegion}
              onToggleStatus={isAdmin ? handleToggleGdStatus : undefined}
              onDeleteGd={isAdmin ? handleDeleteGd : undefined}
            />
          </div>
        )}

        {/* Feature 1: Interactive Geographic Territory Map */}
        {activeTab === 'map' && (
          <CoverageMap
            reps={repsData}
            gds={gdsData}
            viewMode={viewMode}
            onSelectRep={handleSelectRep}
            onSelectGd={handleSelectGd}
            onFilterByManager={handleFilterByManager}
            onFilterByRegion={(region) => {
              handleFilterByRegion(region);
              setActiveTab('reps');
            }}
            currentTheme={currentTheme}
          />
        )}

        {/* Feature 5: Business Intelligence Analytics Dashboard */}
        {activeTab === 'analytics' && (
          <AnalyticsDashboard
            reps={repsData}
            gds={gdsData}
            onSelectGd={handleSelectGd}
          />
        )}

        {/* Feature 7: Interactive Hierarchical Organization Tree */}
        {activeTab === 'matrix' && (
          <HierarchyTree
            reps={repsData}
            gds={gdsData}
            onSelectRep={handleSelectRep}
            onSelectGd={handleSelectGd}
          />
        )}

        {/* Feature 8: Credenciales de Droguerías (Solo Administrador) */}
        {activeTab === 'credenciales' && (
          isAdmin ? (
            <CredencialesDrogueriasView
              credenciales={unifiedCredencialesData}
              reps={repsData}
              gds={gdsData}
              isAdmin={isAdmin}
              onAddCredencial={handleOpenCreateCredencial}
              onEditCredencial={handleOpenEditCredencial}
              onDeleteCredencial={handleDeleteCredencial}
              onToggleStatus={handleToggleCredencialStatus}
              onBatchToggleStatus={handleBatchToggleCredencialStatus}
              onExportExcel={handleExportExcel}
              onOpenDirectoryContact={(contact, isRep) => {
                setSelectedContact(contact);
                setIsRepModal(isRep);
              }}
            />
          ) : (
            <div className="bg-white rounded-3xl border border-[#EAE5E1] p-8 sm:p-12 text-center max-w-lg mx-auto my-8 shadow-xs">
              <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
                <Lock className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-black text-[#1A1A1E]">
                Acceso Exclusivo para Administrador
              </h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                El menú de Credenciales de Droguerías contiene información confidencial de accesos comerciales. Está reservado únicamente para usuarios administradores.
              </p>
              <button
                type="button"
                onClick={() => setIsAdminModalOpen(true)}
                className="mt-5 px-5 py-2.5 theme-gradient-bg text-white rounded-full text-xs font-bold shadow-xs hover:opacity-95 transition-all cursor-pointer"
              >
                Ingresar como Administrador
              </button>
            </div>
          )
        )}

        {activeTab === 'sheets' && (
          <GoogleSheetsSync
            user={user}
            onLogin={handleLogin}
            onLogout={handleLogout}
            onLoginAsGuest={(guestUser) => setUser(guestUser)}
            isLoggingIn={isLoggingIn}
            loginError={loginError}
            reps={repsData}
            gds={gdsData}
            credenciales={unifiedCredencialesData}
            customDatabases={customDatabases}
            onAddCustomDatabase={handleAddCustomDatabase}
            onDeleteCustomDatabase={handleDeleteCustomDatabase}
            linkedSheet={linkedSheet}
            onUpdateLinkedSheet={(info) => {
              setLinkedSheet(info);
              setLinkedSpreadsheetInfo(info);
              setSyncError(null);
              if (info && info.spreadsheetId) {
                fetchData(info);
              }
            }}
            onPullSync={handlePullSync}
            isPullSyncing={isPullSyncing}
            onMigrateAllToSheets={handleMigrateAllToSheets}
            isMigratingToSheets={isSavingToSheets}
            syncStats={syncStats}
            syncError={syncError}
            onImportDataBundle={handleImportDataBundle}
            isAdmin={isAdmin}
          />
        )}

        {/* Custom Menus created from external databases */}
        {customDatabases.map((db) => (
          activeTab === db.id ? (
            <CustomDatabaseView
              key={db.id}
              database={db}
              isAdmin={isAdmin}
              onDeleteDatabase={handleDeleteCustomDatabase}
              onSyncDatabase={handleSyncCustomDatabase}
              isSyncing={isPullSyncing}
            />
          ) : null
        ))}
      </main>

      {/* 5. Footer con versión de la app y desarrollador */}
      <footer className="w-full border-t border-[#EAE5E1] bg-white/80 backdrop-blur-xs mt-auto">
        <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex flex-col sm:flex-row items-center justify-between gap-1.5 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-semibold text-[#1A1A1E]">
            <div className="w-5 h-5 rounded-md bg-[#085E45] overflow-hidden shrink-0 flex items-center justify-center">
              <img
                src="./assets/aistudio/image_757eea31.png"
                alt="Zenda"
                className="w-full h-full object-cover scale-[2.04] translate-y-[14.8%]"
              />
            </div>
            <span>Zenda</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono text-[11px] font-bold text-theme-primary bg-theme-10 px-2 py-0.5 rounded-md">
              v{APP_VERSION}
            </span>
          </div>
          <div className="font-medium text-slate-500">
            Dev: <span className="font-bold text-[#1A1A1E]">Gabriel Navas</span>
          </div>
        </div>
      </footer>

      {/* 6. Contact Detail Modal */}
      {selectedContact && (
        <ContactModal
          contact={selectedContact}
          isRep={isRepModal}
          onClose={() => setSelectedContact(null)}
          onSelectManager={handleSelectManagerFromModal}
          onEditRep={isAdmin ? handleOpenEditRep : undefined}
          onEditGd={isAdmin ? handleOpenEditGd : undefined}
          onDeleteRep={isAdmin ? handleDeleteRep : undefined}
          onDeleteGd={isAdmin ? handleDeleteGd : undefined}
          isAdmin={isAdmin}
          credenciales={unifiedCredencialesData}
          onEditCredencial={isAdmin ? handleOpenEditCredencial : undefined}
          onToggleCredencialStatus={isAdmin ? handleToggleCredencialStatus : undefined}
          onAddCredencialForContact={isAdmin ? handleOpenCreateCredencialForContact : undefined}
        />
      )}

      {/* 7. PDF Export & Printable Guide Modal (Feature 6) */}
      {isPdfModalOpen && (
        <PdfExportModal
          isOpen={isPdfModalOpen}
          onClose={() => setIsPdfModalOpen(false)}
          reps={repsData}
          gds={gdsData}
        />
      )}

      {/* 8. Representative Form Modal (Create / Edit) */}
      {isRepFormOpen && (
        <RepFormModal
          isOpen={isRepFormOpen}
          onClose={() => setIsRepFormOpen(false)}
          onSave={handleSaveRep}
          onDelete={handleDeleteRep}
          repToEdit={repToEdit}
          existingReps={repsData}
          linkedSheet={linkedSheet}
          isAuthenticated={Boolean(user)}
          isSavingToSheets={isSavingToSheets}
        />
      )}

      {/* 9. Gerente / Coordinador Form Modal (Create / Edit) */}
      {isGdFormOpen && (
        <GdFormModal
          isOpen={isGdFormOpen}
          onClose={() => {
            setIsGdFormOpen(false);
            setGdToEdit(null);
          }}
          onSave={handleSaveGd}
          onDelete={handleDeleteGd}
          gdToEdit={gdToEdit}
          reps={repsData}
        />
      )}

      {/* 9. Floating Sync Toast Notification */}
      {syncToast && (
        <div className="fixed bottom-3 left-3 right-3 z-50 max-w-full animate-in slide-in-from-bottom-5 duration-200">
          <div
            className={`flex items-start gap-2.5 p-3 rounded-2xl shadow-xl border backdrop-blur-md ${
              syncToast.type === 'success'
                ? 'bg-emerald-950/95 text-white border-emerald-500/50'
                : syncToast.type === 'error'
                ? 'bg-rose-950/95 text-white border-rose-500/50'
                : 'bg-slate-900/95 text-white border-slate-700'
            }`}
          >
            <div className="shrink-0 mt-0.5">
              {syncToast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
              {syncToast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400" />}
              {syncToast.type === 'info' && <Info className="w-4 h-4 text-blue-400" />}
            </div>
            <div className="flex-1 text-xs font-medium leading-relaxed break-words">
              {syncToast.message}
            </div>
            <button
              onClick={() => setSyncToast(null)}
              className="text-white/60 hover:text-white transition-colors cursor-pointer p-0.5 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 9. Theme / Palette Switcher Modal */}
      {isThemeModalOpen && (
        <ThemeSelectorModal
          isOpen={isThemeModalOpen}
          onClose={() => setIsThemeModalOpen(false)}
          currentTheme={currentTheme}
          onSelectTheme={(theme) => {
            setCurrentTheme(theme);
            try {
              localStorage.setItem('calox_theme', theme);
            } catch (e) {
              console.error('Failed to save theme in localStorage:', e);
            }
          }}
        />
      )}

      {/* 10. User Role / Admin Access Modal */}
      {isAdminModalOpen && (
        <AdminLoginModal
          isOpen={isAdminModalOpen}
          onClose={() => setIsAdminModalOpen(false)}
          isAdmin={isAdmin}
          onLoginSuccess={() => {
            setIsAdmin(true);
            setSyncToast({
              type: 'success',
              message: 'Acceso concedido como Administrador (Administrador26). Edición habilitada.',
            });
          }}
          onLogoutAdmin={() => {
            setIsAdmin(false);
            if (activeTab === 'credenciales') {
              setActiveTab('reps');
            }
            setSyncToast({
              type: 'info',
              message: 'Sesión cambiada a modo Invitado (Solo lectura).',
            });
          }}
        />
      )}

      {/* 11. Modal para Agregar y Editar Credenciales de Droguerías (Solo Administrador) */}
      {isCredencialModalOpen && (
        <CredencialModal
          isOpen={isCredencialModalOpen}
          onClose={() => {
            setIsCredencialModalOpen(false);
            setPrefillCredContact(null);
          }}
          onSave={handleSaveCredencial}
          credencialToEdit={credencialToEdit}
          reps={repsData}
          gds={gdsData}
          prefillContact={prefillCredContact}
        />
      )}
    </div>
  );
}
