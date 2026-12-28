import { router } from 'expo-router';
import { Image, Pressable, View } from 'react-native';
import { FORKS, findModel } from '../../data/bikes';
import { Btn, C, Card, Chips, Field, Fold, Row, Screen, T, num, str } from '../../components/ui';
import { DISCIPLINES, SKILLS } from '../../logic/suspension';
import { bikeDue, daysSinceUpdate, dist, dueOf, useActiveBike, useStore, type Bike } from '../../store';
import { useSync } from '../../sync';

export default function Garage() {
  const { state, update } = useStore();
  const active = useActiveBike();
  const r = state.rider;
  const setRider = (p: Partial<typeof r>) => update((s) => ({ ...s, rider: { ...s.rider, ...p } }));

  const unit = state.settings.unit;
  const others = state.bikes.filter((b) => b.id !== active?.id);
  const name = (b: Bike) => { const m = findModel(b.modelId); return `${b.nickname || `${m?.brand ?? ''} ${m?.name ?? ''}`} ${b.year}`; };

  return (
    <Screen>
      {active ? <BikeHero bike={active} /> : (
        <Card>
          <View style={{ alignItems: 'center', gap: 8, paddingVertical: 16 }}>
            <T size={40}>🏍️</T>
            <T bold size={18}>Lägg till din hoj</T>
            <T dim size={14} style={{ textAlign: 'center' }}>Välj märke, modell och årsmodell, så får du service, fjädring och mappning för just den.</T>
          </View>
          <Btn title="+ Lägg till hoj" onPress={() => router.push('/bike/new')} />
        </Card>
      )}

      {active && others.length ? (
        <Card title="Andra hojar">
          {others.map((b) => (
            <Pressable key={b.id} onPress={() => update((s) => ({ ...s, activeBikeId: b.id }))} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, opacity: pressed ? 0.7 : 1 })}>
              {b.photo ? <Image source={{ uri: b.photo }} style={{ width: 40, height: 40, borderRadius: 8 }} /> : null}
              <View style={{ flex: 1 }}>
                <T bold>{name(b)}</T>
                <T dim size={13}>{b.hours} h{b.km != null ? ` · ${dist(b.km, unit)} ${unit}` : ''} · tryck för att välja</T>
              </View>
              <DueBadge bike={b} />
            </Pressable>
          ))}
        </Card>
      ) : null}
      {active ? <Btn kind="ghost" title="+ Lägg till hoj" onPress={() => router.push('/bike/new')} /> : null}

      <Fold id="rider" title="Förare" summary={`${r.weightKg} kg · ${cap(r.skill)} · ${cap(r.discipline)} · ${unit === 'mi' ? 'miles' : 'km'}`}>
        <View style={{ width: 200 }}>
          <Field label="Vikt utan utrustning (kg)" numeric value={str(r.weightKg)} onChange={(v) => setRider({ weightKg: num(v) ?? 0 })} />
        </View>
        <T dim size={13}>Nivå – styr fjädring och hur långa motorintervallen blir</T>
        <Chips options={SKILLS} value={r.skill} onChange={(v) => setRider({ skill: v })} />
        <T dim size={13}>Gren</T>
        <Chips options={DISCIPLINES} value={r.discipline} onChange={(v) => setRider({ discipline: v })} />
        <T dim size={13}>Avstånd i</T>
        <Chips options={['km', 'miles'] as const} value={unit === 'mi' ? 'miles' : 'km'} onChange={(v) => update((s) => ({ ...s, settings: { ...s.settings, unit: v === 'miles' ? 'mi' : 'km' } }))} />
      </Fold>

      <AccountBar />
    </Screen>
  );
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** Den aktiva hojen: timmar, det som behöver göras och vägen till service. */
function BikeHero({ bike }: { bike: Bike }) {
  const { state } = useStore();
  const m = findModel(bike.modelId);
  const unit = state.settings.unit;
  const due = state.services
    .filter((x) => x.bikeId === bike.id)
    .map((x) => ({ x, d: dueOf(x, bike.hours, Date.now(), bike.km) }))
    .filter((e) => e.d.level === 'over' || e.d.level === 'soon')
    .sort((a, b) => (a.d.left ?? 1e9) - (b.d.left ?? 1e9));
  return (
    <Card>
      <Row>
        {bike.photo ? <Image source={{ uri: bike.photo }} style={{ width: 64, height: 64, borderRadius: 12 }} /> : null}
        <View style={{ flex: 1 }}>
          <T bold size={20}>{bike.nickname || `${m?.brand ?? ''} ${m?.name ?? ''}`} {bike.year}</T>
          <T dim size={14}>{bike.hours} h{bike.km != null ? ` · ${dist(bike.km, unit)} ${unit}` : ''} · {FORKS[bike.fork].name}</T>
        </View>
        <Btn small kind="ghost" title="Ändra" onPress={() => router.push(`/bike/${bike.id}`)} />
      </Row>
      <StaleHint bike={bike} />
      {due.length ? (
        <View style={{ gap: 6 }}>
          {due.slice(0, 3).map(({ x, d }) => (
            <Row key={x.id}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: d.level === 'over' ? C.bad : C.warn }} />
              <T style={{ flex: 1 }}>{x.name}</T>
              <T dim size={14}>{d.left != null ? (d.left <= 0 ? `${Math.round(-d.left * 10) / 10} h över` : `${Math.round(d.left * 10) / 10} h kvar`) : d.daysLeft != null && d.daysLeft <= 0 ? 'dags nu' : 'snart'}</T>
            </Row>
          ))}
          {due.length > 3 ? <T dim size={13}>+ {due.length - 3} till</T> : null}
        </View>
      ) : <T color={C.good}>✓ Ingen service behövs just nu</T>}
      <Btn title={bike.rideStart ? '■ Körning pågår – öppna service' : '🔧 Service & motortimmar'} onPress={() => router.push(`/service/${bike.id}`)} />
    </Card>
  );
}

function DueBadge({ bike }: { bike: Bike }) {
  const { state } = useStore();
  const { over, soon } = bikeDue(state, bike);
  if (!over && !soon) return null;
  return <View style={{ backgroundColor: over ? C.bad : C.warn, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}><T bold size={12} color="#000">{over ? `${over} att göra` : `${soon} snart`}</T></View>;
}

/** Påminnelse om att uppdatera timmar/km när det var länge sedan. */
function StaleHint({ bike }: { bike: Bike }) {
  const d = daysSinceUpdate(bike);
  if (d == null || d < 14 || bike.rideStart) return null;
  return <T size={13} color={C.warn}>⏱ Timmarna uppdaterades för {d} dagar sedan – stämmer de? </T>;
}

function AccountBar() {
  const { session, status } = useSync();
  return (
    <Pressable onPress={() => router.push('/account')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: session ? C.line : C.accent, borderRadius: 12, padding: 12 }}>
      <T size={20}>{session ? '☁️' : '👤'}</T>
      <View style={{ flex: 1 }}>
        {session ? (
          <>
            <T bold size={14}>{session.user.email}</T>
            <T dim size={12}>{status === 'synkad' ? 'Sparat i molnet' : status === 'synkar' ? 'Synkar…' : status === 'fel' ? 'Ej synkat just nu' : ''}</T>
          </>
        ) : (
          <>
            <T bold size={14}>Logga in / skapa konto</T>
            <T dim size={12}>Spara allt i molnet och använd flera enheter</T>
          </>
        )}
      </View>
      <T color={C.accent}>›</T>
    </Pressable>
  );
}
