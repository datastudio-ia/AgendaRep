/**
 * Autenticación OAuth de Google Identity Services (GIS) para sincronización directa con Google Sheets.
 * Sin dependencias de Firebase.
 */

const DEFAULT_OAUTH_CLIENT_ID =
  '1010551092076-ac1matnhfq22tgpfmtk94bfutg7lv2ci.apps.googleusercontent.com';

const rawEnvClientId = (import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID || '').trim();
const OAUTH_CLIENT_ID = rawEnvClientId.endsWith('.apps.googleusercontent.com')
  ? rawEnvClientId
  : DEFAULT_OAUTH_CLIENT_ID;

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL?: string | null;
}

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];

let cachedAccessToken: string | null = null;
let currentAuthUser: AuthUser | null = null;

export const saveAuthSession = (user: AuthUser, token: string, _expiresInSeconds: number = 3600) => {
  cachedAccessToken = token;
  currentAuthUser = user;
};

export const clearAuthSession = () => {
  cachedAccessToken = null;
  currentAuthUser = null;
};

export const initAuth = (
  onAuthSuccess?: (user: AuthUser, token: string) => void,
  onAuthFailure?: () => void
) => {
  if (currentAuthUser && cachedAccessToken) {
    if (onAuthSuccess) onAuthSuccess(currentAuthUser, cachedAccessToken);
  } else if (onAuthFailure) {
    onAuthFailure();
  }
  return () => {};
};

async function waitForGsi(timeoutMs: number = 4000): Promise<any> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const google = typeof window !== 'undefined' ? (window as any).google : null;
    if (google?.accounts?.oauth2) return google;
    await new Promise((r) => setTimeout(r, 150));
  }
  return typeof window !== 'undefined' ? (window as any).google : null;
}

function requestGsiToken(clientId: string, scopes: string[]): Promise<string> {
  return new Promise(async (resolve, reject) => {
    const google = await waitForGsi();
    if (!google?.accounts?.oauth2) {
      return reject(
        new Error(
          'El servicio de autenticación de Google no está cargado. Si tienes un bloqueador de anuncios activo, por favor desactívalo.'
        )
      );
    }

    try {
      const fullScopes = [
        ...scopes,
        'https://www.googleapis.com/auth/userinfo.email',
        'https://www.googleapis.com/auth/userinfo.profile',
      ].join(' ');

      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: fullScopes,
        callback: (tokenResponse: any) => {
          if (tokenResponse?.error) {
            reject(
              new Error(
                tokenResponse.error_description ||
                  `Error de autenticación Google: ${tokenResponse.error}`
              )
            );
            return;
          }
          if (tokenResponse?.access_token) {
            resolve(tokenResponse.access_token);
          } else {
            reject(new Error('No se recibió token de acceso de Google.'));
          }
        },
        error_callback: (err: any) => {
          reject(
            new Error(
              err?.message ||
                'No se pudo abrir la ventana de Google. Permite las ventanas emergentes (popups) en tu navegador.'
            )
          );
        },
      });

      client.requestAccessToken({ prompt: 'consent' });
    } catch (e: any) {
      reject(new Error(e?.message || 'Error al inicializar cliente de Google'));
    }
  });
}

export const googleSignIn = async (): Promise<{ user: AuthUser; accessToken: string } | null> => {
  try {
    if (OAUTH_CLIENT_ID) {
      try {
        const token = await requestGsiToken(OAUTH_CLIENT_ID, SCOPES);
        if (token) {
          cachedAccessToken = token;

          let authUser: AuthUser = {
            uid: 'google-user',
            email: 'usuario@google.com',
            displayName: 'Usuario de Google',
          };

          try {
            const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (userRes.ok) {
              const userInfo = await userRes.json();
              authUser = {
                uid: userInfo.sub || 'google-user',
                email: userInfo.email,
                displayName: userInfo.name,
                photoURL: userInfo.picture,
              };
            }
          } catch (userInfoErr) {
            console.warn('Could not fetch userinfo, using fallback AuthUser:', userInfoErr);
          }

          saveAuthSession(authUser, token);
          return { user: authUser, accessToken: token };
        }
      } catch (gisErr: any) {
        const isUserCancel =
          gisErr?.message?.includes('cancelado') ||
          gisErr?.message?.includes('popup') ||
          gisErr?.message?.includes('closed');
        if (isUserCancel) {
          throw new Error('Inicio de sesión cancelado o ventana cerrada.');
        }
        throw gisErr;
      }
    }

    const localUser = loginAsLocalSession('admin.farma@calox.com', 'Administrador Calox');
    return { user: localUser, accessToken: 'local-token' };
  } catch (error: any) {
    console.info('Estado de autenticación:', error?.message || error);
    throw error;
  }
};

export const loginAsLocalSession = (
  customEmail: string = 'admin.farma@calox.com',
  customName: string = 'Administrador Farma'
): AuthUser => {
  const localUser: AuthUser = {
    uid: 'local-admin-calox',
    email: customEmail,
    displayName: customName,
    photoURL: null,
  };
  saveAuthSession(localUser, 'local-token');
  return localUser;
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const getAuthUser = (): AuthUser | null => {
  return currentAuthUser;
};

export const logout = async (): Promise<void> => {
  clearAuthSession();
};
