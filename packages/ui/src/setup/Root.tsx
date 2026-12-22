import { useEffect, useState } from 'react';
import type { SetupApi, StudioApi } from '../api';
import { App } from '../App';
import { SetupScreen } from './SetupScreen';

/** Block 4 D1: the first-start page shows until Studio has its data folder; then the screens as before. */
export function Root({ api, setup, onReady = () => window.location.reload() }: { api: StudioApi; setup: SetupApi; onReady?: () => void }) {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => { setup.getSetup().then((s) => setReady(s.state === 'ready'), () => setReady(true)); }, [setup]); // no answer: the screens say what is wrong
  if (ready === null) return null;
  return ready ? <App api={api} /> : <SetupScreen setup={setup} api={api} onReady={onReady} />;
}
