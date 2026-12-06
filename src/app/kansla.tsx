import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, C, Card, Row, Screen, T } from '../components/ui';

// Hur en välinställd crosshoj ska kännas, och vad varje klickjustering gör.
// Allmän verkstads- och testförarpraxis; tillverkarens instruktionsbok gäller för exakta värden.

const FEEL: { title: string; good: string[] }[] = [
  {
    title: 'Fram (gaffeln)',
    good: [
      'Följer småsten och rötter utan att det skakar och slår i händerna.',
      'Sjunker en bit vid inbromsning men "står emot" – fronten ska inte rasa ihop.',
      'Tar största landningen på banan med på sin höjd en mjuk, knappt märkbar bottning.',
      'Biter i kurvan: framhjulet håller linjen utan att plöja rakt fram.',
      'Kommer tillbaka lugnt efter ett gupp – ingen "pogo"-studs.',
    ],
  },
  {
    title: 'Bak (stötdämparen)',
    good: [
      'Sätter sig lagom vid gaspådrag och trycker ner bakhjulet – greppar i stället för att spinna.',
      'Följer bromsgropar och accelerationsgupp utan att börja hoppa.',
      'Landar och stannar – ingen spark uppåt efter landning eller på kanter.',
      'Går rakt i gropiga raksträckor utan att bakänden slänger.',
    ],
  },
  {
    title: 'Hela hojen (balans)',
    good: [
      'Stå på fotpinnarna mitt på hojen och studsa: fram och bak ska gå ner och upp lika mycket och i samma takt.',
      'Hojen ska kännas plan i luften och landa på båda hjulen eller lite bak först.',
      'Stabil i fart, men vill ändå svänga in när du lägger den.',
    ],
  },
];

const CLICKS: { name: string; what: string; harder: string; softer: string }[] = [
  {
    name: 'Kompression (komp)',
    what: 'Bromsar hur fort fjädringen trycks ihop.',
    harder: 'In / medurs: dyker och bottnar mindre, håller sig högre i slaget. Men stummare i småsten och sämre grepp.',
    softer: 'Ut / moturs: mjukare och mer grepp i små gupp. Men dyker mer vid broms och bottnar lättare.',
  },
  {
    name: 'Retur (rebound)',
    what: 'Bromsar hur fort fjädringen går tillbaka ut efter ett gupp.',
    harder: 'In = långsammare: lugnare, sparkar mindre efter landningar och kanter. För långsam = den hinner inte ut mellan gupp, "packar ihop" och blir hård.',
    softer: 'Ut = snabbare: följer gupp i följd och behåller greppet. För snabb = studsig, sparkar och gungar.',
  },
  {
    name: 'Stöt: lågfartskomp (LS, skruvmejsel)',
    what: 'Långsamma rörelser – när du gasar, bromsar, flyttar vikten och i mjuka vågor.',
    harder: 'Hårdare: bakänden sätter sig mindre vid gas, fronten pekar mer in i kurvan, högre läge.',
    softer: 'Mjukare: mer grepp på hårt och halt underlag, följer marken bättre.',
  },
  {
    name: 'Stöt: höghastighetskomp (HS, nyckel, ofta ¼-varv)',
    what: 'Snabba slag – landningar, skarpa kanter, stenar och djupa hål i fart.',
    harder: 'Hårdare: bottnar mindre på stora landningar.',
    softer: 'Mjukare: tar skarpa kanter och stenar snällare.',
  },
];

const RULES = [
  'Ställ in fjädrarna och sagen först. Klick finjusterar – de kan inte rädda fel fjäder. Behöver du mer än 6–8 klick från standard åt samma håll är fjädern troligen fel.',
  'Utgå från tillverkarens standardläge. Räkna klick UT från helt stängt (vrid försiktigt medurs till stopp, räkna sedan ut).',
  'Ändra EN sak i taget, 2 klick åt gången (¼ varv på HS-komp).',
  'Kör samma bit av banan före och efter, gärna 2–3 varv, och anteckna vad du ändrade och hur det kändes (Logg-fliken).',
  'Blev det sämre? Gå tillbaka och prova åt andra hållet.',
  'Ändra båda gaffelbenen lika om din gaffel har justering i båda.',
  'Underlaget avgör: djup sand och lera = hårdare komp; hårt, torrt och stenigt = mjukare komp och lite snabbare retur.',
  'Varm fjädring blir mjukare – testa efter ett par varv, inte första varvet.',
];

export default function Feel() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Screen>
      <Card title="Så ska det kännas">
        <T dim size={13}>En bra inställning känns lugn och förutsägbar: hojen gör det du ber den om, du orkar längre och vågar mer. Tryck på en del.</T>
        {FEEL.map((f) => (
          <Pressable key={f.title} onPress={() => setOpen(open === f.title ? null : f.title)} style={{ borderWidth: 1, borderColor: open === f.title ? C.accent : C.line, borderRadius: 12, padding: 12, gap: 6 }}>
            <Row>
              <T bold style={{ flex: 1 }}>{f.title}</T>
              <T color={C.accent}>{open === f.title ? '–' : '+'}</T>
            </Row>
            {open === f.title ? f.good.map((g) => <T key={g} size={14}>✓ {g}</T>) : null}
          </Pressable>
        ))}
      </Card>

      <Card title="Vad klicken gör">
        {CLICKS.map((c) => (
          <View key={c.name} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, gap: 6 }}>
            <T bold>{c.name}</T>
            <T dim size={13}>{c.what}</T>
            <T size={14}><T bold size={14} color={C.warn}>Hårdare </T>{c.harder}</T>
            <T size={14}><T bold size={14} color={C.blue}>Mjukare </T>{c.softer}</T>
          </View>
        ))}
        <T dim size={12}>Luftgaffel: trycket är fjädern, inte ett klick. Ett par tiondels bar mer = som en hårdare fjäder.</T>
      </Card>

      <Card title="Så gör du">
        {RULES.map((r, i) => <T key={i} size={14}>{i + 1}. {r}</T>)}
      </Card>

      <Card>
        <T dim size={13}>Har du ett konkret problem, t.ex. att den bottnar eller sparkar?</T>
        <Btn title="Felsök ett problem" onPress={() => router.push('/troubleshoot')} />
        <Btn kind="ghost" title="Hitta standardläget" onPress={() => router.push('/standard')} />
      </Card>
    </Screen>
  );
}
