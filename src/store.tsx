import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { findModel, type ForkId, type ShockId } from './data/bikes';
import { isFrequent, isHobby, serviceTemplate, type Src } from './data/service';
import type { Rider, Terrain } from './logic/suspension';

export type Clickers = {
  forkComp?: number;
  forkReb?: number;
  shockLsc?: number;
  shockHsc?: number;
  shockReb?: number;
};

export type Bike = {
  id: string;
  modelId: string;
  year: number;
  nickname?: string;
  fork: ForkId;
  shock: ShockId;
  /** Monterade fjädrar/tryck. Tomt = fabriksstandard. */
  forkSpring?: number;
  shockSpring?: number;
  airBar?: number;
  springsChanged?: boolean;
  /** Fabrikens standardklick (klick ut från helt stängd) från instruktionsboken. */
  stock: Clickers;
  hours: number;
  /** Mätarställning i km (valfritt – för hojar som körs på väg/i skog). */
  km?: number;
  /** När timmar/km senast uppdaterades (ms) – för påminnelsen. */
  hoursAt?: number;
  /** Litet foto (JPEG som data-URL, ca 15 kB). */
  photo?: string;
  /** Starttid (ms) för pågående körning – timmarna läggs till när den stoppas. */
  rideStart?: number;
  /** Version av serviceschemat som cykelns poster uppgraderats till. */
  svc?: number;
};

export type EngineMap = {
  id: string;
  name: string;
  bikeId?: string;
  ecu: string;
  model?: string; // t.ex. "Yamaha YZ450F 2024" för den som tar emot
  fuel?: number[][];
  ign?: number[][];
  /** Mapp-plats 2 (cyklar med två mappar på styret). */
  fuel2?: number[][];
  ign2?: number[][];
  settings: Record<string, string>;
  notes: string;
  created: number;
  author?: string;
};

export type SessionLog = {
  id: string;
  bikeId?: string;
  date: number;
  track: string;
  terrain: Terrain;
  setup: string;
  rating: number;
  notes: string;
};

export type Service = {
  id: string;
  bikeId: string;
  key?: string;
  name: string;
  what?: string;
  intervalH?: number;
  months?: number;
  /** Intervall i km (valfritt). */
  intervalKm?: number;
  once?: boolean;
  done?: boolean;
  src?: Src | 'egen' | 'manual' | 'delad';
  lastH: number;
  lastKm?: number;
  lastDate?: number;
};

export type ServiceLog = { id: string; bikeId: string; name: string; date: number; hours: number; km?: number; note?: string };

export type Settings = {
  /** Visa avstånd i km eller engelska miles. */
  unit: 'km' | 'mi';
  /** Påminnelser i telefonen när service närmar sig. */
  notify?: boolean;
  /** Senaste dag (YYYY-MM-DD) en påminnelse visades. */
  notifiedDay?: string;
};

export type State = {
  rider: Rider & { name: string };
  settings: Settings;
  bikes: Bike[];
  activeBikeId?: string;
  maps: EngineMap[];
  logs: SessionLog[];
  services: Service[];
  serviceLog: ServiceLog[];
  /** Senaste lokala ändring (ms) – används vid synk. */
  updatedAt: number;
  /** Id:n på borttagna poster så att de inte kommer tillbaka vid synk. */
  deleted: string[];
};

const KEY = 'mxex:v1';

// Flytt från den gamla adressen: data som bara fanns i den webbläsaren kommer med i adressen (#import=…).
// Läses direkt när appen startar, innan routern hinner skriva om adressen.
const IMPORT_HASH = typeof window !== 'undefined' && window.location?.hash.startsWith('#import=') ? window.location.hash.slice(8) : null;
if (IMPORT_HASH) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);

const initial: State = {
  rider: { name: '', weightKg: 80, skill: 'motionär', discipline: 'motocross' },
  settings: { unit: 'km' },
  bikes: [],
  maps: [],
  logs: [],
  services: [],
  serviceLog: [],
  updatedAt: 0,
  deleted: [],
};

const COLLECTIONS = ['bikes', 'maps', 'logs', 'services', 'serviceLog'] as const;

/** Id:n som fanns före men inte efter en ändring. */
function removedIds(before: State, after: State): string[] {
  const out: string[] = [];
  for (const c of COLLECTIONS) {
    const now = new Set((after[c] as { id: string }[]).map((x) => x.id));
    for (const x of before[c] as { id: string }[]) if (!now.has(x.id)) out.push(x.id);
  }
  return out;
}

/** Slår ihop två versioner: nyaste vinner per post, borttagna poster hålls borta. */
export function mergeStates(a: State, b: State): State {
  const [newer, older] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
  const deleted = Array.from(new Set([...(a.deleted ?? []), ...(b.deleted ?? [])])).slice(-2000);
  const gone = new Set(deleted);
  const out: State = { ...initial, ...older, ...newer, deleted, updatedAt: Math.max(a.updatedAt, b.updatedAt) };
  for (const c of COLLECTIONS) {
    const byId = new Map<string, { id: string }>();
    for (const x of (older[c] ?? []) as { id: string }[]) byId.set(x.id, x);
    for (const x of (newer[c] ?? []) as { id: string }[]) byId.set(x.id, x);
    (out as Record<string, unknown>)[c] = [...byId.values()].filter((x) => !gone.has(x.id));
  }
  return out;
}

type Ctx = {
  state: State;
  ready: boolean;
  /** Användarens ändringar – stämplas med tid för synk. */
  update: (fn: (s: State) => State) => void;
  /** Ersätter state utan att räknas som lokal ändring (används av synken). */
  replace: (s: State) => void;
};

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(initial);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        const norm = (saved: State): State => {
          // Nivån "van" heter numera "avancerad".
          if ((saved.rider?.skill as string) === 'van') saved.rider.skill = 'avancerad';
          return { ...initial, ...saved, settings: { ...initial.settings, ...saved.settings }, deleted: saved.deleted ?? [], updatedAt: saved.updatedAt ?? 0 };
        };
        let next = raw ? norm(JSON.parse(raw)) : null;
        if (IMPORT_HASH) {
          try {
            const moved = norm(JSON.parse(decodeURIComponent(IMPORT_HASH)));
            next = next ? mergeStates(next, moved) : moved;
          } catch {}
          // Routern kan ha lagt tillbaka adressen – ta bort den långa #import igen.
          const clean = () => { if (window.location.hash.startsWith('#import=')) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search); };
          clean();
          setTimeout(clean, 1500);
        }
        if (next) setState(next);
      })
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (loaded.current) AsyncStorage.setItem(KEY, JSON.stringify(state));
  }, [state]);

  const value = useMemo<Ctx>(
    () => ({
      state,
      ready,
      update: (fn) =>
        setState((s) => {
          const next = fn(s);
          if (next === s) return s;
          const gone = removedIds(s, next);
          return { ...next, updatedAt: Date.now(), deleted: gone.length ? [...s.deleted, ...gone] : next.deleted };
        }),
      replace: (s) => setState(s),
    }),
    [state, ready],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('useStore utanför StoreProvider');
  return c;
}

export function useActiveBike(): Bike | undefined {
  const { state } = useStore();
  return state.bikes.find((b) => b.id === state.activeBikeId) ?? state.bikes[0];
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** Serviceposter från tillverkarens schema för en cykel. */
export function servicesFor(bike: Pick<Bike, 'id' | 'modelId' | 'year' | 'hours' | 'km'>, skill?: string): Service[] {
  const m = findModel(bike.modelId);
  if (!m) return [];
  return serviceTemplate(m, bike.year, isHobby(skill)).items.filter((it) => !(it.once && bike.hours >= (it.intervalH ?? 0))).map((it) => ({
    id: uid(),
    bikeId: bike.id,
    key: it.key,
    name: it.name,
    what: it.what,
    intervalH: it.intervalH,
    months: it.months,
    once: it.once,
    src: it.src,
    // Vanlig service antas nyss gjord. Större service vet vi inte – då frågar appen när intervallet passerats.
    lastH: isFrequent(it) ? bike.hours : 0,
    lastKm: bike.km,
    lastDate: Date.now(),
  }));
}

export const SVC_VERSION = 2;

/**
 * Uppgraderar en befintlig cykels schema: lägger till kamkedja och, för motionärer,
 * längre motorintervall – men bara där användaren inte själv ändrat intervallet.
 * Returnerar null om inget behöver ändras.
 */
export function upgradeServices(s: State, bike: Bike): State | null {
  if ((bike.svc ?? 1) >= SVC_VERSION) return null;
  const m = findModel(bike.modelId);
  const mark = { ...s, bikes: s.bikes.map((b) => (b.id === bike.id ? { ...b, svc: SVC_VERSION } : b)) };
  if (!m) return mark;
  const base = serviceTemplate(m, bike.year).items;
  const now = serviceTemplate(m, bike.year, isHobby(s.rider.skill)).items;
  const mine = s.services.filter((x) => x.bikeId === bike.id);
  let services = s.services.map((x) => {
    if (x.bikeId !== bike.id || !x.key || (x.src !== 'tillverkare' && x.src !== 'praxis')) return x;
    const was = base.find((i) => i.key === x.key), want = now.find((i) => i.key === x.key);
    if (!was || !want || x.intervalH !== was.intervalH || want.intervalH === was.intervalH) return x;
    return { ...x, intervalH: want.intervalH, what: want.what, src: want.src };
  });
  const cam = now.find((i) => i.key === 'camchain');
  const piston = mine.find((x) => x.key === 'piston');
  if (cam && piston && !mine.some((x) => x.key === 'camchain')) {
    services = [...services, { id: uid(), bikeId: bike.id, key: cam.key, name: cam.name, what: cam.what, intervalH: piston.intervalH === base.find((i) => i.key === 'piston')?.intervalH ? cam.intervalH : piston.intervalH, src: cam.src, lastH: piston.lastH, lastKm: piston.lastKm, lastDate: piston.lastDate }];
  }
  return { ...mark, services };
}

export type Due = { left?: number; kmLeft?: number; daysLeft?: number; level: 'over' | 'soon' | 'ok' | 'done' };

/** Hur nära en servicepost är (timmar, km och/eller månader – det som kommer först). */
export function dueOf(x: Service, hours: number, now = Date.now(), km?: number): Due {
  if (x.once && x.done) return { level: 'done' };
  const left = x.intervalH != null ? (x.once ? x.intervalH - hours : x.intervalH - (hours - x.lastH)) : undefined;
  const kmLeft = x.intervalKm != null && km != null ? x.intervalKm - (km - (x.lastKm ?? 0)) : undefined;
  const daysLeft = x.months != null ? Math.round(((x.lastDate ?? now) + x.months * 30.44 * 864e5 - now) / 864e5) : undefined;
  const over = (left != null && left <= 0) || (kmLeft != null && kmLeft <= 0) || (daysLeft != null && daysLeft <= 0);
  const soon =
    (left != null && x.intervalH != null && left <= Math.max(1, x.intervalH * 0.2)) ||
    (kmLeft != null && x.intervalKm != null && kmLeft <= x.intervalKm * 0.15) ||
    (daysLeft != null && daysLeft <= 30);
  return { left, kmLeft, daysLeft, level: over ? 'over' : soon ? 'soon' : 'ok' };
}

/** Servicestatus för en hel cykel. */
export function bikeDue(state: State, bike: Bike) {
  const levels = state.services.filter((x) => x.bikeId === bike.id).map((x) => dueOf(x, bike.hours, Date.now(), bike.km).level);
  return { over: levels.filter((l) => l === 'over').length, soon: levels.filter((l) => l === 'soon').length };
}

/** Dagar sedan timmarna/km senast uppdaterades. */
export const daysSinceUpdate = (b: Bike) => (b.hoursAt ? Math.floor((Date.now() - b.hoursAt) / 864e5) : undefined);

export const KM_PER_MI = 1.609344;
/** Avstånd i användarens enhet. */
export const dist = (km: number, unit: 'km' | 'mi') => Math.round(unit === 'mi' ? km / KM_PER_MI : km);
export const toKm = (v: number, unit: 'km' | 'mi') => (unit === 'mi' ? v * KM_PER_MI : v);

/** Tomt utgångsläge (t.ex. efter utloggning). */
export const emptyState: State = initial;
