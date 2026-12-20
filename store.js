// Sync layer: Firebase Auth + Firestore with an offline copy on each device.
// Every write is applied on this device at once and sent to the cloud when online.
import {
  initializeApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence,
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut as fbSignOut, sendPasswordResetEmail,
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, setDoc, deleteDoc, writeBatch, increment
} from './firebase.js';

let auth, db, uid = null, unsubs = [];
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
export function signOut() { unsubs.forEach(f => f()); unsubs = []; return fbSignOut(auth) }

const col = n => collection(db, 'users', uid, n);
const ref = (n, id) => doc(db, 'users', uid, n, id);
const quiet = p => p.catch(e => onError(e));

export function subscribe(cb) {
  const st = { boxes: [], types: [], items: [] }, pend = {}, cache = {};
  unsubs.forEach(f => f());
  unsubs = Object.keys(st).map(n => onSnapshot(col(n), { includeMetadataChanges: true }, s => {
    st[n] = s.docs.map(d => ({ id: d.id, ...d.data() }));
    pend[n] = s.metadata.hasPendingWrites; cache[n] = s.metadata.fromCache;
    cb(st, { pending: Object.values(pend).some(Boolean), fromCache: Object.values(cache).some(Boolean) });
  }, e => onError(e)));
}

// One document per box + code + color, so the same bag added on two devices lands in one place.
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
