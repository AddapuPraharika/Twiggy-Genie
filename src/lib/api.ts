import { auth } from './firebase.ts';

// Keep custom/eval Bearer token strictly in memory (never localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setSessionToken(token: string | null) {
  memoryToken = token;
}

export function getSessionToken(): string | null {
  return memoryToken;
}

export async function getActiveBearerToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  await auth.authStateReady();
  const firebaseUser = auth.currentUser;
  if (firebaseUser) {
    return firebaseUser.getIdToken();
  }
  return null;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
  requireToken = true,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const token = await getActiveBearerToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else if (requireToken) {
    throw new ApiError('Please sign in to continue.', 401, 'UNAUTHORIZED');
  }

  const response = await fetch(path, { ...options, headers });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!response.ok) {
    throw new ApiError(
      typeof data['error'] === 'string'
        ? data['error']
        : `Request failed with status ${response.status}`,
      response.status,
      typeof data['code'] === 'string' ? data['code'] : undefined,
    );
  }

  return data as T;
}
