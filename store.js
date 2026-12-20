// Sync layer: Firebase Auth + Firestore with an offline copy on each device.
// Every write is applied on this device at once and sent to the cloud when online.
// Data lives at users/{uid}/inventories/{inventoryId}/{boxes|types|items}/...
import {
  initializeApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence,
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut as fbSignOut, sendPasswordResetEmail,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, setDoc, deleteDoc, writeBatch, increment, getDocs, getDocsFromServer
} from './firebase.js';

let auth, db, uid = null, inv = null, invUnsub = null, dataUnsubs = [];
export let onError = () => {};
export const setErrorHandler = fn => { onError = fn };

export function init(config) {
  const app = initializeApp(config);
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
}

export const onUser = cb => onAuthStateChanged(auth, u => { uid = u ? u.uid : null; cb(u ? { email: u.email } : null) });
export const signIn = (e, p) => signInWithEmailAndPassword(auth, e, p);
export const signUp = (e, p) => createUserWithEmailAndPassword(auth, e, p);
export const resetPassword = e => sendPasswordResetEmail(auth, e);
export function signOut() { stopAll(); return fbSignOut(auth) }
function stopAll() { invUnsub?.(); invUnsub = null; dataUnsubs.forEach(f => f()); dataUnsubs = [] }

const quiet = p => p.catch(e => onError(e));
const invCol = () => collection(db, 'users', uid, 'inventories');
const col = n => collection(db, 'users', uid, 'inventories', inv, n);
const ref = (n, id) => doc(db, 'users', uid, 'inventories', inv, n, id);
const KINDS = ['boxes', 'types', 'items'];

// ---------- inventories ----------
export function subscribeInventories(cb) {
  invUnsub?.();
  invUnsub = onSnapshot(invCol(), { includeMetadataChanges: true },
    s => cb(s.docs.map(d => ({ id: d.id, ...d.data() })), { fromCache: s.metadata.fromCache, pending: s.metadata.hasPendingWrites }),
    e => onError(e));
}
export function addInventory(name) { const r = doc(invCol()); quiet(setDoc(r, { name, created: Date.now() })); return r.id }
export const renameInventory = (id, name) => quiet(setDoc(doc(invCol(), id), { name }, { merge: true }));
export async function deleteInventory(id) {
  const b = writeBatch(db);
  for (const n of KINDS) (await getDocs(collection(db, 'users', uid, 'inventories', id, n))).forEach(d => b.delete(d.ref));
  b.delete(doc(invCol(), id));
  quiet(b.commit());
}

// One-time move of data saved by the first version (users/{uid}/boxes etc.) into an inventory called "Bags".
// Runs only when the server confirms there are no inventories yet. The old copy is left as a backup.
export async function migrateOldData() {
  const old = {};
  for (const n of KINDS) old[n] = (await getDocsFromServer(collection(db, 'users', uid, n))).docs;
  if (!KINDS.some(n => old[n].length)) return false;
  const writes = [[doc(invCol(), 'bags'), { name: 'Bags', created: Date.now() }]];
  for (const n of KINDS) old[n].forEach(d => writes.push([doc(db, 'users', uid, 'inventories', 'bags', n, d.id), d.data()]));
  for (let i = 0; i < writes.length; i += 400) {
    const b = writeBatch(db); writes.slice(i, i + 400).forEach(([r, v]) => b.set(r, v)); await b.commit();
  }
  return true;
}

// ---------- one inventory ----------
export function subscribe(inventoryId, cb) {
  dataUnsubs.forEach(f => f()); inv = inventoryId;
  const st = { boxes: [], types: [], items: [] }, pend = {}, cache = {};
  dataUnsubs = KINDS.map(n => onSnapshot(col(n), { includeMetadataChanges: true }, s => {
    st[n] = s.docs.map(d => ({ id: d.id, ...d.data() }));
    pend[n] = s.metadata.hasPendingWrites; cache[n] = s.metadata.fromCache;
    cb({ ...st }, { pending: Object.values(pend).some(Boolean), fromCache: Object.values(cache).some(Boolean) });
  }, e => onError(e)));
}

// One document per box + code + color, so the same item added on two devices lands in one place.
export const itemId = (box, code, color) => encodeURIComponent([box, code, color.toLowerCase()].join('|'));
const typeId = code => encodeURIComponent(code);

// Counts are stored as "+n / -n" changes, so offline edits on both devices add up instead of overwriting.
export function addQty(box, code, color, delta) {
  quiet(setDoc(ref('items', itemId(box, code, color)), { box, code, color, qty: increment(delta) }, { merge: true }));
  quiet(setDoc(ref('types', typeId(code)), { code }, { merge: true }));
}
export const removeItem = id => quiet(deleteDoc(ref('items', id)));

export function addBox(n) { const r = doc(col('boxes')); quiet(setDoc(r, { n, label: '', created: Date.now() })); return r.id }
export const updateBox = (id, f) => quiet(setDoc(ref('boxes', id), f, { merge: true }));
export function deleteBox(id, itemIds) {
  const b = writeBatch(db); b.delete(ref('boxes', id)); itemIds.forEach(i => b.delete(ref('items', i))); quiet(b.commit());
}
export function moveAll(to, items) {
  const b = writeBatch(db);
  items.forEach(i => {
    b.set(ref('items', itemId(to, i.code, i.color)), { box: to, code: i.code, color: i.color, qty: increment(i.qty) }, { merge: true });
    b.delete(ref('items', i.id));
  });
  quiet(b.commit());
}

export const setType = (code, f) => quiet(setDoc(ref('types', typeId(code)), { code, ...f }, { merge: true }));
export const deleteType = code => quiet(deleteDoc(ref('types', typeId(code))));
