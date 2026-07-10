import { useState, useEffect } from 'react';

type SyncState = 'synced' | 'syncing' | 'offline';

export default function SyncStatus() {
  const [state, setState] = useState<SyncState>('synced');

  useEffect(() => {
    const handleOnline = () => setState('synced');
    const handleOffline = () => setState('offline');
    
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    
    if (!navigator.onLine) setState('offline');
    
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const config = {
    synced: { label: 'Synced', color: '#06D6A0', dot: 'bg-green-400', pulse: false },
    syncing: { label: 'Syncing…', color: '#FFD166', dot: 'bg-yellow-400', pulse: true },
    offline: { label: 'Offline', color: '#FF4D6D', dot: 'bg-red-400', pulse: false },
  }[state];

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium"
      style={{
        background: 'rgba(30, 30, 46, 0.7)',
        border: `1px solid ${config.color}40`,
        color: config.color,
      }}
    >
      <span
        className={`w-2 h-2 rounded-full ${config.dot} ${config.pulse ? 'animate-pulse' : ''}`}
      />
      {config.label}
    </div>
  );
}
