import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Btn, C, Card, Field, Row, Screen, T, num, str } from '../../components/ui';
import { findIntervals, readPdf, type Found } from '../../logic/manual';
import { pickFile } from '../../logic/web';
import { KM_PER_MI, dist, toKm, uid, useStore } from '../../store';

export default function ManualImport() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, update } = useStore();
  const bike = state.bikes.find((b) => b.id === id);
  const unit = state.settings.unit;
  const [busy, setBusy] = useState<number | null>(null);
  const [found, setFound] = useState<(Found & { on: boolean })[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');

  if (!bike) return <Screen><T dim>Cykeln finns inte.</T></Screen>;
  if (Platform.OS !== 'web') return <Screen><T dim>Fungerar i webbappen.</T></Screen>;

  const choose = async () => {
    setError(null);
    const f = await pickFile('application/pdf,.pdf');
    if (!f) return;
    setFileName(f.name);
    setBusy(0);
    try {
      const lines = await readPdf(f, (p) => setBusy(p));
      if (lines.length < 5) throw new Error('scan');
      const res = findIntervals(lines);
      // Avstånd lagras i km.
      setFound(res.map((x) => ({ ...x, km: x.km != null && x.miles ? Math.round(x.km * KM_PER_MI) : x.km, on: true })));
    } catch (e) {
      setError(String(e).includes('scan')
        ? 'Hittade ingen text i PDF:en – den är troligen inskannad som bilder. Prova en annan version av boken (t.ex. från tillverkarens webbsida).'
        : 'Kunde inte läsa filen. Är det en PDF?');
      setFound(null);
    } finally {
      setBusy(null);
    }
  };

  const set = (i: number, p: Partial<Found & { on: boolean }>) => setFound((f) => f!.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const apply = () => {
    const pick = (found ?? []).filter((x) => x.on && (x.h || x.km || x.months));
    if (!pick.length) return;
    update((s) => {
      let services = s.services;
      for (const f of pick) {
        const ex = services.find((x) => x.bikeId === bike.id && x.key === f.key);
        const vals = { intervalH: f.h, intervalKm: f.km, months: f.months, src: 'manual' as const, once: false };
        services = ex
          ? services.map((x) => (x.id === ex.id ? { ...x, ...vals, lastKm: x.lastKm ?? bike.km } : x))
          : [...services, { id: uid(), bikeId: bike.id, key: f.key, name: f.name, ...vals, lastH: bike.hours, lastKm: bike.km, lastDate: Date.now() }];
      }
      return { ...s, services };
    });
    router.back();
  };

  return (
    <Screen>
      <Card>
        <T>Välj instruktionsboken (PDF) för din hoj, så letar MXEX upp serviceintervallen i den.</T>
        <T dim size={13}>Filen läses bara i telefonen – den laddas inte upp någonstans. Du granskar förslagen innan något sparas.</T>
        <Btn title={busy != null ? `Läser… ${Math.round(busy * 100)} %` : found ? 'Välj en annan PDF' : '📄 Välj PDF'} onPress={() => busy == null && choose()} />
        {error ? <T color={C.bad}>{error}</T> : null}
      </Card>

      {found && found.length === 0 ? (
        <Card>
          <T>Hittade inga intervall i {fileName}.</T>
          <T dim size={13}>Serviceschemat står ofta som en tabell med kryss, och det kan MXEX inte alltid tolka. Lägg då in punkterna själv med ”+ Egen punkt” på serviceskärmen.</T>
        </Card>
      ) : null}

      {found && found.length ? (
        <Card title={`Hittade ${found.length} intervall`}>
          <T dim size={13}>Kontrollera mot boken – siffrorna är tolkade automatiskt. Bocka ur det som blev fel. Finns punkten redan ersätts dess intervall.</T>
          {found.map((f, i) => (
            <View key={f.key} style={{ borderWidth: 1, borderColor: f.on ? C.good : C.line, borderRadius: 12, padding: 10, gap: 6 }}>
              <Pressable onPress={() => set(i, { on: !f.on })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 28, height: 28, borderRadius: 7, borderWidth: 2, borderColor: f.on ? C.good : C.line, backgroundColor: f.on ? C.good : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {f.on ? <Text style={{ color: '#000', fontWeight: '900' }}>✓</Text> : null}
                </View>
                <T bold style={{ flex: 1 }}>{f.name}</T>
                <T dim size={12}>sid {f.page}</T>
              </Pressable>
              <T dim size={12}>"{f.line}"</T>
              {f.on ? (
                <Row>
                  <Field label="Var … h" numeric value={str(f.h)} onChange={(v) => set(i, { h: num(v) })} />
                  <Field label={`Var … ${unit}`} numeric value={f.km != null ? str(dist(f.km, unit)) : ''} onChange={(v) => { const n = num(v); set(i, { km: n == null ? undefined : Math.round(toKm(n, unit)) }); }} />
                  <Field label="Var … mån" numeric value={str(f.months)} onChange={(v) => set(i, { months: num(v) })} />
                </Row>
              ) : null}
            </View>
          ))}
          <Btn title={`Spara ${found.filter((x) => x.on).length} intervall`} onPress={apply} />
        </Card>
      ) : null}
    </Screen>
  );
}
