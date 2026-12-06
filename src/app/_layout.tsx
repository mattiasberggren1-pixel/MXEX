import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Header } from '../components/Header';
import { C } from '../components/ui';
import { StoreProvider } from '../store';
import { SyncProvider } from '../sync';
import { Reminders } from '../components/Reminders';

const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: C.bg, card: C.card, primary: C.accent, text: C.text, border: C.line } };

export default function RootLayout() {
  return (
    <StoreProvider>
      <SyncProvider>
      <ThemeProvider value={theme}>
        <StatusBar style="light" />
        <Reminders />
        <Stack screenOptions={{ header: ({ options, navigation, back }) => <Header title={options.title} onBack={back ? navigation.goBack : undefined} /> }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="bike/[id]" options={{ title: 'Cykel' }} />
          <Stack.Screen name="map/[id]" options={{ title: 'Mapp' }} />
          <Stack.Screen name="import" options={{ title: 'Importera mapp' }} />
          <Stack.Screen name="map/index" options={{ title: 'Importera mapp' }} />
          <Stack.Screen name="service/[id]" options={{ title: 'Service' }} />
          <Stack.Screen name="service/pdf" options={{ title: 'Instruktionsboken' }} />
          <Stack.Screen name="service/shared" options={{ title: 'Delade scheman' }} />
          <Stack.Screen name="kansla" options={{ title: 'Så ska fjädringen kännas' }} />
          <Stack.Screen name="standard" options={{ title: 'Standardläge' }} />
          <Stack.Screen name="account" options={{ title: 'Konto' }} />
          <Stack.Screen name="troubleshoot" options={{ title: 'Felsök fjädringen' }} />
        </Stack>
      </ThemeProvider>
      </SyncProvider>
    </StoreProvider>
  );
}
