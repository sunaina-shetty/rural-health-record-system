import React, { useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';

export function QrGenerator({ patientId, patientName }) {
  if (!patientId) return null;
  return (
    <div className="qr-box">
      <QRCodeCanvas value={patientId} size={170} includeMargin={true} />
      <div style={{ fontWeight: 800, fontSize: '1.1rem', letterSpacing: '0.04em' }}>{patientId}</div>
      {patientName && <div style={{ color: '#506660', fontSize: '0.9rem' }}>{patientName}</div>}
    </div>
  );
}

export function QrScanner({ onScanSuccess }) {
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const scannerRef = useRef(null);
  const elementId = 'rural-health-qr-reader';

  const stopScanner = async () => {
    try {
      if (scannerRef.current && scannerRef.current.isScanning) {
        await scannerRef.current.stop();
        await scannerRef.current.clear();
      }
    } catch {
      // ignore cleanup errors
    }
    setScanning(false);
  };

  const startScanner = async () => {
    setError('');
    try {
      const html5QrCode = new Html5Qrcode(elementId);
      scannerRef.current = html5QrCode;
      setScanning(true);
      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          const cleaned = decodedText.trim().toUpperCase();
          await stopScanner();
          if (onScanSuccess) onScanSuccess(cleaned);
        },
        () => {}
      );
    } catch (err) {
      setScanning(false);
      setError('Camera could not be started. Allow camera permission or type the Patient ID manually.');
    }
  };

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  return (
    <div>
      <div id={elementId} style={{ maxWidth: 320, margin: '0 auto 0.75rem' }} />
      {error && <div className="alert alert-warning">{error}</div>}
      <div className="btn-row">
        {!scanning ? (
          <button type="button" className="btn btn-accent" onClick={startScanner}>
            Start Camera QR Scan
          </button>
        ) : (
          <button type="button" className="btn btn-danger" onClick={stopScanner}>
            Stop Scanner
          </button>
        )}
      </div>
    </div>
  );
}

