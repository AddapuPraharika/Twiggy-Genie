import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { ensureUserProfile, getOrCreateFirebaseUser } from '../db/users.ts';
import { APP_CONFIG } from './config.ts';

export interface AuthUserContext {
  userId: number;
  uid: string;
  email: string;
  name: string;
  authProvider: string;
  isEval: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthUserContext;
}

interface CustomJwtPayload {
  sub: string;
  userId: number;
  email: string;
  isEval?: boolean;
  typ: 'access' | 'eval';
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signUserToken(user: {
  id: number;
  uid: string;
  email: string;
  isEval: boolean;
}): string {
  const payload: CustomJwtPayload = {
    sub: user.uid,
    userId: user.id,
    email: user.email,
    isEval: user.isEval,
    typ: user.isEval ? 'eval' : 'access',
  };
  return jwt.sign(payload, APP_CONFIG.jwtSecret, {
    expiresIn: (user.isEval
      ? APP_CONFIG.evalJwtExpiresIn
      : APP_CONFIG.jwtExpiresIn) as jwt.SignOptions['expiresIn'],
    jwtid: crypto.randomUUID(),
  });
}

export async function verifyBearerToken(token: string): Promise<AuthUserContext | null> {
  if (!token) return null;

  // 1) Try server-signed JWT (used by /api/eval/token and custom email/password auth)
  try {
    const decoded = jwt.verify(token, APP_CONFIG.jwtSecret) as CustomJwtPayload;
    if (decoded && typeof decoded.userId === 'number' && decoded.sub) {
      const [user] = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          name: users.name,
          authProvider: users.authProvider,
          isEval: users.isEval,
        })
        .from(users)
        .where(eq(users.id, decoded.userId))
        .limit(1);
      if (user && user.uid === decoded.sub) {
        await ensureUserProfile(user.id);
        return {
          userId: user.id,
          uid: user.uid,
          email: user.email,
          name: user.name,
          authProvider: user.authProvider,
          isEval: user.isEval,
        };
      }
      return null;
    }
  } catch {
    // Fall through to Firebase ID token verification.
  }

  // 2) Try Firebase ID token (Google OAuth login)
  try {
    const decodedFirebase = await adminAuth.verifyIdToken(token);
    const email = decodedFirebase.email ?? `${decodedFirebase.uid}@firebase.local`;
    const userRecord = await getOrCreateFirebaseUser(
      decodedFirebase.uid,
      email,
      decodedFirebase.name,
    );
    return {
      userId: userRecord.id,
      uid: userRecord.uid,
      email: userRecord.email,
      name: userRecord.name,
      authProvider: userRecord.authProvider,
      isEval: userRecord.isEval,
    };
  } catch {
    return null;
  }
}

export function extractBearerHeader(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const tok = header.slice('Bearer '.length).trim();
    return tok || null;
  }
  return null;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerHeader(req);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Missing Bearer token.' });
    return;
  }
  try {
    const user = await verifyBearerToken(token);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(500).json({ error: 'Authentication service failed.' });
  }
}
