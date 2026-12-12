import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { auth, db } from '../firebase/config';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInAnonymously,
  updateProfile,
  deleteUser,
  setPersistence,
  browserSessionPersistence
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  writeBatch,
  runTransaction,
  serverTimestamp
} from 'firebase/firestore';

const AuthContext = createContext();

const VALID_ROLES = ['customer', 'waiter', 'kitchen', 'cashier', 'manager', 'admin'];

const ROLE_METADATA = {
  admin: {
    role: 'admin',
    label: 'System Admin',
    defaultView: 'admin',
    defaultPath: '/admin'
  },
  manager: {
    role: 'manager',
    label: 'Manager Operations',
    defaultView: 'manager',
    defaultPath: '/manager'
  },
  cashier: {
    role: 'cashier',
    label: 'Cashier POS',
    defaultView: 'cashier',
    defaultPath: '/cashier'
  },
  waiter: {
    role: 'waiter',
    label: 'Waiter Station',
    defaultView: 'waiter',
    defaultPath: '/waiter'
  },
  kitchen: {
    role: 'kitchen',
    label: 'Kitchen Display (Chef)',
    defaultView: 'kitchen',
    defaultPath: '/kitchen'
  },
  customer: {
    role: 'customer',
    label: 'Customer',
    defaultView: 'customer',
    defaultPath: '/online'
  }
};

export const getRoleMetadata = (role = 'customer') => {
  return ROLE_METADATA[role] || ROLE_METADATA.customer;
};

export const detectRoleFromEmail = (email = '') => {
  const lower = email.trim().toLowerCase();
  if (lower.includes('admin') && !lower.startsWith('manager')) return ROLE_METADATA.admin;
  if (lower.includes('manager') || lower.endsWith('@admin.com')) return ROLE_METADATA.manager;
  if (lower.includes('cashier') || lower.endsWith('@cashier.com')) return ROLE_METADATA.cashier;
  if (lower.includes('waiter') || lower.endsWith('@waiter.com')) return ROLE_METADATA.waiter;
  if (lower.includes('chef') || lower.includes('kitchen') || lower.endsWith('@staff.com')) {
    return ROLE_METADATA.kitchen;
  }
  return ROLE_METADATA.customer;
};

export const validateRoleDomain = (email = '') => {
  const lower = email.trim().toLowerCase();
  if (!lower || !lower.includes('@')) return 'Please enter a valid email address.';
  return null;
};

const makeAuthPermError = (message) => {
  const err = new Error(message);
  err.code = 'auth/role-denied';
  return err;
};

const buildUserPayload = (firebaseUser, roleInfo, overrideDisplayName = '') => ({
  uid: firebaseUser.uid,
  email: firebaseUser.email || '',
  displayName:
    overrideDisplayName ||
    firebaseUser.displayName ||
    (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'QR Guest'),
  photoURL: firebaseUser.photoURL || null,
  isAnonymous: Boolean(firebaseUser.isAnonymous),
  role: roleInfo.role,
  roleLabel: roleInfo.label,
  defaultView: roleInfo.defaultView,
  defaultPath: roleInfo.defaultPath,
  isFirebaseAuthenticated: true
});

const fetchAuthoritativeRole = async (firebaseUser, { intendedRole = null, displayName = '' } = {}) => {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const isAnonymous = Boolean(firebaseUser.isAnonymous);
  const cleanName = String(displayName || '').trim();

  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);

  // Check if Admin/Manager issued a role invite for this email
  let inviteSnap = null;
  if (!isAnonymous && email) {
    try {
      inviteSnap = await getDoc(doc(db, 'staffInvites', email));
    } catch {
      inviteSnap = null;
    }
  }
  const hasInvite = Boolean(inviteSnap && inviteSnap.exists() && VALID_ROLES.includes(inviteSnap.data()?.role));
  const invitedRole = hasInvite ? inviteSnap.data().role : null;

  if (userSnap.exists()) {
    const docData = userSnap.data();
    if (docData.isActive === false) {
      throw makeAuthPermError('Your account has been deactivated. Contact System Admin.');
    }

    let currentRole = VALID_ROLES.includes(docData.role) ? docData.role : 'customer';

    // Allow redeeming a valid staff invite if Admin invited an existing account
    if (hasInvite && invitedRole && invitedRole !== currentRole) {
      if (intendedRole && invitedRole !== intendedRole) {
        throw makeAuthPermError(`This account is invited as "${invitedRole}", not "${intendedRole}".`);
      }
      const batch = writeBatch(db);
      batch.update(userRef, {
        role: invitedRole,
        email,
        displayName: inviteSnap.data().name || docData.displayName || cleanName || email.split('@')[0],
        updatedAt: serverTimestamp()
      });
      batch.delete(inviteSnap.ref);
      await batch.commit();
      currentRole = invitedRole;
    } else if (intendedRole && currentRole !== intendedRole) {
      throw makeAuthPermError(`This account is registered as "${currentRole}", not "${intendedRole}".`);
    }

    return {
      roleInfo: getRoleMetadata(currentRole),
      displayName: docData.displayName || cleanName || firebaseUser.displayName || ''
    };
  }

  // First-time user profile creation in Firestore (strictly validated by firestore.rules)
  const resolvedName = cleanName || firebaseUser.displayName || (email ? email.split('@')[0] : 'QR Guest');
  let assignedRole = 'customer';

  if (!isAnonymous) {
    if (hasInvite && (!intendedRole || intendedRole === invitedRole)) {
      assignedRole = invitedRole;
    } else if (intendedRole === 'admin') {
      const bootstrapRef = doc(db, 'systemConfig', 'adminBootstrap');
      const bootstrapSnap = await getDoc(bootstrapRef);
      if (bootstrapSnap.exists()) {
        throw makeAuthPermError(
          'A System Admin already exists. Additional Admin or staff accounts must be created by the existing System Admin.'
        );
      }

      // Atomic first-admin bootstrap (enforced in firestore.rules with !exists(adminBootstrap))
      await runTransaction(db, async (tx) => {
        const bSnap = await tx.get(bootstrapRef);
        if (bSnap.exists()) {
          throw makeAuthPermError('A System Admin already exists.');
        }
        tx.set(bootstrapRef, {
          adminUid: uid,
          adminEmail: email,
          createdAt: serverTimestamp()
        });
        tx.set(userRef, {
          uid,
          email,
          displayName: resolvedName,
          role: 'admin',
          isAnonymous: false,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      });

      return {
        roleInfo: getRoleMetadata('admin'),
        displayName: resolvedName
      };
    } else if (intendedRole && intendedRole !== 'customer') {
      const bootstrapSnap = await getDoc(doc(db, 'systemConfig', 'adminBootstrap'));
      if (!bootstrapSnap.exists()) {
        throw makeAuthPermError(
          'Initial setup required: Create the first Admin account under the Admin tab first, then add staff accounts in System Admin.'
        );
      }
      throw makeAuthPermError(
        'Staff accounts must be added by a System Admin or Manager before signing in with this role.'
      );
    }
  }

  if (hasInvite && assignedRole === invitedRole) {
    const batch = writeBatch(db);
    batch.set(userRef, {
      uid,
      email,
      displayName: inviteSnap.data().name || resolvedName,
      role: assignedRole,
      isAnonymous,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    batch.delete(inviteSnap.ref);
    await batch.commit();
  } else {
    await setDoc(
      userRef,
      {
        uid,
        email: email || '',
        displayName: resolvedName,
        role: assignedRole,
        isAnonymous,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  }

  return {
    roleInfo: getRoleMetadata(assignedRole),
    displayName: resolvedName
  };
};

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const authBusyRef = useRef(false);

  useEffect(() => {
    let isMounted = true;
    let unsubscribe = () => {};

    try {
      localStorage.removeItem('rm_auth_user');
      localStorage.removeItem('rm_user_roles');
      sessionStorage.removeItem('rm_auth_user');
    } catch {
      // ignore
    }

    setPersistence(auth, browserSessionPersistence)
      .catch(() => {})
      .finally(() => {
        if (!isMounted) return;
        unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
          if (!isMounted) return;
          if (!firebaseUser) {
            setCurrentUser(null);
            setLoading(false);
            return;
          }

          if (authBusyRef.current) {
            setLoading(false);
            return;
          }

          try {
            const { roleInfo, displayName } = await fetchAuthoritativeRole(firebaseUser);
            if (!isMounted) return;
            setAuthError(null);
            setCurrentUser(buildUserPayload(firebaseUser, roleInfo, displayName));
          } catch (err) {
            console.warn('Unable to verify authoritative user role from Firestore:', err);
            if (!isMounted) return;
            setAuthError(
              err?.code === 'auth/role-denied' ? err.message : 'Unable to connect to restaurant data.'
            );
            setCurrentUser(null);
          } finally {
            if (isMounted) setLoading(false);
          }
        });
      });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const ensureAnonymousSession = async () => {
    if (auth.currentUser) {
      if (!currentUser) {
        try {
          const { roleInfo, displayName } = await fetchAuthoritativeRole(auth.currentUser);
          setCurrentUser(buildUserPayload(auth.currentUser, roleInfo, displayName));
        } catch (err) {
          return {
            success: false,
            error:
              err?.code === 'auth/role-denied'
                ? err.message
                : 'Unable to connect to restaurant data.'
          };
        }
      }
      return { success: true, uid: auth.currentUser.uid };
    }

    authBusyRef.current = true;
    try {
      await setPersistence(auth, browserSessionPersistence).catch(() => {});
      const cred = await signInAnonymously(auth);
      const { roleInfo, displayName } = await fetchAuthoritativeRole(cred.user, {
        intendedRole: 'customer',
        displayName: 'QR Guest'
      });
      const userData = buildUserPayload(cred.user, roleInfo, displayName);
      setCurrentUser(userData);
      return { success: true, uid: cred.user.uid, user: userData };
    } catch (err) {
      console.warn('Anonymous QR authentication failed:', err);
      return {
        success: false,
        error:
          err?.code === 'auth/operation-not-allowed'
            ? 'Anonymous authentication must be enabled in Firebase Authentication.'
            : 'Unable to connect to restaurant data.'
      };
    } finally {
      authBusyRef.current = false;
    }
  };

  const loginWithEmail = async (email, password, intendedRole = null) => {
    setAuthError(null);
    const trimmedEmail = email.trim().toLowerCase();

    const domainError = validateRoleDomain(trimmedEmail);
    if (domainError) {
      return { success: false, error: domainError };
    }

    authBusyRef.current = true;
    try {
      await setPersistence(auth, browserSessionPersistence).catch(() => {});
      const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      const { roleInfo, displayName } = await fetchAuthoritativeRole(cred.user, { intendedRole });

      const userData = buildUserPayload(cred.user, roleInfo, displayName);
      setCurrentUser(userData);
      return { success: true, user: userData };
    } catch (err) {
      try {
        await signOut(auth);
      } catch {
        // ignore
      }
      setCurrentUser(null);

      let errorDisplay = 'Unable to connect to restaurant data.';
      if (err?.code === 'auth/role-denied') {
        errorDisplay = err.message;
      } else if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        errorDisplay = 'No registered account found with this email or invalid password.';
      } else if (err.code === 'auth/wrong-password') {
        errorDisplay = 'Incorrect password. Please verify your credentials.';
      } else if (err.code === 'auth/invalid-email') {
        errorDisplay = 'Invalid email address format.';
      } else if (err.code === 'auth/too-many-requests') {
        errorDisplay = 'Too many failed login attempts. Please wait a moment and try again.';
      } else if (err.code === 'permission-denied') {
        errorDisplay = 'Firestore rules rejected access. Ensure firestore.rules are deployed.';
      }

      return { success: false, error: errorDisplay };
    } finally {
      authBusyRef.current = false;
    }
  };

  const signupWithEmail = async (email, password, name, intendedRole = 'customer') => {
    setAuthError(null);
    const trimmedEmail = email.trim().toLowerCase();

    const domainError = validateRoleDomain(trimmedEmail);
    if (domainError) {
      return { success: false, error: domainError };
    }

    if (!password || password.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters long.' };
    }

    // Fail fast before creating an Auth account if no Admin has been bootstrapped yet and user chose staff
    if (intendedRole && intendedRole !== 'customer' && intendedRole !== 'admin') {
      try {
        const bootstrapSnap = await getDoc(doc(db, 'systemConfig', 'adminBootstrap'));
        if (!bootstrapSnap.exists()) {
          return {
            success: false,
            error:
              'Initial setup required: Create the first Admin account under the Admin tab first, then add staff in System Admin.'
          };
        }
      } catch {
        return { success: false, error: 'Unable to connect to restaurant data.' };
      }
    }

    authBusyRef.current = true;
    let createdUser = null;
    try {
      await setPersistence(auth, browserSessionPersistence).catch(() => {});
      const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      createdUser = cred.user;
      const cleanName = name?.trim() || trimmedEmail.split('@')[0];
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
      }

      const { roleInfo, displayName } = await fetchAuthoritativeRole(cred.user, {
        intendedRole,
        displayName: cleanName
      });

      const userData = buildUserPayload(cred.user, roleInfo, displayName);
      setCurrentUser(userData);
      return { success: true, user: userData, registered: true };
    } catch (err) {
      if (createdUser) {
        try {
          await deleteUser(createdUser);
        } catch {
          await signOut(auth).catch(() => {});
        }
      }
      setCurrentUser(null);

      let errorDisplay = 'Unable to connect to restaurant data.';
      if (err?.code === 'auth/role-denied') {
        errorDisplay = err.message;
      } else if (err.code === 'auth/email-already-in-use') {
        errorDisplay = 'An account with this email already exists. Please sign in instead.';
      } else if (err.code === 'auth/weak-password') {
        errorDisplay = 'Password is too weak. Please use at least 6 characters.';
      } else if (err.code === 'auth/invalid-email') {
        errorDisplay = 'Invalid email address format.';
      } else if (err.code === 'permission-denied') {
        errorDisplay = 'Permission denied by Firestore rules. Ensure firestore.rules are deployed.';
      }

      return { success: false, error: errorDisplay };
    } finally {
      authBusyRef.current = false;
    }
  };

  const loginWithGoogle = async () => {
    authBusyRef.current = true;
    try {
      await setPersistence(auth, browserSessionPersistence).catch(() => {});
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      const { roleInfo, displayName } = await fetchAuthoritativeRole(cred.user);

      const userData = buildUserPayload(cred.user, roleInfo, displayName);
      setCurrentUser(userData);
      return { success: true, user: userData };
    } catch (err) {
      try {
        await signOut(auth);
      } catch {
        // ignore
      }
      setCurrentUser(null);
      return {
        success: false,
        error:
          err?.code === 'auth/role-denied'
            ? err.message
            : 'Unable to connect to restaurant data.'
      };
    } finally {
      authBusyRef.current = false;
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (e) {
      console.warn('Signout warning:', e);
    }
    setCurrentUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        loading,
        authError,
        loginWithEmail,
        signupWithEmail,
        loginWithGoogle,
        ensureAnonymousSession,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
