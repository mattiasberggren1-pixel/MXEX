import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, TextInput } from 'react-native';
import { Btn, C, Card, Screen, T, s as ui } from '../components/ui';
import { useSync } from '../sync';

export default function Account() {
  const { session, status, signInOrUp, sendLink, signOut, resetPassword, changePassword, recovery, recoveryError } = useSync();
  const [linkSent, setLinkSent] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showPw, setShowPw] = useState(false);

  if (session) {
    const out = () => {
      const msg = 'Din data finns kvar i molnet och kommer tillbaka när du loggar in igen. Telefonen töms.';
      if (Platform.OS === 'web') { if (window.confirm(`Logga ut?\n\n${msg}`)) signOut(); }
      else Alert.alert('Logga ut?', msg, [{ text: 'Avbryt' }, { text: 'Logga ut', style: 'destructive', onPress: () => signOut() }]);
    };
    const savePw = async () => {
      if (busy) return;
      if (newPw.length < 6) return setPwMsg({ ok: false, text: 'Lösenordet måste vara minst 6 tecken.' });
      setBusy(true);
      const err = await changePassword(newPw);
      setBusy(false);
      if (err) return setPwMsg({ ok: false, text: err });
      setNewPw('');
      setShowPw(false);
      setPwMsg({ ok: true, text: '✓ Lösenordet är bytt. Använd det nya nästa gång du loggar in.' });
    };
    const pwForm = (
      <>
        <T dim size={13}>Nytt lösenord (minst 6 tecken)</T>
        <TextInput value={newPw} onChangeText={setNewPw} secureTextEntry autoComplete="new-password" placeholder="••••••" placeholderTextColor="#5c6370" style={ui.input} onSubmitEditing={savePw} />
        {pwMsg && !pwMsg.ok ? <T color={C.bad}>{pwMsg.text}</T> : null}
        <Btn title={busy ? 'Vänta…' : 'Spara nytt lösenord'} onPress={savePw} />
      </>
    );
    return (
      <Screen>
        {recovery ? <Card title="Välj nytt lösenord">{pwForm}</Card> : null}
        <Card title="Inloggad">
          <T>{session.user.email}</T>
          <T color={status === 'fel' ? C.bad : C.good}>
            {status === 'synkad' ? '✓ Allt är sparat i molnet' : status === 'synkar' ? 'Synkar…' : status === 'fel' ? 'Kunde inte synka – försöker igen när du har täckning' : ''}
          </T>
          <T dim size={13}>Logga in med samma konto på en annan telefon eller dator så får du samma hojar, timmar, service och mappar där.</T>
          {pwMsg?.ok ? <T color={C.good}>{pwMsg.text}</T> : null}
          {recovery ? null : showPw ? pwForm : <Btn kind="ghost" title="Byt lösenord" onPress={() => { setShowPw(true); setPwMsg(null); }} />}
          <Btn kind="danger" title="Logga ut" onPress={out} />
        </Card>
      </Screen>
    );
  }

  const submit = async () => {
    setError(null);
    if (!email.includes('@')) return setError('Skriv in din e-postadress.');
    if (password.length < 6) return setError('Lösenordet måste vara minst 6 tecken.');
    setBusy(true);
    const err = await signInOrUp(email, password);
    setBusy(false);
    if (err) setError(err);
    else router.back();
  };

  const sendLogin = async () => {
    if (busy) return;
    setError(null);
    if (!email.includes('@')) return setError('Skriv in din e-postadress.');
    setBusy(true);
    const err = await sendLink(email);
    setBusy(false);
    if (err) setError(err);
    else setLinkSent(true);
  };

  const sendReset = async () => {
    if (busy) return;
    setError(null);
    if (!email.includes('@')) return setError('Skriv in din e-postadress.');
    setBusy(true);
    const err = await resetPassword(email);
    setBusy(false);
    if (err) setError(err);
    else setSent(true);
  };

  if (forgot) {
    return (
      <Screen>
        <Card title="Glömt lösenordet">
          {sent ? (
            <>
              <T color={C.good}>✓ Om det finns ett konto för {email.trim()} har vi skickat ett mejl dit.</T>
              <T dim size={13}>Öppna länken i mejlet (ämne ”Reset your password”) och välj ett nytt lösenord. Länken gäller en timme. Kommer inget mejl – titta i skräpposten.</T>
            </>
          ) : (
            <>
              <T dim size={13}>Skriv e-postadressen till ditt konto, så skickar vi en länk där du väljer ett nytt lösenord. Din data finns kvar.</T>
              <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="namn@exempel.se" placeholderTextColor="#5c6370" style={ui.input} onSubmitEditing={sendReset} />
              {error ? <T color={C.bad}>{error}</T> : null}
              <Btn title={busy ? 'Vänta…' : 'Skicka länk'} onPress={sendReset} />
            </>
          )}
          <Btn kind="ghost" title="Tillbaka till inloggningen" onPress={() => { setForgot(false); setSent(false); setError(null); }} />
        </Card>
      </Screen>
    );
  }

  if (linkSent) {
    return (
      <Screen>
        <Card title="Kolla mejlen">
          <T color={C.good}>✓ Vi har skickat en inloggningslänk till {email.trim()}.</T>
          <T dim size={13}>Tryck på länken i mejlet (ämne ”Your Magic Link”) så loggas du in – är du ny skapas kontot automatiskt. Öppna länken på den här enheten. Länken gäller en timme. Kommer inget mejl – titta i skräpposten.</T>
          <T dim size={13}>Har du lagt MXEX på hemskärmen i en iPhone öppnas länken i Safari i stället för i appen. Logga då in med lösenord i appen.</T>
          <Btn kind="ghost" title="Tillbaka" onPress={() => { setLinkSent(false); setError(null); }} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      {recoveryError ? <Card><T color={C.bad}>{recoveryError}</T></Card> : null}
      <Card>
        <T>Med ett konto sparas allt i molnet – hojar, timmar, service, loggar och mappar – och du kan använda flera enheter.</T>
        <T dim size={13}>Det du redan har lagt in följer med. Du förblir inloggad tills du loggar ut.</T>
      </Card>
      <Card title="Logga in eller skapa konto">
        <T dim size={13}>E-post</T>
        <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="namn@exempel.se" placeholderTextColor="#5c6370" style={ui.input} />
        <T dim size={13}>Lösenord (minst 6 tecken)</T>
        <TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" placeholder="••••••" placeholderTextColor="#5c6370" style={ui.input} onSubmitEditing={submit} />
        {error ? <T color={C.bad}>{error}</T> : null}
        <Btn title={busy ? 'Vänta…' : 'Fortsätt'} onPress={() => { if (!busy) submit(); }} />
        <T dim size={12}>Har du inget konto skapas det direkt med det lösenord du skriver.</T>
        <Btn kind="ghost" title="Glömt lösenordet?" onPress={() => { setForgot(true); setError(null); }} />
      </Card>
      <Card title="Utan lösenord">
        <T dim size={13}>Skriv bara e-posten ovan och få en inloggningslänk.</T>
        <Btn kind="ghost" title={busy ? 'Vänta…' : '📧 Skicka inloggningslänk'} onPress={sendLogin} />
      </Card>
    </Screen>
  );
}
