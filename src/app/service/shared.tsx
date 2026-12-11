import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { Btn, C, Card, Row, Screen, T, s as ui } from '../../components/ui';
import { findModel } from '../../data/bikes';
import { dist, uid, useStore, type Service } from '../../store';
import { addDoc, collection, deleteDoc, doc, getDocs, increment, limit, query, updateDoc, where } from 'firebase/firestore/lite';
import { db, useSync } from '../../sync';

type Item = Pick<Service, 'key' | 'name' | 'what' | 'intervalH' | 'intervalKm' | 'months' | 'once'>;
type Profile = { id: string; model_id: string; year: number; title: string; items: Item[]; author_id: string; uses: number; created_at: number };

/** Firestore tar inte emot fält som är undefined. */
const clean = (it: Item) => Object.fromEntries(Object.entries(it).filter(([, v]) => v !== undefined)) as Item;

export default function SharedProfiles() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, update } = useStore();
  const { session } = useSync();
  const bike = state.bikes.find((b) => b.id === id);
  const model = bike ? findModel(bike.modelId) : undefined;
  const unit = state.settings.unit;
  const [list, setList] = useState<Profile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!bike) return;
    setError(null);
    let data: Profile[];
    if (!db) return setError('Delade scheman är inte igång just nu.');
    try {
      const snap = await getDocs(query(collection(db, 'service_profiles'), where('model_id', '==', bike.modelId), limit(100)));
      data = snap.docs.map((d) => ({ ...(d.data() as Omit<Profile, 'id'>), id: d.id }));
    } catch {
      return setError('Ingen kontakt med servern – försök igen senare.');
    }
    // Närmast årsmodell först, sedan mest använda.
    setList(data.sort((a, b) => Math.abs(a.year - bike.year) - Math.abs(b.year - bike.year) || b.uses - a.uses));
  }, [bike?.modelId, bike?.year]);

  useEffect(() => { load(); }, [load]);

  if (!bike || !model) return <Screen><T dim>Cykeln finns inte.</T></Screen>;
  const mine = state.services.filter((x) => x.bikeId === bike.id && !x.done);

  const use = (p: Profile) => {
    const go = () => {
      update((s) => ({
        ...s,
        services: [
          ...s.services.filter((x) => x.bikeId !== bike.id),
          ...p.items.map((it) => {
            // Behåll när punkten senast gjordes om den fanns i det gamla schemat.
            const old = s.services.find((x) => x.bikeId === bike.id && ((it.key && x.key === it.key) || x.name === it.name));
            return { ...it, id: uid(), bikeId: bike.id, src: 'delad' as const, lastH: old?.lastH ?? bike.hours, lastKm: old?.lastKm ?? bike.km, lastDate: old?.lastDate ?? Date.now() };
          }),
        ],
      }));
      if (session) updateDoc(doc(db, 'service_profiles', p.id), { uses: increment(1) }).catch(() => {});
      router.back();
    };
    const q = `Byt ditt serviceschema mot "${p.title}"? Det du redan markerat som gjort behålls för punkter med samma namn.`;
    if (Platform.OS === 'web') { if (window.confirm(q)) go(); } else go();
  };

  const share = async () => {
    setMsg(null);
    if (!title.trim()) return setMsg('Ge schemat ett namn, t.ex. "Hårdkörning, olja var 5:e h".');
    if (!session) return;
    if (busy) return;
    const items: Item[] = mine.map(({ key, name, what, intervalH, intervalKm, months, once }) => clean({ key, name, what, intervalH, intervalKm, months, once }));
    setBusy(true);
    try {
      await addDoc(collection(db, 'service_profiles'), { model_id: bike.modelId, year: bike.year, title: title.trim().slice(0, 80), items, author_id: session.user.id, uses: 0, created_at: Date.now() });
    } catch {
      return setMsg('Kunde inte dela just nu – försök igen senare.');
    } finally { setBusy(false); }
    setTitle('');
    setMsg('✓ Delat! Andra med samma modell kan nu använda ditt schema.');
    load();
  };

  const remove = async (p: Profile) => {
    if (Platform.OS === 'web' && !window.confirm('Ta bort ditt delade schema?')) return;
    try { await deleteDoc(doc(db, 'service_profiles', p.id)); } catch { return setError('Kunde inte ta bort just nu – försök igen senare.'); }
    load();
  };

  const iv = (it: Item) => [it.intervalH ? `${it.intervalH} h` : null, it.intervalKm ? `${dist(it.intervalKm, unit)} ${unit}` : null, it.months ? `${it.months} mån` : null].filter(Boolean).join(' / ');

  return (
    <Screen>
      <Card>
        <T>Scheman som andra med {model.brand} {model.name} har anpassat och delat.</T>
        <T dim size={13}>Det här är förares egna erfarenheter, inte tillverkarens. Kontrollera mot instruktionsboken.</T>
      </Card>

      {error ? <Card><T color={C.bad}>{error}</T></Card> : null}
      {list == null && !error ? <T dim>Hämtar…</T> : null}
      {list && list.length === 0 ? <Card><T dim>Ingen har delat ett schema för den här modellen än. Bli först!</T></Card> : null}

      {list?.map((p) => (
        <Card key={p.id}>
          <Row>
            <View style={{ flex: 1 }}>
              <T bold>{p.title}</T>
              <T dim size={12}>Årsmodell {p.year} · {p.items.length} punkter · använt {p.uses} gånger</T>
            </View>
            <Btn small kind="ghost" title={open === p.id ? 'Dölj' : 'Visa'} onPress={() => setOpen(open === p.id ? null : p.id)} />
          </Row>
          {open === p.id ? p.items.map((it, i) => (
            <Row key={i}>
              <T size={14} style={{ flex: 1 }}>{it.name}</T>
              <T dim size={13}>{iv(it)}</T>
            </Row>
          )) : null}
          <Row>
            <View style={{ flex: 1 }}><Btn title="Använd det här schemat" onPress={() => use(p)} /></View>
            {session?.user.id === p.author_id ? <Btn kind="danger" title="Ta bort" onPress={() => remove(p)} /> : null}
          </Row>
        </Card>
      ))}

      <Card title="Dela ditt schema">
        {session ? (
          <>
            <T dim size={13}>Delar dina {mine.length} servicepunkter med intervall – inga timmar, anteckningar eller annat om dig.</T>
            <TextInput value={title} onChangeText={setTitle} placeholder='Namn, t.ex. "Hobby, olja var 5:e h"' placeholderTextColor="#5c6370" style={ui.input} />
            {msg ? <T color={msg.startsWith('✓') ? C.good : C.bad}>{msg}</T> : null}
            <Btn title={busy ? 'Delar…' : 'Dela'} onPress={share} />
          </>
        ) : (
          <>
            <T dim size={13}>Logga in för att dela ditt schema.</T>
            <Btn kind="ghost" title="Logga in" onPress={() => router.push('/account')} />
          </>
        )}
      </Card>
    </Screen>
  );
}
