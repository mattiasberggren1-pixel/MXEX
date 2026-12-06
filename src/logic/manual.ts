// Läser serviceintervall ur en instruktionsbok (PDF) – helt i telefonen, inget laddas upp.
// Tolkningen är en grov sökning efter kända servicepunkter + tal med enhet (h, km, mån),
// så användaren får alltid granska förslagen innan de sparas.

export type Found = {
  key: string;
  name: string;
  h?: number;
  km?: number;
  miles?: boolean;
  months?: number;
  /** Raden i boken som förslaget kommer från. */
  line: string;
  page: number;
};

const ITEMS: { key: string; name: string; re: RegExp }[] = [
  { key: 'oilfilter', name: 'Oljefilter', re: /oil\s*filter|oljefilter|ölfilter|filtre\s+à\s+huile/i },
  { key: 'gearoil', name: 'Växellådsolja', re: /transmission\s*oil|gear\s*oil|växellådsolja|getriebeöl|huile\s+de\s+boîte/i },
  { key: 'oil', name: 'Motorolja', re: /engine\s*oil|motor\s*oil|motorolja|motoröl|huile\s+moteur/i },
  { key: 'air', name: 'Luftfilter', re: /air\s*filter|luftfilter|filtre\s+à\s+air/i },
  { key: 'spark', name: 'Tändstift', re: /spark\s*plug|tändstift|zündkerze|bougie/i },
  { key: 'valves', name: 'Ventilspel', re: /valve\s*clearance|ventilspel|ventilspiel|jeu\s+aux\s+soupapes/i },
  { key: 'piston', name: 'Kolv & ringar', re: /piston|kolv(?!stång)|kolben/i },
  { key: 'crank', name: 'Vevaxel / vevlager', re: /crankshaft|connecting\s*rod|vevaxel|vevstake|kurbelwelle|pleuel/i },
  { key: 'camchain', name: 'Kamkedja', re: /cam\s*chain|timing\s*chain|kamkedja|steuerkette/i },
  { key: 'clutch', name: 'Koppling', re: /clutch\s*(plate|disc|spring)s?|kopplingslamell|kupplungsscheibe/i },
  { key: 'chain', name: 'Kedja & drev', re: /drive\s*chain|sprocket|kedja|drev|antriebskette|kettenrad/i },
  { key: 'coolant', name: 'Kylarvätska', re: /coolant|kylarvätska|kühlflüssigkeit|liquide\s+de\s+refroidissement/i },
  { key: 'fluids', name: 'Bromsvätska', re: /brake\s*fluid|bromsvätska|bremsflüssigkeit/i },
  { key: 'fork', name: 'Gaffelservice', re: /fork\s*oil|front\s*fork|gaffel|gabelöl|gabel/i },
  { key: 'shock', name: 'Stötdämparservice', re: /shock\s*absorber|rear\s*shock|stötdämpare|federbein|stoßdämpfer/i },
  { key: 'linkage', name: 'Länkage & svingarm', re: /linkage|swing\s*arm|swingarm|länkage|svingarm|umlenkhebel|schwinge/i },
  { key: 'steering', name: 'Styrlager', re: /steering\s*(head|stem)\s*bearing|styrlager|lenkkopflager/i },
  { key: 'tyres', name: 'Däck', re: /\btires?\b|\btyres?\b|däck|reifen/i },
  { key: 'brakes', name: 'Bromsbelägg', re: /brake\s*pads?|bromsbelägg|bremsbeläge/i },
  { key: 'fuel', name: 'Bränslefilter', re: /fuel\s*filter|bränslefilter|kraftstofffilter/i },
];

const NUM = '(\\d{1,3}(?:[ .,]\\d{3})*|\\d+(?:[.,]\\d+)?)';
const H = new RegExp(NUM + '\\s*(?:h|hrs?|hours?|timmar|tim|std\\.?|stunden|heures)\\b', 'i');
const KM = new RegExp(NUM + '\\s*(km|mi|miles)\\b', 'i');
const MON = new RegExp(NUM + '\\s*(?:months?|månader|mån|monate|mois)\\b', 'i');
const YEAR = /(?:every|varje|alle|jedes|chaque|var)\s+(?:(\d+)\s*)?(?::e\s+)?(years?|år|jahre?|ans?)\b/i;

const toNum = (s: string, isDistance: boolean) => {
  // "1,000" / "1 000" / "1.000" är tusental för avstånd; "2,5" är decimal för timmar.
  if (isDistance && /^\d{1,3}([ .,]\d{3})+$/.test(s)) return Number(s.replace(/[ .,]/g, ''));
  return Number(s.replace(',', '.').replace(/\s/g, ''));
};

/** Hittar servicepunkter med intervall i en text (en rad per element). */
export function findIntervals(lines: { text: string; page: number }[]): Found[] {
  const out: Found[] = [];
  for (let i = 0; i < lines.length; i++) {
    const { text, page } = lines[i];
    const item = ITEMS.find((it) => it.re.test(text));
    if (!item) continue;
    // Intervallet står ibland på nästa rad i tabeller – men bara om raden själv saknar siffror och nästa rad inte är en egen punkt.
    const has = (t: string) => H.test(t) || KM.test(t) || MON.test(t) || YEAR.test(t);
    const next = lines[i + 1];
    const ctx = has(text) || !next || next.page !== page || ITEMS.some((it) => it.re.test(next.text)) ? text : text + ' ' + next.text;
    const h = ctx.match(H);
    const km = ctx.match(KM);
    const mon = ctx.match(MON);
    const yr = ctx.match(YEAR);
    if (!h && !km && !mon && !yr) continue;
    const f: Found = { key: item.key, name: item.name, line: text.trim().slice(0, 160), page };
    if (h) { const v = toNum(h[1], false); if (v > 0 && v <= 500) f.h = v; }
    if (km) { const v = toNum(km[1], true); if (v >= 100 && v <= 200000) { f.km = v; f.miles = /^mi/i.test(km[2]); } }
    if (mon) { const v = toNum(mon[1], false); if (v > 0 && v <= 120) f.months = v; }
    else if (yr) f.months = 12 * (Number(yr[1]) || 1);
    if (f.h == null && f.km == null && f.months == null) continue;
    out.push(f);
  }
  // En per servicepunkt: första träffen, kompletterad med uppgifter från senare träffar.
  const best = new Map<string, Found>();
  for (const f of out) {
    const b = best.get(f.key);
    if (!b) { best.set(f.key, { ...f }); continue; }
    if (b.h == null && f.h != null) b.h = f.h;
    if (b.km == null && f.km != null) { b.km = f.km; b.miles = f.miles; }
    if (b.months == null && f.months != null) b.months = f.months;
  }
  return [...best.values()];
}

/** Plockar ut texten ur en PDF, rad för rad. */
export async function readPdf(file: File, onProgress?: (p: number) => void): Promise<{ text: string; page: number }[]> {
  const base = window.location.pathname.startsWith('/MXEX') ? '/MXEX/' : '/';
  // Laddas först när funktionen används (pdf.js är stort).
  const load = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
  const pdfjs = await load(base + 'pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdfjs/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const lines: { text: string; page: number }[] = [];
  const max = Math.min(doc.numPages, 400);
  for (let p = 1; p <= max; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // Gruppera textbitar på samma höjd till rader.
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5] / 3);
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y)!.push({ x: it.transform[4], s: it.str });
    }
    [...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([, parts]) => {
      lines.push({ text: parts.sort((a, b) => a.x - b.x).map((x) => x.s).join(' ').replace(/\s+/g, ' '), page: p });
    });
    onProgress?.(p / max);
  }
  return lines;
}
