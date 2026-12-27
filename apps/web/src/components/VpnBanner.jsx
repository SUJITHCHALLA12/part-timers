
import { useCallback, useEffect, useState } from 'react';
import { checkLocation } from '../api.js';
/** Soft block: browsing continues; banner asks to turn VPN off + retry,
 *  or pick area manually. GPS only if already granted (no prompt here). */
export default function VpnBanner() {
  const [state, setState] = useState(null);
  const run = useCallback(async () => {
    try {
      const d = await checkLocation({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        language: navigator.language });
      setState(d.data ?? d);
    } catch { setState(null); } // fail open
  }, []);
  useEffect(() => { run(); }, [run]);
  if (!state || state.decision === 'allow') return null;
  return (<div role="alert" style={{background:'#fff3cd',padding:'10px 16px',textAlign:'center'}}>
    {state.message}{' '}
    <button onClick={run}>I turned it off — retry</button>{' '}
    <button onClick={() => setState(null)}>Choose area manually</button>
  </div>);
}
