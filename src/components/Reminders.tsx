// Visar en påminnelse (högst en per dag) när service närmar sig eller timmarna inte uppdaterats.
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { findModel } from '../data/bikes';
import { notifyAllowed, showNotice } from '../logic/web';
import { bikeDue, daysSinceUpdate, useStore } from '../store';

export function Reminders() {
  const { state, ready, update } = useStore();

  useEffect(() => {
    if (Platform.OS !== 'web' || !ready) return;
    const check = () => {
      const st = state;
      if (!st.settings.notify || !notifyAllowed()) return;
      const today = new Date().toLocaleDateString('sv-SE');
      if (st.settings.notifiedDay === today) return;
      const lines: string[] = [];
      for (const b of st.bikes) {
        const m = findModel(b.modelId);
        const name = b.nickname || (m ? `${m.brand} ${m.name}` : 'Hojen');
        const { over, soon } = bikeDue(st, b);
        if (over) lines.push(`${name}: ${over} servicepunkt${over > 1 ? 'er' : ''} att göra`);
        else if (soon) lines.push(`${name}: ${soon} servicepunkt${soon > 1 ? 'er' : ''} snart`);
        const d = daysSinceUpdate(b);
        if (d != null && d >= 14 && !b.rideStart) lines.push(`${name}: uppdatera timmarna (${d} dagar sedan)`);
      }
      if (!lines.length) return;
      showNotice('MXEX – service', lines.join('\n'));
      update((s) => ({ ...s, settings: { ...s.settings, notifiedDay: today } }));
    };
    const t = setTimeout(check, 2000);
    const onVis = () => document.visibilityState === 'hidden' && check();
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', onVis); };
  }, [state, ready, update]);

  return null;
}
