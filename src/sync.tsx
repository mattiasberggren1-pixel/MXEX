import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword, getAuth, isSignInWithEmailLink, onAuthStateChanged, sendPasswordResetEmail,
  sendSignInLinkToEmail, signInWithEmailAndPassword, signInWithEmailLink, signOut as fbSignOut, updatePassword,
} from 'firebase/auth';
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore/lite';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { FIREBASE } from './config';
import { emptyState, mergeStates, useStore, type State } from './store';

/** Utan konfiguration (t.ex. under bygget) körs appen helt lokalt. */
const ON = !!FIREBASE.apiKey;
const app = ON ? initializeApp(FIREBASE) : null;
export const auth = (app ? getAuth(app) : null) as ReturnType<typeof getAuth>;
if (auth) auth.languageCode = 'sv';
export const db = (app ? getFirestore(app) : null) as ReturnType<typeof getFirestore>;
const OFF_MSG = 'Molnet är inte igång just nu – din data sparas på enheten.';

/** Samma form som förut, så att resten av appen kan läsa session.user.id / .email. */
type Session = { user: { id: string; email: string } };
type SyncStatus = 'av' | 'synkar' | 'synkad' | 'fel';

type Ctx = {
  session: Session | null;
  status: SyncStatus;
  /** Loggar in – eller skapar kontot om e-posten är ny. */
  signInOrUp: (email: string, password: string) => Promise<string | null>;
  /** Skickar en inloggningslänk till e-posten (inget lösenord). */
  sendLink: (email: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  /** Skickar ett mejl med en länk för att välja nytt lösenord. */
  resetPassword: (email: string) => Promise<string | null>;
  /** Byter lösenord för den som är inloggad. */
  changePassword: (password: string) => Promise<string | null>;
  /** Inloggningslänken i mejlet fungerade inte (t.ex. för gammal). */
  linkError: string | null;
};

const SyncCtx = createContext<Ctx | null>(null);
const LINK_EMAIL = 'mxex-link-email';
/** Firestore tar max 1 MiB per dokument. */
const MAX_BYTES = 1_000_000;

/** Länkar i mejl ska leda tillbaka till den adress appen körs på (GitHub-sidan eller den egna servern). */
const appUrl = () => window.location.origin + (window.location.pathname.startsWith('/MXEX') ? '/MXEX/' : '/');

const code = (e: unknown) => (e as { code?: string })?.code ?? String(e);

export const svError = (e: unknown) => {
  const c = code(e);
  if (/invalid-credential|wrong-password|user-not-found/.test(c)) return 'Fel e-post eller lösenord.';
  if (/email-already-in-use/.test(c)) return 'Det finns redan ett konto med den e-posten – logga in i stället.';
  if (/weak-password/.test(c)) return 'Lösenordet måste vara minst 6 tecken.';
  if (/invalid-email|missing-email/.test(c)) return 'Kontrollera e-postadressen.';
  if (/too-many-requests|quota-exceeded/.test(c)) return 'För många försök just nu – vänta en stund och försök igen.';
  if (/requires-recent-login/.test(c)) return 'Av säkerhetsskäl: logga ut och in igen, byt sedan lösenord.';
  if (/invalid-action-code|expired-action-code/.test(c)) return 'Länken fungerar inte längre – den gäller en gång. Be om en ny.';
  if (/network|unavailable|deadline/.test(c)) return 'Ingen kontakt med servern – kontrollera täckningen.';
  if (/permission-denied/.test(c)) return 'Servern nekade – logga ut och in igen.';
  return 'Något gick fel (' + c.replace('auth/', '') + '). Försök igen.';
};

export function SyncProvider({ children }: { children: ReactNode }) {
  const { state, ready, replace } = useStore();
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<SyncStatus>('av');
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);
  const pushedAt = useRef(0); // updatedAt för senast uppladdade version
  const pulled = useRef(false);
  /** Vem som är inloggad just nu – svar som kommer efter utloggning/byte ignoreras. */
  const activeUser = useRef<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => !ON ? undefined : onAuthStateChanged(auth, (u) => setSession(u ? { user: { id: u.uid, email: u.email ?? '' } } : null)), []);

  // Inloggningslänk i mejlet: öppnar appen med ?mode=signIn&oobCode=…
  useEffect(() => {
    if (!ON || Platform.OS !== 'web' || !isSignInWithEmailLink(auth, window.location.href)) return;
    const href = window.location.href;
    window.history.replaceState(window.history.state, '', window.location.pathname);
    let email = localStorage.getItem(LINK_EMAIL);
    // Länken öppnades på en annan enhet än där den begärdes.
    if (!email) email = window.prompt('Skriv e-postadressen du fick länken till:')?.trim() || null;
    if (!email) return;
    signInWithEmailLink(auth, email, href)
      .then(() => localStorage.removeItem(LINK_EMAIL))
      .catch((e) => { setLinkError(svError(e)); setTimeout(() => router.push('/account'), 300); });
  }, []);

  const push = useCallback(async (s: State, userId: string) => {
    if (activeUser.current !== userId) return;
    const json = JSON.stringify(s);
    if (json.length > MAX_BYTES) return setStatus('fel');
    setStatus('synkar');
    try {
      await setDoc(doc(db, 'users', userId), { json, updatedAt: s.updatedAt || Date.now() });
    } catch {
      if (activeUser.current === userId) setStatus('fel');
      return;
    }
    if (activeUser.current !== userId) return;
    pushedAt.current = s.updatedAt;
    setStatus('synkad');
  }, []);

  /** Hämta molnets version och slå ihop med den lokala. */
  const pull = useCallback(async (userId: string) => {
    if (activeUser.current !== userId) return;
    setStatus('synkar');
    let remote: State | undefined;
    try {
      const snap = await getDoc(doc(db, 'users', userId));
      const json = snap.exists() ? (snap.data().json as string) : null;
      remote = json ? (JSON.parse(json) as State) : undefined;
    } catch {
      if (activeUser.current === userId) setStatus('fel');
      return;
    }
    if (activeUser.current !== userId) return;
    const local = stateRef.current;
    const merged = remote ? mergeStates(local, { ...emptyState, ...remote }) : local;
    if (merged !== local) replace(merged);
    pulled.current = true;
    if (!remote || JSON.stringify(merged) !== JSON.stringify(remote)) await push(merged, userId);
    else { pushedAt.current = merged.updatedAt; setStatus('synkad'); }
  }, [push, replace]);

  // Inloggad + lokal data laddad → hämta från molnet.
  const userId = session?.user.id;
  useEffect(() => {
    activeUser.current = ready && userId ? userId : null;
    if (!ready || !userId) { pulled.current = false; return; }
    const first = setTimeout(() => pull(userId), 0);
    const onActive = () => pull(userId);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && onActive());
    const onFocus = () => document.visibilityState === 'visible' && onActive();
    const onOnline = () => onActive();
    if (Platform.OS === 'web') { document.addEventListener('visibilitychange', onFocus); window.addEventListener('online', onOnline); }
    return () => {
      clearTimeout(first);
      sub.remove();
      if (Platform.OS === 'web') { document.removeEventListener('visibilitychange', onFocus); window.removeEventListener('online', onOnline); }
    };
  }, [ready, userId, pull]);

  // Lokala ändringar → ladda upp efter en kort paus.
  useEffect(() => {
    if (!userId || !pulled.current || state.updatedAt <= pushedAt.current) return;
    const t = setTimeout(() => push(stateRef.current, userId), 1500);
    return () => clearTimeout(t);
  }, [state.updatedAt, userId, push]);

  const signInOrUp = async (email: string, password: string) => {
    if (!ON) return OFF_MSG;
    const e = email.trim();
    try {
      await signInWithEmailAndPassword(auth, e, password);
      return null;
    } catch (err) {
      if (!/invalid-credential|user-not-found|wrong-password/.test(code(err))) return svError(err);
    }
    // Fel lösenord – eller så finns inget konto än. Försök skapa det.
    try {
      await createUserWithEmailAndPassword(auth, e, password);
      return null;
    } catch (err) {
      if (/email-already-in-use/.test(code(err))) return 'Fel lösenord för det här kontot. Tryck "Glömt lösenordet?" eller logga in med länk via mejl.';
      return svError(err);
    }
  };
  const sendLink = async (email: string) => {
    if (!ON) return OFF_MSG;
    try {
      await sendSignInLinkToEmail(auth, email.trim(), { url: appUrl(), handleCodeInApp: true });
      localStorage.setItem(LINK_EMAIL, email.trim());
      return null;
    } catch (e) { return svError(e); }
  };
  const resetPassword = async (email: string) => {
    if (!ON) return OFF_MSG;
    try {
      await sendPasswordResetEmail(auth, email.trim(), { url: appUrl() });
      return null;
    } catch (e) {
      // Avslöja inte om kontot finns.
      return /user-not-found/.test(code(e)) ? null : svError(e);
    }
  };
  const changePassword = async (password: string) => {
    if (!auth.currentUser) return 'Du är inte inloggad.';
    try {
      await updatePassword(auth.currentUser, password);
      return null;
    } catch (e) { return svError(e); }
  };
  const signOut = async () => {
    // Ladda upp sista ändringarna innan vi tömmer telefonen.
    if (userId && state.updatedAt > pushedAt.current) await push(stateRef.current, userId);
    activeUser.current = null;
    await fbSignOut(auth);
    pulled.current = false;
    pushedAt.current = 0;
    replace(emptyState);
  };

  return <SyncCtx.Provider value={{ session, status: userId ? status : 'av', signInOrUp, sendLink, signOut, resetPassword, changePassword, linkError }}>{children}</SyncCtx.Provider>;
}

export function useSync() {
  const c = useContext(SyncCtx);
  if (!c) throw new Error('useSync utanför SyncProvider');
  return c;
}
