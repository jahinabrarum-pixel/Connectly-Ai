import { getFirebaseAdminAuth } from '../config/firebaseAdmin';

export interface VerifiedUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedUser> {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 8192) {
    throw new Error('Missing or malformed Firebase ID token');
  }
  const auth = getFirebaseAdminAuth();
  // verifyIdToken(token) without checkRevoked requires no IAM and works on Starter Tier
  const decoded = await auth.verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: decoded.email,
    emailVerified: Boolean(decoded.email_verified),
  };
}
