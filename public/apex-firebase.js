let initializeApp;
let getAuth;
let GoogleAuthProvider;
let onAuthStateChanged;
let signInWithPopup;
let signInWithEmailAndPassword;
let createUserWithEmailAndPassword;
let sendEmailVerification;
let sendPasswordResetEmail;
let signOut;
let getFirestore;
let initializeFirestore;
let doc;
let getDoc;
let getDocFromServer;
let setDoc;
let updateDoc;
let addDoc;
let collection;
let query;
let where;
let orderBy;
let limit;
let getDocs;
let serverTimestamp;
let sdkLoaded = false;
let bootInFlight = false;

async function loadFirebaseSdks() {
  if (sdkLoaded) return;
  const [appMod, authMod, fsMod] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js'),
  ]);
  initializeApp = appMod.initializeApp;
  getAuth = authMod.getAuth;
  GoogleAuthProvider = authMod.GoogleAuthProvider;
  onAuthStateChanged = authMod.onAuthStateChanged;
  signInWithPopup = authMod.signInWithPopup;
  signInWithEmailAndPassword = authMod.signInWithEmailAndPassword;
  createUserWithEmailAndPassword = authMod.createUserWithEmailAndPassword;
  sendEmailVerification = authMod.sendEmailVerification;
  sendPasswordResetEmail = authMod.sendPasswordResetEmail;
  signOut = authMod.signOut;
  getFirestore = fsMod.getFirestore;
  initializeFirestore = fsMod.initializeFirestore;
  doc = fsMod.doc;
  getDoc = fsMod.getDoc;
  getDocFromServer = fsMod.getDocFromServer;
  setDoc = fsMod.setDoc;
  updateDoc = fsMod.updateDoc;
  addDoc = fsMod.addDoc;
  collection = fsMod.collection;
  query = fsMod.query;
  where = fsMod.where;
  orderBy = fsMod.orderBy;
  limit = fsMod.limit;
  getDocs = fsMod.getDocs;
  serverTimestamp = fsMod.serverTimestamp;
  sdkLoaded = true;
}

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

let app = null;
let auth = null;
let db = null;
let googleProvider = null;
let currentUser = null;
let profileData = null;
let circuitRecords = {};
let raceHistory = [];
let authReady = false;
let initFailed = false;

const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

function sanitizeCircuitId(raw) {
  const clean = String(raw || 'valencia')
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean && ID_REGEX.test(clean) ? clean : 'valencia';
}

function sanitizeDisplayName(raw, fallback = 'Piloto') {
  const clean = String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 60);
  return clean || fallback;
}

function sanitizePhotoUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) return '';
  return s.slice(0, 500);
}

const ALLOWED_LIVERIES = new Set(['scuderia', 'birel', 'tony', 'papaya', 'custom']);
const ALLOWED_LEADERBOARD_MODES = new Set(['race', 'timeTrial', 'story', 'online']);

function clampInt(val, min, max, fallback = 0) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeKartNumber(raw) {
  const clean = String(raw ?? '07').replace(/\D/g, '').slice(0, 2);
  return clean.length >= 1 ? clean : '07';
}

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function emitAuthChanged() {
  const rawDisplay = currentUser && typeof currentUser.displayName === 'string' ? currentUser.displayName.trim() : '';
  const rawEmail = currentUser && typeof currentUser.email === 'string' ? currentUser.email.trim() : '';
  const emailPrefix = rawEmail ? rawEmail.split('@')[0] : '';
  const rawPhoto = currentUser && typeof currentUser.photoURL === 'string' ? currentUser.photoURL.trim() : '';
  window.dispatchEvent(
    new CustomEvent('apex:auth-changed', {
      detail: {
        ready: authReady,
        available: !initFailed && Boolean(auth && db),
        user: currentUser
          ? {
              uid: currentUser.uid,
              displayName: rawDisplay || emailPrefix || 'Piloto',
              email: rawEmail,
              photoURL: rawPhoto,
              emailVerified: Boolean(currentUser.emailVerified),
            }
          : null,
        profile: profileData,
        circuitRecords: { ...circuitRecords },
        history: [...raceHistory],
      },
    })
  );
}

async function testConnection() {
  if (!db) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    if (typeof window.__APEX_CHECK_FIRESTORE_REACHABLE__ === 'function') {
      const ok = await window.__APEX_CHECK_FIRESTORE_REACHABLE__(false);
      if (!ok) return;
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error || '');
    if (msg.includes('the client is offline') || msg.includes('unavailable') || msg.includes('Could not reach Cloud Firestore')) {
      return;
    }
  }
}

function isTransientOfflineError(error) {
  const code = error && typeof error === 'object' ? String(error.code || '') : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    /the client is offline|could not reach cloud firestore|network error|failed to fetch/i.test(msg)
  );
}

async function ensureUserProfile(user, localSeed) {
  if (!db || !user || !user.emailVerified) return null;
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    if (isTransientOfflineError(error)) return null;
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const emailStr = typeof user.email === 'string' ? user.email.trim() : '';
  const emailPrefix = emailStr ? emailStr.split('@')[0] : '';
  const desiredName = sanitizeDisplayName(
    user.displayName || localSeed?.name || emailPrefix,
    'Piloto'
  );
  const desiredPhoto = sanitizePhotoUrl(typeof user.photoURL === 'string' ? user.photoURL : '');

  if (!snap.exists()) {
    const seedRaces = clampInt(localSeed?.races, 0, 100000, 0);
    const seedWins = Math.min(seedRaces, clampInt(localSeed?.wins, 0, 100000, 0));
    const seedBest = clampInt(localSeed?.bestLapMs, 0, 600000, 0);
    const newDoc = {
      ownerId: user.uid,
      displayName: desiredName,
      email: emailStr.slice(0, 120),
      photoURL: desiredPhoto,
      races: seedRaces,
      wins: seedWins,
      bestLapMs: seedBest >= 5000 ? seedBest : 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(ref, newDoc);
    } catch (error) {
      if (isTransientOfflineError(error)) return null;
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
    return {
      ...newDoc,
      bestByCircuit: {},
    };
  }

  const existing = snap.data() || {};
  return {
    ownerId: existing.ownerId || user.uid,
    displayName: sanitizeDisplayName(existing.displayName || desiredName, 'Piloto'),
    email: typeof existing.email === 'string' && existing.email ? existing.email : emailStr,
    photoURL: sanitizePhotoUrl(typeof existing.photoURL === 'string' && existing.photoURL ? existing.photoURL : desiredPhoto),
    races: clampInt(existing.races, 0, 100000, 0),
    wins: clampInt(existing.wins, 0, 100000, 0),
    bestLapMs: clampInt(existing.bestLapMs, 0, 600000, 0),
    bestByCircuit: {},
  };
}

async function fetchCircuitRecords(uid) {
  if (!db || !uid) return {};
  const path = `users/${uid}/circuitRecords`;
  try {
    const q = query(
      collection(db, 'users', uid, 'circuitRecords'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const map = {};
    snap.forEach((d) => {
      const data = d.data();
      if (data && typeof data.circuitId === 'string' && Number.isFinite(data.bestLapMs)) {
        map[data.circuitId] = data.bestLapMs;
      }
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function fetchRaceHistory(uid) {
  if (!db || !uid || !currentUser?.emailVerified) return [];
  const path = `users/${uid}/races`;
  try {
    const q = query(
      collection(db, 'users', uid, 'races'),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    const list = [];
    snap.forEach((d) => {
      const data = d.data();
      list.push({
        id: d.id,
        circuitId: data.circuitId || 'valencia',
        mode: data.mode || 'race',
        position: clampInt(data.position, 0, 30, 0),
        lapMs: clampInt(data.lapMs, 0, 600000, 0),
        isRace: Boolean(data.isRace),
        createdAtMs: data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now(),
      });
    });
    list.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return list.slice(0, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function fetchLeaderboard(circuitId, maxResults = 25) {
  if (!db || !currentUser || !currentUser.emailVerified) return [];
  const safeCircuit = sanitizeCircuitId(circuitId);
  const safeLimit = clampInt(maxResults, 1, 50, 25);
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('circuitId', '==', safeCircuit),
      where('bestLapMs', '>=', 10000),
      orderBy('bestLapMs', 'asc'),
      limit(safeLimit)
    );
    const snap = await getDocs(q);
    const rows = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      const ms = clampInt(data.bestLapMs, 0, 600000, 0);
      if (ms < 10000) return;
      rows.push({
        id: d.id,
        uid: String(data.uid || ''),
        displayName: sanitizeDisplayName(data.displayName, 'Piloto').slice(0, 28),
        circuitId: sanitizeCircuitId(data.circuitId || safeCircuit),
        liveryId: ALLOWED_LIVERIES.has(String(data.liveryId || '')) ? String(data.liveryId) : 'custom',
        kartNumber: sanitizeKartNumber(data.kartNumber),
        bestLapMs: ms,
        mode: ALLOWED_LEADERBOARD_MODES.has(String(data.mode || '')) ? String(data.mode) : 'race',
      });
    });
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function upsertLeaderboardEntry({ circuitId, bestLapMs, displayName, liveryId, kartNumber, mode }) {
  if (!db || !currentUser || !currentUser.emailVerified) return false;
  const safeCircuit = sanitizeCircuitId(circuitId);
  const safeLap = clampInt(bestLapMs, 0, 600000, 0);
  if (safeLap < 10000 || safeLap > 600000) return false;
  const uid = currentUser.uid;
  const entryId = `${safeCircuit}_${uid}`;
  const path = `leaderboard/${entryId}`;
  const ref = doc(db, 'leaderboard', entryId);
  const emailStr = typeof currentUser.email === 'string' ? currentUser.email.trim() : '';
  const emailPrefix = emailStr ? emailStr.split('@')[0] : '';
  const safeName = sanitizeDisplayName(
    displayName || profileData?.displayName || currentUser.displayName || emailPrefix,
    'Piloto'
  ).slice(0, 28);
  const safeLivery = ALLOWED_LIVERIES.has(String(liveryId || '')) ? String(liveryId) : 'custom';
  const safeNum = sanitizeKartNumber(kartNumber);
  const safeMode = ALLOWED_LEADERBOARD_MODES.has(String(mode || '')) ? String(mode) : 'race';
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const prevMs = Number(snap.data()?.bestLapMs ?? Infinity);
      if (safeLap < prevMs) {
        await updateDoc(ref, {
          displayName: safeName,
          liveryId: safeLivery,
          kartNumber: safeNum,
          bestLapMs: safeLap,
          mode: safeMode,
          updatedAt: serverTimestamp(),
        });
        return true;
      }
      return false;
    }
    await setDoc(ref, {
      uid,
      displayName: safeName,
      circuitId: safeCircuit,
      liveryId: safeLivery,
      kartNumber: safeNum,
      bestLapMs: safeLap,
      mode: safeMode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function syncSignedInUser(user, localSeed) {
  if (!user) {
    profileData = null;
    circuitRecords = {};
    raceHistory = [];
    emitAuthChanged();
    return;
  }
  const prof = await ensureUserProfile(user, localSeed);
  if (prof) {
    profileData = prof;
    const [recs, hist] = await Promise.all([
      fetchCircuitRecords(user.uid).catch(() => ({})),
      fetchRaceHistory(user.uid).catch(() => []),
    ]);
    circuitRecords = recs || {};
    raceHistory = hist || [];
    profileData.bestByCircuit = { ...circuitRecords };
  }
  emitAuthChanged();
}

async function ensureAuthReady() {
  if (!auth && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    await boot();
  }
}

async function signInWithGoogle(localSeed) {
  await ensureAuthReady();
  if (!auth || !googleProvider) {
    throw new Error('Firebase no está disponible en este momento.');
  }
  const cred = await signInWithPopup(auth, googleProvider);
  if (cred?.user) {
    currentUser = cred.user;
    await syncSignedInUser(cred.user, localSeed);
  }
  return currentUser;
}

async function signInWithEmail(email, password, localSeed) {
  await ensureAuthReady();
  if (!auth) {
    throw new Error('Firebase no está disponible en este momento.');
  }
  const cred = await signInWithEmailAndPassword(auth, email, password);
  if (cred?.user) {
    currentUser = cred.user;
    await syncSignedInUser(cred.user, localSeed);
  }
  return currentUser;
}

async function createAccountWithEmail(email, password, localSeed) {
  await ensureAuthReady();
  if (!auth) {
    throw new Error('Firebase no está disponible en este momento.');
  }
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  let verificationSent = false;
  if (cred?.user) {
    try {
      await sendEmailVerification(cred.user);
      verificationSent = true;
    } catch (_err) {
      // Do not block account creation if verification email cannot be sent right now.
    }
    currentUser = cred.user;
    await syncSignedInUser(cred.user, localSeed);
  }
  return { user: currentUser, verificationSent };
}

async function resendVerificationEmail() {
  if (!auth || !currentUser || currentUser.emailVerified) return false;
  await sendEmailVerification(currentUser);
  return true;
}

async function sendPasswordReset(email) {
  await ensureAuthReady();
  if (!auth) {
    throw new Error('Firebase no está disponible en este momento.');
  }
  await sendPasswordResetEmail(auth, email);
  return true;
}

async function signOutGoogle() {
  if (!auth) return;
  await signOut(auth);
  currentUser = null;
  profileData = null;
  circuitRecords = {};
  raceHistory = [];
  emitAuthChanged();
}

async function saveRaceRecord({ circuitId, mode, lapMs, position, isRace, liveryId, kartNumber, leaderboardMode }) {
  if (!db || !currentUser || !currentUser.emailVerified) return null;
  const uid = currentUser.uid;
  const safeCircuit = sanitizeCircuitId(circuitId);
  const safeMode = mode === 'practice' ? 'practice' : 'race';
  const safePos = clampInt(position, 0, 30, 0);
  const rawLap = Number(lapMs);
  const safeLap = Number.isFinite(rawLap) && rawLap >= 5000 && rawLap <= 600000 ? Math.round(rawLap) : 0;
  const raceFlag = Boolean(isRace);

  if (!profileData) {
    profileData = await ensureUserProfile(currentUser, null);
  }
  if (!profileData) return null;

  // 1. Update aggregate profile stats (monotonic)
  const nextRaces = clampInt((profileData.races || 0) + (raceFlag ? 1 : 0), 0, 100000, 0);
  const nextWins = Math.min(
    nextRaces,
    clampInt((profileData.wins || 0) + (raceFlag && safePos === 1 ? 1 : 0), 0, 100000, 0)
  );
  const prevBest = clampInt(profileData.bestLapMs, 0, 600000, 0);
  let nextBest = prevBest;
  if (safeLap >= 5000 && (prevBest === 0 || safeLap < prevBest)) {
    nextBest = safeLap;
  }

  const shouldUpdateProfile =
    nextRaces !== profileData.races ||
    nextWins !== profileData.wins ||
    nextBest !== prevBest;

  if (shouldUpdateProfile) {
    const userPath = `users/${uid}`;
    try {
      const emailPrefix = typeof currentUser.email === 'string' ? currentUser.email.split('@')[0] : '';
      await updateDoc(doc(db, 'users', uid), {
        displayName: sanitizeDisplayName(
          profileData.displayName || currentUser.displayName || emailPrefix,
          'Piloto'
        ),
        photoURL: sanitizePhotoUrl(
          (typeof profileData.photoURL === 'string' && profileData.photoURL) ||
            (typeof currentUser.photoURL === 'string' && currentUser.photoURL) ||
            ''
        ),
        races: nextRaces,
        wins: nextWins,
        bestLapMs: nextBest,
        updatedAt: serverTimestamp(),
      });
      profileData.races = nextRaces;
      profileData.wins = nextWins;
      profileData.bestLapMs = nextBest;
    } catch (error) {
      if (isTransientOfflineError(error)) return null;
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  // 2. Append immutable race/lap record to history subcollection
  const racesPath = `users/${uid}/races`;
  try {
    const created = await addDoc(collection(db, 'users', uid, 'races'), {
      ownerId: uid,
      circuitId: safeCircuit,
      mode: safeMode,
      position: safePos,
      lapMs: safeLap,
      isRace: raceFlag,
      createdAt: serverTimestamp(),
    });
    raceHistory.unshift({
      id: created.id,
      circuitId: safeCircuit,
      mode: safeMode,
      position: safePos,
      lapMs: safeLap,
      isRace: raceFlag,
      createdAtMs: Date.now(),
    });
    if (raceHistory.length > 20) raceHistory.length = 20;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, racesPath);
  }

  // 3. Upsert per-circuit personal best (only if strictly faster)
  if (safeLap >= 5000) {
    const prevCircuit = circuitRecords[safeCircuit];
    if (!prevCircuit || safeLap < prevCircuit) {
      const recPath = `users/${uid}/circuitRecords/${safeCircuit}`;
      const recRef = doc(db, 'users', uid, 'circuitRecords', safeCircuit);
      try {
        if (!prevCircuit) {
          await setDoc(recRef, {
            ownerId: uid,
            circuitId: safeCircuit,
            bestLapMs: safeLap,
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(recRef, {
            bestLapMs: safeLap,
            updatedAt: serverTimestamp(),
          });
        }
        circuitRecords[safeCircuit] = safeLap;
        profileData.bestByCircuit = { ...circuitRecords };
      } catch (error) {
        handleFirestoreError(error, prevCircuit ? OperationType.UPDATE : OperationType.CREATE, recPath);
      }
    }
  }

  // 4. Publish best lap to global leaderboard when eligible (>= 10s)
  if (safeLap >= 10000) {
    try {
      await upsertLeaderboardEntry({
        circuitId: safeCircuit,
        bestLapMs: safeLap,
        displayName: profileData.displayName,
        liveryId,
        kartNumber,
        mode: leaderboardMode || (safeMode === 'practice' ? 'timeTrial' : 'race'),
      });
    } catch (_err) {
      // Do not fail personal record saving if leaderboard sync is denied/unavailable.
    }
  }

  emitAuthChanged();
  return {
    name: profileData.displayName,
    races: profileData.races,
    wins: profileData.wins,
    bestLapMs: profileData.bestLapMs > 0 ? profileData.bestLapMs : null,
    bestByCircuit: { ...circuitRecords },
  };
}

let activeBootPromise = null;
async function boot() {
  if (activeBootPromise) return activeBootPromise;
  if (auth && db && !initFailed) return;
  bootInFlight = true;
  activeBootPromise = (async () => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    initFailed = true;
    authReady = true;
    bootInFlight = false;
    emitAuthChanged();
    return;
  }
  try {
    await loadFirebaseSdks();
    const resp = await fetch('/firebase-applet-config.json', { cache: 'no-store' });
    if (!resp.ok) {
      initFailed = true;
      authReady = true;
      emitAuthChanged();
      return;
    }
    const cfg = await resp.json();
    if (!cfg?.apiKey || !cfg?.projectId || !cfg?.firestoreDatabaseId) {
      initFailed = true;
      authReady = true;
      emitAuthChanged();
      return;
    }

    app = initializeApp(cfg);
    auth = getAuth(app);
    try {
      db = initializeFirestore(
        app,
        {
          experimentalForceLongPolling: false,
          experimentalAutoDetectLongPolling: true,
          experimentalLongPollingOptions: { timeoutSeconds: 8 },
          ignoreUndefinedProperties: true,
        },
        cfg.firestoreDatabaseId
      );
    } catch (_initErr) {
      db = getFirestore(app, cfg.firestoreDatabaseId);
    }
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });

    onAuthStateChanged(auth, async (user) => {
      if (user && user.emailVerified && typeof window.__APEX_CHECK_FIRESTORE_REACHABLE__ === 'function') { window.__APEX_CHECK_FIRESTORE_REACHABLE__(false).catch(() => {}); }
      currentUser = user || null;
      authReady = true;
      try {
        await syncSignedInUser(currentUser, null);
      } catch (err) {
        console.error('Auth sync failed:', err);
        emitAuthChanged();
      }
    });
    initFailed = false;
  } catch (err) {
    console.warn('Firebase init skipped:', err?.message || err);
    initFailed = true;
    authReady = true;
    emitAuthChanged();
  } finally {
    bootInFlight = false;
    activeBootPromise = null;
  }
  })();
  return activeBootPromise;
}

window.addEventListener('online', () => {
  if (initFailed && !bootInFlight) {
    boot();
  }
});

window.__APEX_FIREBASE__ = {
  isReady: () => authReady,
  isAvailable: () => !initFailed && Boolean(auth && db),
  getUser: () => currentUser,
  getProfile: () => profileData,
  getCircuitRecords: () => ({ ...circuitRecords }),
  getHistory: () => [...raceHistory],
  signInWithGoogle,
  signInWithEmail,
  createAccountWithEmail,
  resendVerificationEmail,
  sendPasswordReset,
  signOutGoogle,
  saveRaceRecord,
  fetchLeaderboard,
  upsertLeaderboardEntry,
  refreshHistory: async () => {
    if (!currentUser || !currentUser.emailVerified) return [];
    raceHistory = await fetchRaceHistory(currentUser.uid);
    emitAuthChanged();
    return raceHistory;
  },
};

boot();
