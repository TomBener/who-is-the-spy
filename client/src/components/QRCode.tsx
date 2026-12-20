import { useEffect, useState } from 'react';
import clsx from 'clsx';

interface QRCodeProps {
  value: string;
  size?: number;
  className?: string;
}

/**
 * Renders `value` to a QR data-URL via the `qrcode` lib, framed like a clearance
 * pass: dark-on-white code (kept dark/light for scanability) on a paper tile
 * with a hairline amber frame.
 */
export default function QRCode({ value, size = 120, className }: QRCodeProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // The qrcode lib is only needed in the lobby — load it on demand so it
    // stays out of the main bundle.
    import('qrcode')
      .then(({ default: QR }) =>
        QR.toDataURL(value, {
          width: size,
          margin: 1,
          errorCorrectionLevel: 'M',
          // Dark-on-light is required for reliable scanning.
          color: { dark: '#0a0a0b', light: '#ffffff' },
        }),
      )
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <div
      className={clsx('shrink-0 rounded-sm bg-white p-2', className)}
      style={{ width: size + 16, height: size + 16 }}
    >
      {dataUrl ? (
        <img
          src={dataUrl}
          width={size}
          height={size}
          alt={value}
          className="h-full w-full"
          draggable={false}
        />
      ) : (
        <div className="h-full w-full bg-noir-800/10" />
      )}
    </div>
  );
}
