import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Alert, Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Btn, C, Card, Field, Fold, Row, Screen, T, num, str, s as ui } from '../../components/ui';
import { findModel } from '../../data/bikes';
import { DONE_WITH, HOWTO, isFrequent, isHobby, oilFor, partsLinks, serviceTemplate, videoLink } from '../../data/service';
import { dist, dueOf, servicesFor, toKm, uid, upgradeServices, useStore, type Bike, type Service } from '../../store';
import { askNotify, canNotify, downloadText, notifyAllowed, toCsv } from '../../logic/web';

const OIL_KEYS = ['oil', 'oilfilter', 'gearoil'];
const h1 = (n: number) => str(Math.round(n * 10) / 10);

export default function ServiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, update } = useStore();
  const bike = state.bikes.find((b) => b.id === id);
  const [open, setOpen] = useState<string | null>(null);
  const [showBig, setShowBig] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [edit, setEdit] = useState(false);
  const [now, setNow] = useState(0);
  /** Valda poster när man bockar av flera samtidigt (null = vanligt läge). */
  const [sel, setSel] = useState<string[] | null>(null);
  const [note, setNote] = useState('');
  const [kmDraft, setKmDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<{ name: string; h?: number; km?: number; months?: number }>({ name: '' });
  const [howOpen, setHowOpen] = useState(false);
  /** Följejobb som INTE ska markeras tillsammans med huvudjobbet. */
  const [skipWith, setSkipWith] = useState<string[]>([]);

  // Befintliga cyklar får kamkedja och motionärsintervall utan att användaren behöver göra något.
  useEffect(() => {
    if (bike && (bike.svc ?? 1) < 2) update((s) => upgradeServices(s, bike) ?? s);
  }, [bike?.id, bike?.svc]);

  useEffect(() => {
    if (!bike?.rideStart) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [bike?.rideStart]);

  const model = bike ? findModel(bike.modelId) : undefined;
  if (!bike || !model) return <Screen><T dim>Cykeln finns inte.</T></Screen>;

  const hobby = isHobby(state.rider.skill);
  const tmpl = serviceTemplate(model, bike.year, hobby);
  const oil = oilFor(model);
  const items = state.services.filter((x) => x.bikeId === bike.id);
  const legacy = items.length > 0 && items.every((x) => !x.key);
  const log = state.serviceLog.filter((x) => x.bikeId === bike.id);

  const setBike = (p: Partial<Bike>) => update((s) => ({ ...s, bikes: s.bikes.map((b) => (b.id === bike.id ? { ...b, ...p } : b)) }));
  const setHours = (h: number) => setBike({ hours: Math.max(0, Math.round(h * 10) / 10), hoursAt: Date.now() });
  const unit = state.settings.unit;
  const km = bike.km;
  const setItem = (sid: string, p: Partial<Service>) => update((s) => ({ ...s, services: s.services.map((x) => (x.id === sid ? { ...x, ...p } : x)) }));
  const resetSchedule = () => update((s) => ({ ...s, services: [...s.services.filter((x) => x.bikeId !== bike.id), ...servicesFor(bike, state.rider.skill)] }));

  const startRide = () => setBike({ rideStart: Date.now() });
  const stopRide = () => {
    if (!bike.rideStart) return;
    const h = (Date.now() - bike.rideStart) / 3.6e6;
    const add = () => setBike({ rideStart: undefined, hours: Math.round((bike.hours + h) * 10) / 10, hoursAt: Date.now() });
    if (h <= 4) return add();
    // Glömd timer? Fråga innan orimligt många timmar läggs till.
    const msg = `Körningen blev ${h1(h)} h. Lägga till alla?`;
    if (Platform.OS === 'web') { if (window.confirm(msg)) add(); else setBike({ rideStart: undefined }); }
    else Alert.alert('Lång körning', msg, [{ text: 'Nej', onPress: () => setBike({ rideStart: undefined }) }, { text: 'Ja', onPress: add }]);
  };

  /** Markerar en eller flera poster som gjorda nu, med en gemensam anteckning. */
  const markDone = (xs: Service[], text = '') => {
    const ids = new Set(xs.map((x) => x.id));
    const t = Date.now();
    const n = text.trim() || undefined;
    update((s) => ({
      ...s,
      services: s.services.map((y) => (ids.has(y.id) ? { ...y, lastH: bike.hours, lastKm: km, lastDate: t, done: y.once ? true : y.done } : y)),
      serviceLog: [...xs.map((x) => ({ id: uid(), bikeId: bike.id, name: x.name, date: t, hours: bike.hours, km, note: n })), ...s.serviceLog],
    }));
    setOpen(null);
    setNote('');
    setSel(null);
    setHowOpen(false);
    setSkipWith([]);
  };
  const toggleSel = (sid: string) => setSel((v) => (v ? (v.includes(sid) ? v.filter((i) => i !== sid) : [...v, sid]) : [sid]));

  const addOwn = () => {
    if (!draft.name.trim() || (!draft.h && !draft.km && !draft.months)) return;
    update((s) => ({
      ...s,
      services: [...s.services, { id: uid(), bikeId: bike.id, name: draft.name.trim(), intervalH: draft.h, intervalKm: draft.km != null ? Math.round(toKm(draft.km, unit)) : undefined, months: draft.months, src: 'egen', lastH: bike.hours, lastKm: km, lastDate: Date.now() }],
    }));
    setDraft({ name: '' });
    setAdding(false);
  };
  const removeItem = (sid: string) => update((s) => ({ ...s, services: s.services.filter((x) => x.id !== sid) }));

  const exportCsv = () => {
    const name = (bike.nickname || `${model.brand} ${model.name}`) + ` ${bike.year}`;
    const rows = [['Datum', 'Hoj', 'Service', 'Motortimmar', `Mätare (${unit})`, 'Anteckning'], ...log.map((l) => [new Date(l.date).toLocaleDateString('sv-SE'), name, l.name, str(l.hours), l.km != null ? dist(l.km, unit) : '', l.note])];
    downloadText(`servicehistorik-${name.replace(/[^a-zA-Z0-9åäöÅÄÖ]+/g, '-')}.csv`, toCsv(rows));
  };

  const setNotify = async (on: boolean) => {
    if (on && !(await askNotify())) {
      const msg = 'Telefonen tillåter inte påminnelser från MXEX. På iPhone: lägg först till MXEX på hemskärmen (Dela → Lägg till på hemskärmen) och öppna den därifrån. Annars: tillåt aviseringar för sidan i webbläsarens inställningar.';
      if (Platform.OS === 'web') window.alert(msg);
      return;
    }
    update((s) => ({ ...s, settings: { ...s.settings, notify: on, notifiedDay: undefined } }));
  };

  const withDue = items.map((x) => ({ x, d: dueOf(x, bike.hours, Date.now(), km) })).filter((e) => e.d.level !== 'done');
  const rank = (e: (typeof withDue)[number]) => Math.min(e.d.left ?? 1e9, e.d.kmLeft != null ? e.d.kmLeft / 100 : 1e9, e.d.daysLeft != null ? e.d.daysLeft / 7 : 1e9);
  withDue.sort((a, b) => rank(a) - rank(b));
  const frequent = withDue.filter((e) => isFrequent(e.x));
  const big = withDue.filter((e) => !isFrequent(e.x));
  // Större service som passerat sitt intervall utan att markeras → tips högst upp.
  const hints = big.filter((e) => e.d.level === 'over');

  const rideMin = bike.rideStart && now > bike.rideStart ? Math.floor((now - bike.rideStart) / 60000) : 0;

  const row = ({ x, d }: (typeof withDue)[number], quick = false) => {
    const parts = partsLinks(x.key, model, bike.year);
    const how = x.key ? HOWTO[x.key] : undefined;
    const video = videoLink(x.key, model, bike.year, x.name);
    const withItems = (DONE_WITH[x.key ?? ''] ?? []).map((k) => items.find((y) => y.key === k)).filter((y): y is Service => !!y);
    const together = [x, ...withItems.filter((y) => !skipWith.includes(y.id))];
    const isOpen = open === x.id;
    const color = d.level === 'over' ? C.bad : d.level === 'soon' ? C.warn : C.good;
    // Visa det mått som tar slut först.
    const hR = d.left != null ? d.left / (x.intervalH || 1) : 9, kR = d.kmLeft != null ? d.kmLeft / (x.intervalKm || 1) : 9;
    const status =
      d.kmLeft != null && kR < hR
        ? d.kmLeft <= 0 ? `${dist(-d.kmLeft, unit)} ${unit} över` : `${dist(d.kmLeft, unit)} ${unit} kvar`
        : d.left != null
        ? d.left <= 0 ? `${h1(-d.left)} h över` : `${h1(d.left)} h kvar`
        : d.daysLeft != null ? (d.daysLeft <= 0 ? 'Dags nu' : `om ${d.daysLeft} dagar`) : '';
    const picked = sel?.includes(x.id);
    const frac = x.intervalH && d.left != null ? Math.min(1, Math.max(0, 1 - d.left / x.intervalH)) : 0;
    return (
      <Pressable key={x.id} onPress={() => (sel ? toggleSel(x.id) : setOpen(isOpen ? null : x.id))} style={{ borderWidth: 1, borderColor: picked ? C.good : isOpen ? C.accent : C.line, borderRadius: 12, padding: 12, gap: 8 }}>
        <Row>
          <View style={{ flex: 1 }}>
            <T bold>{x.name}</T>
            <T dim size={12}>
              {[x.intervalH ? (x.once ? `vid ${h1(x.intervalH)} h` : `var ${h1(x.intervalH)}:e h`) : null, x.intervalKm ? `var ${dist(x.intervalKm, unit)}:e ${unit}` : null, x.months ? `var ${x.months}:e mån` : null].filter(Boolean).join(' eller ')}
              {x.src === 'praxis' ? ' · praxis' : x.src === 'tillverkare' ? ' · tillverkaren' : x.src === 'egen' ? ' · egen' : x.src === 'manual' ? ' · instruktionsboken' : x.src === 'delad' ? ' · delat schema' : ''}
            </T>
          </View>
          <T bold color={color}>{status}</T>
          {sel ? (
            <View style={{ width: 32, height: 32, borderRadius: 8, borderWidth: 2, borderColor: picked ? C.good : C.line, backgroundColor: picked ? C.good : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {picked ? <Text style={{ color: '#000', fontSize: 18, fontWeight: '900' }}>✓</Text> : null}
            </View>
          ) : quick ? (
            <Pressable onPress={() => markDone([x])} hitSlop={8} style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: C.good, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? C.good : 'transparent' })}>
              <Text style={{ color: C.good, fontSize: 20, fontWeight: '900' }}>✓</Text>
            </Pressable>
          ) : null}
        </Row>
        {x.intervalH && !x.once ? (
          <View style={{ height: 6, backgroundColor: '#11141a', borderRadius: 3 }}>
            <View style={{ width: `${frac * 100}%`, height: 6, backgroundColor: color, borderRadius: 3 }} />
          </View>
        ) : null}
        {isOpen && !sel ? (
          <View style={{ gap: 8 }}>
            {x.what ? <T size={14}>{x.what}</T> : null}
            {OIL_KEYS.includes(x.key ?? '') || x.key?.startsWith('ktm-') ? (
              <View style={{ backgroundColor: '#11141a', borderRadius: 10, padding: 10 }}>
                <T bold size={14}>{oil.what}: {oil.grade}</T>
                <T dim size={13}>T.ex. {oil.example}{oil.qty ? ` · ${oil.qty}` : ''}</T>
              </View>
            ) : null}
            {edit ? (
              <>
                <Row>
                  <Field label="Intervall (h)" numeric value={str(x.intervalH)} onChange={(v) => setItem(x.id, { intervalH: num(v) })} />
                  <Field label="Senast vid (h)" numeric value={str(x.lastH)} onChange={(v) => setItem(x.id, { lastH: num(v) ?? 0 })} />
                </Row>
                <Row>
                  <Field label={`Intervall (${unit})`} numeric value={x.intervalKm != null ? str(dist(x.intervalKm, unit)) : ''} onChange={(v) => { const n = num(v); setItem(x.id, { intervalKm: n == null ? undefined : Math.round(toKm(n, unit)), lastKm: x.lastKm ?? km }); }} />
                  <Field label="Intervall (mån)" numeric value={str(x.months)} onChange={(v) => setItem(x.id, { months: num(v) })} />
                </Row>
                <Btn small kind="danger" title="Ta bort punkten" onPress={() => removeItem(x.id)} />
              </>
            ) : null}
            <TextInput value={note} onChangeText={setNote} placeholder="Anteckning (valfritt), t.ex. Motul 10W-50, nytt filter" placeholderTextColor="#5c6370" style={ui.input} />
            {video && !how ? <Btn small kind="ghost" title="▶ Se hur man gör (video)" onPress={() => Linking.openURL(video)} /> : null}
            {how ? (
              <View style={{ gap: 8 }}>
                <Row wrap>
                  <Btn small kind="ghost" title={howOpen ? 'Dölj arbetsgången' : '🔧 Så gör du'} onPress={() => setHowOpen(!howOpen)} />
                  {video ? <Btn small kind="ghost" title="▶ Video" onPress={() => Linking.openURL(video)} /> : null}
                </Row>
                {howOpen ? (
                  <View style={{ gap: 6 }}>
                    {how.steps.map((t, i) => (
                      <View key={i} style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
                        <T bold size={14} color={C.accent} style={{ width: 22 }}>{i + 1}.</T>
                        <T size={14} style={{ flex: 1 }}>{t}</T>
                      </View>
                    ))}
                    <T dim size={12}>Momentvärden, spel och mått står i verkstadshandboken för din modell. Saknar du verktyg eller vana: låt en verkstad göra motorjobbet.</T>
                  </View>
                ) : null}
                <View style={{ backgroundColor: '#11141a', borderRadius: 10, padding: 10, gap: 4 }}>
                  <T bold size={14}>Att köpa</T>
                  {how.buy.map((b) => <T key={b} size={13}>• {b}</T>)}
                  <T dim size={12}>💰 {how.tip}</T>
                </View>
              </View>
            ) : null}
            {parts.length ? (
              <View style={{ gap: 4 }}>
                <T dim size={12}>🛒 Delar till {model.brand} {model.name.split(' / ')[0]} {bike.year}</T>
                <Row wrap>
                  {parts.map((p, i) => <Btn key={p.title} small kind={i === 0 ? undefined : 'ghost'} title={p.title} onPress={() => Linking.openURL(p.url)} />)}
                </Row>
              </View>
            ) : null}
            {withItems.length ? (
              <View style={{ gap: 6 }}>
                <T dim size={12}>Markeras samtidigt (toppen är ändå isär) – tryck för att ta bort:</T>
                <Row wrap>
                  {withItems.map((y) => {
                    const on = !skipWith.includes(y.id);
                    return (
                      <Pressable key={y.id} onPress={() => setSkipWith((v) => (on ? [...v, y.id] : v.filter((i) => i !== y.id)))} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderColor: on ? C.good : C.line, justifyContent: 'center', backgroundColor: on ? 'rgba(60,207,122,0.12)' : 'transparent' }}>
                        <T size={14} color={on ? C.good : C.dim}>{on ? '✓ ' : ''}{y.name}</T>
                      </Pressable>
                    );
                  })}
                </Row>
              </View>
            ) : null}
            <Pressable onPress={() => markDone(together, note)} style={({ pressed }) => ({ backgroundColor: C.good, borderRadius: 12, paddingVertical: 14, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}>
              <Text style={{ color: '#000', fontWeight: '800', fontSize: 17 }}>✓ Klart nu{together.length > 1 ? ` (${together.length} jobb)` : ''}</Text>
            </Pressable>
            {x.intervalH && !x.once ? <T dim size={12} style={{ textAlign: 'center' }}>Nästa gång vid {h1(bike.hours + x.intervalH)} h</T> : null}
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <Screen>
      <Card>
        <T dim size={13}>{bike.nickname || `${model.brand} ${model.name}`} {bike.year}</T>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontSize: 44, fontWeight: '800' }}>{h1(bike.hours)} h</Text>
            <T dim size={12}>motortimmar</T>
          </View>
          <View style={{ gap: 6 }}>
            <Btn small kind="ghost" title="+0,5 h" onPress={() => setHours(bike.hours + 0.5)} />
            <Btn small kind="ghost" title="+1 h" onPress={() => setHours(bike.hours + 1)} />
          </View>
        </Row>
        {bike.rideStart ? (
          <Pressable onPress={stopRide} style={{ backgroundColor: C.bad, borderRadius: 12, paddingVertical: 14, alignItems: 'center' }}>
            <Text style={{ color: '#000', fontWeight: '800', fontSize: 17 }}>■ Stoppa körning ({Math.floor(rideMin / 60)}:{String(rideMin % 60).padStart(2, '0')})</Text>
          </Pressable>
        ) : (
          <Pressable onPress={startRide} style={{ backgroundColor: C.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center' }}>
            <Text style={{ color: '#000', fontWeight: '800', fontSize: 17 }}>▶ Starta körning</Text>
          </Pressable>
        )}
        <T dim size={12}>Tiden räknas även om du stänger appen.</T>
        {km != null ? (
          <Row>
            <View style={{ flex: 1 }}>
              <T bold size={20}>{dist(km, unit)} {unit}</T>
              <T dim size={12}>mätarställning</T>
            </View>
            <View style={{ width: 120 }}>
              <Field label={`Ny ställning (${unit})`} numeric value={kmDraft} onChange={setKmDraft} />
            </View>
            <Btn small title="Spara" onPress={() => { const n = num(kmDraft); if (n != null) { setBike({ km: Math.round(toKm(n, unit)), hoursAt: Date.now() }); setKmDraft(''); } }} />
          </Row>
        ) : null}
      </Card>

      {legacy ? (
        <Card title="Nytt serviceschema finns">
          <T dim size={14}>Byt till schemat för {model.brand} {model.name} {bike.year}.</T>
          <Btn title="Hämta tillverkarens schema" onPress={resetSchedule} />
        </Card>
      ) : null}

      {hints.length ? (
        <Card style={{ borderColor: C.warn }}>
          <T bold>💡 {hints.length === 1 ? 'Har du gjort det här?' : `Har du gjort de här ${hints.length}?`}</T>
          <T dim size={13}>Intervallet har passerats men inget är markerat. Tryck Gjort om det redan är fixat.</T>
          {hints.map(({ x }) => (
            <Row key={x.id}>
              <Pressable style={{ flex: 1 }} onPress={() => { setShowBig(true); setOpen(x.id); }}>
                <T size={15}>{x.name}</T>
                <T dim size={12}>{x.intervalH ? `var ${h1(x.intervalH)}:e h` : `var ${x.months}:e mån`} · {x.lastH > 0 ? `senast vid ${h1(x.lastH)} h` : 'inte markerad'}</T>
              </Pressable>
              <Btn small title="Gjort" onPress={() => markDone([x])} />
            </Row>
          ))}
        </Card>
      ) : null}

      {sel ? (
        <Card style={{ borderColor: C.good }}>
          <T bold>Bocka av flera: tryck på allt du har gjort ({sel.length} valda)</T>
          <TextInput value={note} onChangeText={setNote} placeholder="Gemensam anteckning (valfritt)" placeholderTextColor="#5c6370" style={ui.input} />
          <Row>
            <View style={{ flex: 1 }}><Btn title={`✓ Markera ${sel.length} som klara`} onPress={() => sel.length && markDone(items.filter((x) => sel.includes(x.id)), note)} /></View>
            <Btn kind="ghost" title="Avbryt" onPress={() => { setSel(null); setNote(''); }} />
          </Row>
        </Card>
      ) : null}

      <Card title="Service" right={sel ? undefined : <Btn small kind="ghost" title="Bocka av flera" onPress={() => { setSel([]); setShowBig(true); setOpen(null); }} />}>
        {frequent.map((e) => row(e, true))}
        {frequent.length === 0 ? <T dim size={14}>Inga återkommande servicepunkter.</T> : null}
      </Card>

      <Card title={`Större service (${big.length})`} right={<Btn small kind="ghost" title={showBig ? 'Dölj' : 'Visa'} onPress={() => setShowBig(!showBig)} />}>
        {showBig ? big.map((e) => row(e)) : (
          <T dim size={14}>{big[0] ? `Närmast: ${big[0].x.name}` : 'Inget planerat.'}</T>
        )}
      </Card>

      <Card title="Servicelogg" right={<Row>{log.length && Platform.OS === 'web' ? <Btn small kind="ghost" title="⬇ CSV" onPress={exportCsv} /> : null}{log.length > 3 ? <Btn small kind="ghost" title={showLog ? 'Färre' : 'Alla'} onPress={() => setShowLog(!showLog)} /> : null}</Row>}>
        {log.length === 0 ? <T dim size={14}>Det du markerar som klart hamnar här.</T> : null}
        {(showLog ? log : log.slice(0, 3)).map((l) => (
          <Row key={l.id}>
            <T dim size={13} style={{ width: 82 }}>{new Date(l.date).toLocaleDateString('sv-SE')}</T>
            <View style={{ flex: 1 }}>
              <T size={14}>{l.name}</T>
              {l.note ? <T dim size={12}>{l.note}</T> : null}
            </View>
            <T dim size={13}>{h1(l.hours)} h{l.km != null ? `\n${dist(l.km, unit)} ${unit}` : ''}</T>
          </Row>
        ))}
      </Card>

      <Fold id="svc-more" title="Schema & påminnelser" summary={`Anpassa intervall, egna punkter${canNotify() ? ', påminnelser' : ''}`}>
        <T dim size={12}>{tmpl.title}. Källa: {tmpl.source}</T>
        <T dim size={12}>{hobby
          ? `Du kör som ${state.rider.skill} (ändras på startsidan), så kolv, kamkedja och ventilspel har längre intervall än tillverkarens tävlingstider. Övriga intervall gäller som de är.`
          : 'Tillverkarnas intervall gäller tävlingskörning med motorn på max.'} Kör du mycket i sand, lera eller damm: luftfilter efter varje körning och olja oftare.</T>
        <Row wrap>
          <Btn small kind="ghost" title={edit ? 'Klar med ändringar' : 'Anpassa intervall'} onPress={() => setEdit(!edit)} />
          <Btn small kind="ghost" title="+ Egen punkt" onPress={() => setAdding(!adding)} />
          {edit ? <Btn small kind="danger" title="Återställ schema" onPress={resetSchedule} /> : null}
        </Row>
        {edit ? <T dim size={12}>Öppna en punkt för att ändra intervall i timmar, {unit} eller månader, eller ta bort den.</T> : null}
        {adding ? (
          <View style={{ gap: 8 }}>
            <Field label="Vad ska göras?" value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} placeholder="t.ex. Byt däck" />
            <Row>
              <Field label="Var … h" numeric value={str(draft.h)} onChange={(v) => setDraft({ ...draft, h: num(v) })} />
              <Field label={`Var … ${unit}`} numeric value={str(draft.km)} onChange={(v) => setDraft({ ...draft, km: num(v) })} />
              <Field label="Var … mån" numeric value={str(draft.months)} onChange={(v) => setDraft({ ...draft, months: num(v) })} />
            </Row>
            <Btn title="Lägg till" onPress={addOwn} />
          </View>
        ) : null}

        <T bold size={15}>Hämta intervall</T>
        <Btn kind="ghost" title="📄 Läs in från instruktionsboken (PDF)" onPress={() => router.push(`/service/pdf?id=${bike.id}`)} />
        <Btn kind="ghost" title="👥 Scheman från andra med samma hoj" onPress={() => router.push(`/service/shared?id=${bike.id}`)} />

      {canNotify() ? (
        <>
          <T bold size={15}>Påminnelser</T>
          <T dim size={13}>MXEX visar en avisering (högst en per dag) när något behöver service eller när timmarna inte uppdaterats på två veckor. Den kommer när appen öppnas eller ligger i bakgrunden – en webbapp kan inte väcka telefonen helt på egen hand.</T>
          {state.settings.notify && notifyAllowed() ? (
            <Btn kind="ghost" title="🔔 På – stäng av" onPress={() => setNotify(false)} />
          ) : (
            <Btn title="🔔 Slå på påminnelser" onPress={() => setNotify(true)} />
          )}
        </>
      ) : null}
      </Fold>
    </Screen>
  );
}
