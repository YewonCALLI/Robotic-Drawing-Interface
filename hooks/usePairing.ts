'use client';
import { useEffect, useState } from 'react';

const SAVED_CODE = 'itar2026.pairingCode';

export type Pairing = {
  code: string;
  setCode: (code: string) => void;
  /** True when this page is open on the studio computer itself (bridge answered /api/pairing). */
  local: boolean;
  /** Address for tablets, with the code in the #hash. Null when bridge.py isn't reachable from the network. */
  tabletUrl: string | null;
};

function readStored() {
  try {
    return localStorage.getItem(SAVED_CODE) ?? '';
  } catch {
    return '';
  }
}

function store(code: string) {
  try {
    if (code) localStorage.setItem(SAVED_CODE, code);
    else localStorage.removeItem(SAVED_CODE);
  } catch {}
}

/**
 * Where the pairing code comes from, in order:
 * 1. the studio computer itself asks bridge.py (/api/pairing only answers 127.0.0.1),
 * 2. a QR link `#code=…` (removed from the address bar right away),
 * 3. the code this browser used last time.
 */
export function usePairing(): Pairing {
  const [code, setCodeState] = useState('');
  const [local, setLocal] = useState(false);
  const [tabletUrl, setTabletUrl] = useState<string | null>(null);

  const setCode = (next: string) => {
    setCodeState(next);
    store(next.trim());
  };

  useEffect(() => {
    const fromHash = new URLSearchParams(window.location.hash.slice(1)).get('code');
    if (fromHash) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
      setCode(fromHash);
    } else {
      setCodeState(readStored());
    }

    let cancelled = false;
    fetch('/api/pairing', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ code: string; tabletUrl: string | null }>) : null))
      .then((data) => {
        if (cancelled || !data?.code) return;
        setLocal(true);
        setTabletUrl(data.tabletUrl);
        setCode(data.code);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { code, setCode, local, tabletUrl };
}
