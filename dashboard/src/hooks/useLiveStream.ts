import { useEffect, useRef, useCallback } from 'react';

interface StreamPrices {
  up_price: number | null;
  down_price: number | null;
  btc_spot_price: number | null;
  btc_price_change: number | null;
  current_slug: string | null;
}

/**
 * Connects to the SSE endpoint for real-time price updates.
 * Calls onUpdate whenever a new price arrives.
 */
export default function useLiveStream(onUpdate: (prices: StreamPrices) => void) {
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  const connect = useCallback(() => {
    const es = new EventSource('/api/live/stream');

    es.onmessage = (event) => {
      try {
        const data: StreamPrices = JSON.parse(event.data);
        onUpdateRef.current(data);
      } catch { /* ignore parse errors */ }
    };

    es.onerror = () => {
      // EventSource auto-reconnects, no action needed
    };

    return es;
  }, []);

  useEffect(() => {
    const es = connect();
    return () => es.close();
  }, [connect]);
}
