import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import {
  appleProvider,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { LIMITS, sanitizeText, validateUsername } from '../lib/validation';
import { AccountType, UserProfile } from '../types/kaize';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  needsOnboarding: boolean;
  emailVerified: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
  completeOnboarding: (data: {
    username: string;
    displayName: string;
    accountType: AccountType;
    bio: string;
    photoURL?: string;
  }) => Promise<void>;
  updateUserProfile: (data: {
    username?: string;
    displayName: string;
    accountType: AccountType;
    bio: string;
    photoURL: string;
  }) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const loadUserProfile = useCallback(async (user: User | null) => {
    if (!user) {
      setProfile(null);
      setNeedsOnboarding(false);
      return;
    }
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        setProfile(snap.data() as UserProfile);
        setNeedsOnboarding(false);
      } else {
        setProfile(null);
        setNeedsOnboarding(true);
      }
      // Keep private email doc synchronized for account owner
      await setDoc(
        doc(db, 'users_private', user.uid),
        {
          uid: user.uid,
          email: user.email || 'user@kaizestudios.app',
          emailVerified: user.emailVerified,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      // If user just signed in and private doc fails due to timing, surface safely without crashing auth init
      console.error('Failed to load profile:', error);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await loadUserProfile(user);
      } else {
        setProfile(null);
        setNeedsOnboarding(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithApple = useCallback(async () => {
    await signInWithPopup(auth, appleProvider);
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    try {
      await sendEmailVerification(cred.user);
    } catch (err) {
      console.warn('Verification email send failed:', err);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const sendResetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Not signed in.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setFirebaseUser(auth.currentUser);
    if (auth.currentUser.emailVerified) {
      try {
        await setDoc(
          doc(db, 'users_private', auth.currentUser.uid),
          {
            uid: auth.currentUser.uid,
            email: auth.currentUser.email || '',
            emailVerified: true,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (e) {
        console.warn('Could not sync emailVerified flag:', e);
      }
    }
    return auth.currentUser.emailVerified;
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setNeedsOnboarding(false);
  }, []);

  const completeOnboarding = useCallback(
    async (data: {
      username: string;
      displayName: string;
      accountType: AccountType;
      bio: string;
      photoURL?: string;
    }) => {
      const user = auth.currentUser;
      if (!user) throw new Error('You must be signed in.');

      const usernameErr = validateUsername(data.username);
      if (usernameErr) throw new Error(usernameErr);

      const username = data.username.trim();
      const usernameLower = username.toLowerCase();
      const displayName = sanitizeText(data.displayName, LIMITS.displayNameMax) || username;
      const bio = sanitizeText(data.bio, LIMITS.bioMax);
      const photoURL = (data.photoURL || user.photoURL || '').startsWith('https://')
        ? (data.photoURL || user.photoURL || '').slice(0, 1000)
        : '';

      // Check username uniqueness
      const existingHandle = await getDoc(doc(db, 'usernames', usernameLower));
      if (existingHandle.exists() && existingHandle.data()?.uid !== user.uid) {
        throw new Error('That username is already taken. Choose another.');
      }

      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();

        batch.set(doc(db, 'usernames', usernameLower), {
          uid: user.uid,
          username,
          createdAt: now,
        });

        batch.set(doc(db, 'users', user.uid), {
          uid: user.uid,
          username,
          usernameLower,
          displayName,
          photoURL,
          bio,
          accountType: data.accountType,
          followersCount: 0,
          followingCount: 0,
          postsCount: 0,
          projectsCount: 0,
          createdAt: now,
          updatedAt: now,
        });

        batch.set(doc(db, 'users_private', user.uid), {
          uid: user.uid,
          email: user.email || '',
          emailVerified: user.emailVerified,
          updatedAt: now,
        });

        await batch.commit();
        await updateProfile(user, { displayName, photoURL: photoURL || undefined }).catch(() => {});
        await loadUserProfile(user);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    [loadUserProfile]
  );

  const updateUserProfile = useCallback(
    async (data: {
      username?: string;
      displayName: string;
      accountType: AccountType;
      bio: string;
      photoURL: string;
    }) => {
      const user = auth.currentUser;
      if (!user || !profile) throw new Error('You must be signed in.');

      const nextUsername = data.username ? data.username.trim() : profile.username;
      const usernameErr = validateUsername(nextUsername);
      if (usernameErr) throw new Error(usernameErr);
      const nextLower = nextUsername.toLowerCase();
      const changingHandle = nextLower !== profile.usernameLower;

      if (changingHandle) {
        const handleSnap = await getDoc(doc(db, 'usernames', nextLower));
        if (handleSnap.exists() && handleSnap.data()?.uid !== user.uid) {
          throw new Error('That username is already taken. Choose another.');
        }
      }

      const displayName = sanitizeText(data.displayName, LIMITS.displayNameMax) || nextUsername;
      const bio = sanitizeText(data.bio, LIMITS.bioMax);
      const photoURL = data.photoURL.startsWith('https://') ? data.photoURL.slice(0, 1000) : '';

      try {
        const batch = writeBatch(db);
        if (changingHandle) {
          batch.delete(doc(db, 'usernames', profile.usernameLower));
          batch.set(doc(db, 'usernames', nextLower), {
            uid: user.uid,
            username: nextUsername,
            createdAt: serverTimestamp(),
          });
        }

        batch.update(doc(db, 'users', user.uid), {
          username: nextUsername,
          usernameLower: nextLower,
          displayName,
          accountType: data.accountType,
          bio,
          photoURL,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        await updateProfile(user, { displayName, photoURL: photoURL || undefined }).catch(() => {});
        await loadUserProfile(user);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [loadUserProfile, profile]
  );

  const refreshProfile = useCallback(async () => {
    await loadUserProfile(auth.currentUser);
  }, [loadUserProfile]);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        needsOnboarding,
        emailVerified: firebaseUser?.emailVerified ?? false,
        signInWithGoogle,
        signInWithApple,
        signUpWithEmail,
        signInWithEmail,
        sendResetPassword,
        resendVerification,
        refreshVerificationStatus,
        logout,
        completeOnboarding,
        updateUserProfile,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
