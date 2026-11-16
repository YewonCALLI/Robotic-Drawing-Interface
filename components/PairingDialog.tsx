'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Button } from './Button';
import { Modal } from './Modal';

type Props = { open: boolean; onClose: () => void; code: string; tabletUrl: string | null };

/** Shown on the studio computer: a QR that opens the editor on a tablet with the code already filled in. */
export function PairingDialog({ open, onClose, code, tabletUrl }: Props) {
  const [qr, setQr] = useState('');

  useEffect(() => {
    if (!open || !tabletUrl) return setQr('');
    QRCode.toDataURL(tabletUrl, { margin: 1, width: 480, errorCorrectionLevel: 'M' })
      .then(setQr)
      .catch(() => setQr(''));
  }, [open, tabletUrl]);

  const address = tabletUrl?.split('#')[0];

  return (
    <Modal open={open} onClose={onClose} title="Connect a tablet" footer={<><span /><Button filled onClick={onClose}>Done</Button></>}>
      <div className="flex flex-col items-center gap-4 px-5 py-6 text-center">
        {tabletUrl ? (
          <>
            {qr && <img src={qr} alt="QR code that opens the editor with the pairing code" className="block size-56 [image-rendering:pixelated]" />}
            <p className="m-0 max-w-[320px] text-ui leading-relaxed text-body">
              Scan with the tablet’s camera. The editor opens with the pairing code already filled in.
            </p>
            <dl className="m-0 grid w-full grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-rule-soft pt-3 text-left text-note">
              <dt className="text-sub">Address</dt>
              <dd className="m-0 font-mono break-all text-ink">{address}</dd>
              <dt className="text-sub">Code</dt>
              <dd className="m-0 font-mono break-all text-ink">{code}</dd>
            </dl>
          </>
        ) : (
          <>
            <p className="m-0 font-mono text-lg break-all text-ink">{code}</p>
            <p className="m-0 max-w-[320px] text-ui leading-relaxed text-body">
              Tablets can’t reach this computer yet. Restart the bridge with{' '}
              <code className="font-mono">python3 bridge.py --bind 0.0.0.0</code> to show a QR code here.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
