import React, { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import {
  User as FirebaseUser,
  GoogleAuthProvider,
  EmailAuthProvider,
  reauthenticateWithPopup,
  reauthenticateWithCredential,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  updateProfile as firebaseUpdateProfile,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, limit } from 'firebase/firestore';
import { auth, authReadyPromise, db, handleFirestoreError, OperationType } from '../firebase';
import { UserProfile, PublicProfile, DownloadActivityItem } from '../types';

export const EMAIL_FOR_SIGNIN_KEY = 'obsidiuss_email_for_signin';
export const NAME_FOR_SIGNIN_KEY = 'obsidiuss_name_for_signin';

function saveStoredValue(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export function readStoredSignInEmail(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (
      window.localStorage.getItem(EMAIL_FOR_SIGNIN_KEY) ||
      window.sessionStorage.getItem(EMAIL_FOR_SIGNIN_KEY) ||
      ''
    );
  } catch {
    return '';
  }
}

function readStoredSignInName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (
      window.localStorage.getItem(NAME_FOR_SIGNIN_KEY) ||
      window.sessionStorage.getItem(NAME_FOR_SIGNIN_KEY) ||
      ''
    );
  } catch {
    return '';
  }
}

function clearStoredSignInValues() {
  if (typeof window === 'undefined') return;
  for (const key of [EMAIL_FOR_SIGNIN_KEY, NAME_FOR_SIGNIN_KEY]) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
}

function stripFirebaseOtpParams() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  ['oobCode', 'mode', 'apiKey', 'lang', 'continueUrl'].forEach((param) => {
    url.searchParams.delete(param);
  });
  const basePath = url.pathname === '/signin' ? '/' : url.pathname;
  const qs = url.searchParams.toString();
  window.history.replaceState(null, '', qs ? `${basePath}?${qs}` : basePath);
}

interface AuthContextType {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  isAdmin: boolean;
  isCreator: boolean;
  isVip: boolean;
  isVerifiedUser: boolean;
  isUnverifiedAdminCandidate: boolean;
  lastReauthAt: number | null;
  pendingEmailLinkPrompt: boolean;
  emailLinkError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  sendEmailOtpLink: (email: string, displayName?: string) => Promise<void>;
  completeEmailOtpLink: (email: string, displayName?: string) => Promise<void>;
  dismissEmailLinkPrompt: () => void;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  reauthenticateAdmin: (password?: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateProfileData: (data: Partial<UserProfile>) => Promise<void>;
  toggleBookmark: (resourceId: string) => Promise<boolean>;
  recordDownload: (
    resourceId: string,
    resourceMeta?: { title: string; version?: string; category?: string }
  ) => Promise<void>;
  downloadHistory: string[];
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const ADMIN_EMAIL = 'obsidiussyt@gmail.com';

async function hashEmailLower(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(normalized);
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return `em_${hash.toString(16)}`;
}

async function syncPublicProfileDoc(profile: UserProfile): Promise<boolean> {
  const publicPayload: PublicProfile = {
    uid: profile.uid,
    displayName: (profile.displayName || 'Community Member').trim().slice(0, 80) || 'Community Member',
    photoURL: profile.photoURL || '',
    role: profile.role || 'Member',
    bio: (profile.bio || '').slice(0, 600),
    discordHandle: (profile.discordHandle || '').slice(0, 80),
    youtubeHandle: (profile.youtubeHandle || '').slice(0, 80),
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'publicProfiles', profile.uid), publicPayload, { merge: true });
    return true;
  } catch (err) {
    console.warn('Public profile sync warning:', err);
    return false;
  }
}

async function syncAccountBackup(profile: UserProfile, emailVerified: boolean): Promise<void> {
  const emailLower = (profile.email || '').trim().toLowerCase();
  if (!emailVerified || !emailLower) return;
  try {
    const emailHash = await hashEmailLower(emailLower);
    const backupPayload = {
      uid: profile.uid,
      emailLower: emailLower.slice(0, 150),
      displayName: (profile.displayName || 'Community Member').trim().slice(0, 80) || 'Community Member',
      photoURL: profile.photoURL || '',
      bio: (profile.bio || '').slice(0, 600),
      discordHandle: (profile.discordHandle || '').slice(0, 80),
      youtubeHandle: (profile.youtubeHandle || '').slice(0, 80),
      downloadsCount: profile.downloadsCount || 0,
      downloadActivity: (profile.downloadActivity || []).slice(0, 50),
      bookmarks: (profile.bookmarks || []).slice(0, 200),
      joinedAt: (profile.joinedAt || new Date().toISOString()).slice(0, 50),
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'accountBackups', emailHash), backupPayload, { merge: true });
  } catch (err) {
    console.warn('Account backup sync warning:', err);
  }
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [, setAuthRevision] = useState(0);
  const syncedPublicSessionRef = React.useRef<Set<string>>(new Set());
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    try {
      const cached = localStorage.getItem('obsidiuss_cached_user');
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [hasAdminDoc, setHasAdminDoc] = useState<boolean>(() => {
    return Boolean(
      auth.currentUser?.emailVerified &&
        auth.currentUser?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
    );
  });
  const [lastReauthAt, setLastReauthAt] = useState<number | null>(() =>
    auth.currentUser ? Date.now() : null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [pendingEmailLinkPrompt, setPendingEmailLinkPrompt] = useState<boolean>(false);
  const [emailLinkError, setEmailLinkError] = useState<string | null>(null);
  const [downloadHistory, setDownloadHistory] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('obsidiuss_downloads');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const completeEmailOtpLink = useCallback(async (emailInput: string, displayNameInput?: string) => {
    const cleanEmail = emailInput.trim();
    if (!cleanEmail) throw new Error('Please enter your email address to complete sign-in.');

    setLoading(true);
    setEmailLinkError(null);
    try {
      await authReadyPromise;
      const cred = await signInWithEmailLink(auth, cleanEmail, window.location.href);
      const savedName = displayNameInput?.trim() || readStoredSignInName();

      if (savedName && !cred.user.displayName) {
        try {
          await firebaseUpdateProfile(cred.user, { displayName: savedName.slice(0, 80) });
        } catch (err) {
          console.warn('Could not set initial displayName:', err);
        }
      }

      clearStoredSignInValues();
      setPendingEmailLinkPrompt(false);
      stripFirebaseOtpParams();
    } catch (err: any) {
      console.error('Email Link Verification Error:', err);
      setEmailLinkError(err?.message || 'The verification link has expired or is invalid.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  // Automatically process Firebase redirect results & incoming Email OTP links after persistence initializes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;

    (async () => {
      await authReadyPromise;
      if (!active) return;

      try {
        await getRedirectResult(auth);
      } catch (redirectErr) {
        console.warn('Google redirect sign-in check:', redirectErr);
      }

      if (isSignInWithEmailLink(auth, window.location.href)) {
        const savedEmail = readStoredSignInEmail();
        if (savedEmail) {
          completeEmailOtpLink(savedEmail).catch(() => {
            if (active) setPendingEmailLinkPrompt(true);
          });
        } else {
          setPendingEmailLinkPrompt(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [completeEmailOtpLink]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      await authReadyPromise;
      if (!active) return;

      unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        if (!active) return;
        setUser(currentUser);

        if (currentUser) {
          setLastReauthAt((prev) => prev ?? Date.now());
          const isMainAdmin = Boolean(
            currentUser.emailVerified &&
              currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
          );

          try {
            if (isMainAdmin) {
              setHasAdminDoc(true);
              try {
                const adminRef = doc(db, 'admins', currentUser.uid);
                const adminSnap = await getDoc(adminRef);
                if (
                  !adminSnap.exists() ||
                  adminSnap.data()?.role !== 'Creator' ||
                  adminSnap.data()?.active === false
                ) {
                  await setDoc(
                    adminRef,
                    {
                      uid: currentUser.uid,
                      email: currentUser.email,
                      role: 'Creator',
                      active: true,
                      updatedAt: new Date().toISOString(),
                    },
                    { merge: true }
                  );
                }
              } catch (adminErr) {
                console.warn('Could not ensure admin doc in Firestore:', adminErr);
              }
            } else if (currentUser.emailVerified) {
              try {
                const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
                const isActiveAdmin =
                  adminSnap.exists() && adminSnap.data()?.active !== false;
                if (active) setHasAdminDoc(isActiveAdmin);
              } catch {
                if (active) setHasAdminDoc(false);
              }
            } else {
              if (active) setHasAdminDoc(false);
            }

            const userDocRef = doc(db, 'users', currentUser.uid);
            let userDoc = await getDoc(userDocRef);
            const normalizedEmail = (currentUser.email || '').trim().toLowerCase();

            // If this UID doesn't have a profile yet, restore saved data by verified email
            if (!userDoc.exists() && normalizedEmail) {
              let restoredSource: Partial<UserProfile> | null = null;

              if (currentUser.emailVerified) {
                try {
                  const emailHash = await hashEmailLower(normalizedEmail);
                  const backupSnap = await getDoc(doc(db, 'accountBackups', emailHash));
                  if (backupSnap.exists()) {
                    restoredSource = backupSnap.data() as Partial<UserProfile>;
                  }
                } catch (backupErr) {
                  console.warn('Account backup lookup warning:', backupErr);
                }
              }

              if (!restoredSource && isMainAdmin) {
                try {
                  const q = query(
                    collection(db, 'users'),
                    where('email', '==', normalizedEmail),
                    limit(1)
                  );
                  const existingSnap = await getDocs(q);
                  if (!existingSnap.empty) {
                    restoredSource = existingSnap.docs[0].data() as UserProfile;
                  }
                } catch (migrateErr) {
                  console.warn('Profile email migration warning:', migrateErr);
                }
              }

              if (restoredSource) {
                const allowedCreateRole: UserProfile['role'] = isMainAdmin
                  ? 'Creator'
                  : 'Member';
                const migratedProfile: UserProfile = {
                  uid: currentUser.uid,
                  displayName: (
                    restoredSource.displayName ||
                    currentUser.displayName ||
                    normalizedEmail.split('@')[0] ||
                    'Community Member'
                  ).slice(0, 80),
                  email: normalizedEmail,
                  photoURL: restoredSource.photoURL || currentUser.photoURL || '',
                  role: allowedCreateRole,
                  bio: restoredSource.bio || '',
                  discordHandle: restoredSource.discordHandle || '',
                  youtubeHandle: restoredSource.youtubeHandle || (isMainAdmin ? '@obsidiuss' : ''),
                  downloadsCount: restoredSource.downloadsCount || 0,
                  downloadActivity: (restoredSource.downloadActivity || []).slice(0, 50),
                  bookmarks: (restoredSource.bookmarks || []).slice(0, 200),
                  joinedAt: restoredSource.joinedAt || new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                };
                await setDoc(userDocRef, migratedProfile, { merge: true });
                userDoc = await getDoc(userDocRef);
              }
            }

            if (userDoc.exists()) {
              const data = userDoc.data() as UserProfile;
              if (isMainAdmin && data.role !== 'Creator') {
                data.role = 'Creator';
                await updateDoc(userDocRef, {
                  role: 'Creator',
                  updatedAt: new Date().toISOString(),
                });
              }
              if (normalizedEmail && data.email !== normalizedEmail) {
                data.email = normalizedEmail;
              }
              if (active) setProfile(data);
              try {
                localStorage.setItem('obsidiuss_cached_user', JSON.stringify(data));
              } catch {
                // ignore storage errors
              }

              // Ensure publicProfiles/{uid} actually exists & matches before trusting localStorage sig
              const sig = `${data.displayName}|${data.photoURL || ''}|${data.role}|${data.bio || ''}|${data.discordHandle || ''}|${data.youtubeHandle || ''}`;
              const syncKey = `obsidiuss_pub_sig_${data.uid}`;
              let lastSig = '';
              try {
                lastSig = localStorage.getItem(syncKey) || '';
              } catch {
                // ignore
              }
              const needsSessionCheck = !syncedPublicSessionRef.current.has(data.uid);
              let shouldSyncPublic = lastSig !== sig;
              if (!shouldSyncPublic && needsSessionCheck) {
                try {
                  const pubSnap = await getDoc(doc(db, 'publicProfiles', data.uid));
                  if (!pubSnap.exists()) {
                    shouldSyncPublic = true;
                  } else {
                    syncedPublicSessionRef.current.add(data.uid);
                  }
                } catch {
                  shouldSyncPublic = true;
                }
              }
              if (shouldSyncPublic) {
                const ok = await syncPublicProfileDoc(data);
                if (ok) {
                  syncedPublicSessionRef.current.add(data.uid);
                  try {
                    localStorage.setItem(syncKey, sig);
                  } catch {
                    // ignore
                  }
                }
              }

              void syncAccountBackup(data, currentUser.emailVerified);
            } else {
              const storedPendingName = readStoredSignInName();
              const fallbackName =
                currentUser.displayName ||
                storedPendingName ||
                currentUser.email?.split('@')[0] ||
                (isMainAdmin ? 'Obsidiuss' : 'Community Member');

              const initialProfile: UserProfile = {
                uid: currentUser.uid,
                displayName: fallbackName.slice(0, 80),
                email: normalizedEmail,
                photoURL: currentUser.photoURL || '',
                role: isMainAdmin ? 'Creator' : 'Member',
                bio: isMainAdmin
                  ? 'Owner and Creator of OBSIDIUSS HUB: Obsidiuss.'
                  : '',
                discordHandle: '',
                youtubeHandle: isMainAdmin ? '@obsidiuss' : '',
                downloadsCount: 0,
                joinedAt: new Date().toISOString(),
                bookmarks: [],
              };
              await setDoc(userDocRef, initialProfile, { merge: true });
              if (active) setProfile(initialProfile);
              try {
                localStorage.setItem('obsidiuss_cached_user', JSON.stringify(initialProfile));
              } catch {
                // ignore storage errors
              }
              const pubOk = await syncPublicProfileDoc(initialProfile);
              if (pubOk) {
                syncedPublicSessionRef.current.add(initialProfile.uid);
              }
              void syncAccountBackup(initialProfile, currentUser.emailVerified);
            }
          } catch (error) {
            console.error('Error syncing user profile from Firestore:', error);
            let preservedCached: UserProfile | null = null;
            try {
              const raw = localStorage.getItem('obsidiuss_cached_user');
              const parsed = raw ? (JSON.parse(raw) as UserProfile) : null;
              if (parsed && parsed.uid === currentUser.uid) {
                preservedCached = parsed;
              }
            } catch {
              // ignore
            }
            const fallbackProfile: UserProfile = preservedCached || {
              uid: currentUser.uid,
              displayName:
                currentUser.displayName ||
                currentUser.email?.split('@')[0] ||
                (isMainAdmin ? 'Obsidiuss' : 'Community Member'),
              email: (currentUser.email || '').trim().toLowerCase(),
              photoURL: currentUser.photoURL || '',
              role: isMainAdmin ? 'Creator' : 'Member',
              bio: '',
              downloadsCount: 0,
              joinedAt: new Date().toISOString(),
              bookmarks: [],
            };
            if (active) setProfile(fallbackProfile);
          } finally {
            if (active) setLoading(false);
          }
        } else {
          setProfile(null);
          setHasAdminDoc(false);
          setLastReauthAt(null);
          try {
            localStorage.removeItem('obsidiuss_cached_user');
          } catch {
            // ignore
          }
          setLoading(false);
        }
      });
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const signInWithGoogle = async () => {
    setLoading(true);
    try {
      await authReadyPromise;
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await signInWithPopup(auth, provider);
      } catch (popupErr: any) {
        if (
          popupErr?.code === 'auth/popup-blocked' ||
          popupErr?.code === 'auth/cancelled-popup-request'
        ) {
          await signInWithRedirect(auth, provider);
          return;
        }
        throw popupErr;
      }
    } catch (err) {
      console.error('Google Sign In Error:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setLoading(true);
    try {
      await authReadyPromise;
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      console.error('Email Sign In Error:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const signUpWithEmail = async (email: string, password: string, displayName: string) => {
    setLoading(true);
    try {
      await authReadyPromise;
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const cleanName = displayName.trim().slice(0, 80) || email.split('@')[0];
      await firebaseUpdateProfile(cred.user, { displayName: cleanName });
      try {
        await sendEmailVerification(cred.user);
      } catch (verifyErr) {
        console.warn('Could not dispatch initial verification email:', verifyErr);
      }
      const isVerifiedMainAdmin = Boolean(
        cred.user.emailVerified &&
          email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase()
      );
      const userDocRef = doc(db, 'users', cred.user.uid);
      const existingSnap = await getDoc(userDocRef);
      const normalizedEmail = (cred.user.email || email).trim().toLowerCase();
      let finalProfile: UserProfile;
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as UserProfile;
        finalProfile = {
          ...existingData,
          displayName: cleanName || existingData.displayName,
          email: normalizedEmail,
          updatedAt: new Date().toISOString(),
        };
        await updateDoc(userDocRef, {
          displayName: finalProfile.displayName,
          updatedAt: finalProfile.updatedAt,
        });
      } else {
        finalProfile = {
          uid: cred.user.uid,
          displayName: cleanName,
          email: normalizedEmail,
          photoURL: '',
          role: isVerifiedMainAdmin ? 'Creator' : 'Member',
          bio: '',
          discordHandle: '',
          youtubeHandle: '',
          downloadsCount: 0,
          joinedAt: new Date().toISOString(),
          bookmarks: [],
        };
        await setDoc(userDocRef, finalProfile, { merge: true });
      }
      const pubOk = await syncPublicProfileDoc(finalProfile);
      if (pubOk) {
        syncedPublicSessionRef.current.add(finalProfile.uid);
      }
      setProfile(finalProfile);
    } catch (err) {
      console.error('Email Sign Up Error:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const sendEmailOtpLink = async (emailInput: string, displayNameInput?: string) => {
    await authReadyPromise;
    const cleanEmail = emailInput.trim();
    const actionCodeSettings = {
      url: `${window.location.origin}/signin`,
      handleCodeInApp: true,
    };

    await sendSignInLinkToEmail(auth, cleanEmail, actionCodeSettings);
    saveStoredValue(EMAIL_FOR_SIGNIN_KEY, cleanEmail);
    if (displayNameInput?.trim()) {
      saveStoredValue(NAME_FOR_SIGNIN_KEY, displayNameInput.trim().slice(0, 80));
    }
  };

  const dismissEmailLinkPrompt = () => {
    setPendingEmailLinkPrompt(false);
    setEmailLinkError(null);
    clearStoredSignInValues();
    stripFirebaseOtpParams();
  };

  const sendPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) throw new Error('Not signed in.');
    await sendEmailVerification(auth.currentUser);
  };

  const refreshAuthUser = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    // Preserve the live Firebase User instance methods instead of shallow-cloning
    setUser(auth.currentUser);
    setAuthRevision((prev) => prev + 1);
    if (auth.currentUser.emailVerified) {
      const isMain = auth.currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      if (isMain) {
        setHasAdminDoc(true);
      } else {
        try {
          const snap = await getDoc(doc(db, 'admins', auth.currentUser.uid));
          setHasAdminDoc(snap.exists() && snap.data()?.active !== false);
        } catch {
          setHasAdminDoc(false);
        }
      }
    } else {
      setHasAdminDoc(false);
    }
    return Boolean(auth.currentUser);
  };

  const reauthenticateAdmin = async (password?: string): Promise<void> => {
    const current = auth.currentUser;
    if (!current) throw new Error('No active authenticated session.');
    const providerIds = current.providerData.map((p) => p.providerId);

    if (password && current.email && providerIds.includes('password')) {
      const cred = EmailAuthProvider.credential(current.email, password);
      await reauthenticateWithCredential(current, cred);
    } else if (providerIds.includes('google.com')) {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({
        prompt: 'select_account',
        ...(current.email ? { login_hint: current.email } : {}),
      });
      await reauthenticateWithPopup(current, provider);
    } else if (password && current.email) {
      const cred = EmailAuthProvider.credential(current.email, password);
      await reauthenticateWithCredential(current, cred);
    } else {
      throw new Error('Enter your account password to re-verify your identity.');
    }

    await current.reload();
    setUser(auth.currentUser);
    setLastReauthAt(Date.now());
    setAuthRevision((prev) => prev + 1);
  };

  const signOut = async () => {
    setProfile(null);
    setUser(null);
    setHasAdminDoc(false);
    setLastReauthAt(null);
    try {
      localStorage.removeItem('obsidiuss_cached_user');
    } catch {
      // ignore
    }
    await firebaseSignOut(auth);
  };

  const updateProfileData = async (data: Partial<UserProfile>) => {
    if (!profile || !user) return;
    const safeData: Partial<UserProfile> = { ...data };
    delete safeData.role;
    delete safeData.uid;
    delete safeData.email;
    delete safeData.joinedAt;

    const now = new Date().toISOString();
    const patch = Object.fromEntries(
      Object.entries({ ...safeData, updatedAt: now }).filter(([, v]) => v !== undefined)
    );
    const updated: UserProfile = {
      ...profile,
      ...safeData,
      role: profile.role,
      uid: user.uid,
      updatedAt: now,
    };
    setProfile(updated);
    try {
      localStorage.setItem('obsidiuss_cached_user', JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }

    if (auth.currentUser && (data.displayName || data.photoURL !== undefined)) {
      try {
        await firebaseUpdateProfile(auth.currentUser, {
          displayName: data.displayName ?? auth.currentUser.displayName,
          photoURL:
            data.photoURL && data.photoURL.startsWith('http')
              ? data.photoURL
              : auth.currentUser.photoURL,
        });
      } catch (e) {
        console.warn('Could not update Firebase Auth user profile object:', e);
      }
    }

    const publicChanged =
      data.displayName !== undefined ||
      data.photoURL !== undefined ||
      data.bio !== undefined ||
      data.discordHandle !== undefined ||
      data.youtubeHandle !== undefined;

    try {
      const userRef = doc(db, 'users', user.uid);
      try {
        await updateDoc(userRef, patch);
      } catch {
        await setDoc(userRef, updated, { merge: true });
      }
      if (publicChanged) {
        const pubOk = await syncPublicProfileDoc(updated);
        if (pubOk) {
          syncedPublicSessionRef.current.add(updated.uid);
          try {
            const sig = `${updated.displayName}|${updated.photoURL || ''}|${updated.role}|${updated.bio || ''}|${updated.discordHandle || ''}|${updated.youtubeHandle || ''}`;
            localStorage.setItem(`obsidiuss_pub_sig_${updated.uid}`, sig);
          } catch {
            // ignore
          }
        }
      }
      void syncAccountBackup(updated, user.emailVerified);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const toggleBookmark = async (resourceId: string): Promise<boolean> => {
    if (!profile) return false;
    const exists = profile.bookmarks?.includes(resourceId);
    const updatedBookmarks = exists
      ? profile.bookmarks.filter((id) => id !== resourceId)
      : [...(profile.bookmarks || []), resourceId];

    await updateProfileData({ bookmarks: updatedBookmarks });
    return !exists;
  };

  const recordDownload = async (
    resourceId: string,
    resourceMeta?: { title: string; version?: string; category?: string }
  ) => {
    setDownloadHistory((prev) => {
      const next = [resourceId, ...prev.filter((id) => id !== resourceId)].slice(0, 50);
      try {
        localStorage.setItem('obsidiuss_downloads', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });

    if (profile && user) {
      const count = (profile.downloadsCount || 0) + 1;
      const prevActivity = profile.downloadActivity || [];
      const newEntry: DownloadActivityItem = {
        resourceId,
        resourceTitle: resourceMeta?.title || 'Resource Package',
        resourceVersion: resourceMeta?.version || '',
        resourceCategory: resourceMeta?.category || '',
        downloadedAt: new Date().toISOString(),
      };
      const updatedActivity = [
        newEntry,
        ...prevActivity.filter((a) => a.resourceId !== resourceId),
      ].slice(0, 30);

      await updateProfileData({
        downloadsCount: count,
        downloadActivity: updatedActivity,
      });
    }
  };

  const isVerifiedUser = Boolean(user);

  const isMainAdmin = Boolean(
    user?.emailVerified &&
      user?.email &&
      user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  const isUnverifiedAdminCandidate = Boolean(
    user &&
      !user.emailVerified &&
      user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  const isAdmin = Boolean(user?.emailVerified && (isMainAdmin || hasAdminDoc));
  const isCreator = Boolean(isMainAdmin);
  const isVip = profile?.role === 'VIP';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isAdmin,
        isCreator,
        isVip,
        isVerifiedUser,
        isUnverifiedAdminCandidate,
        lastReauthAt,
        pendingEmailLinkPrompt,
        emailLinkError,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendEmailOtpLink,
        completeEmailOtpLink,
        dismissEmailLinkPrompt,
        sendPasswordReset,
        resendVerificationEmail,
        refreshAuthUser,
        reauthenticateAdmin,
        signOut,
        updateProfileData,
        toggleBookmark,
        recordDownload,
        downloadHistory,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
