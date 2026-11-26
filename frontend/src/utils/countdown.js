// ===== COUNTDOWN HELPERS (shared by the home page and the success page) =====
import { useEffect, useState } from "react";

// 82800 seconds -> "23:00:00"
export function formatClock(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

// Counts down every second.
// The server sends the exact seconds left, and this hook keeps the clock
// moving smoothly. If the number changes (for example after a refresh from
// the server) the clock restarts from the new value.
export function useCountdown(seconds) {
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    const target = Date.now() + seconds * 1000;
    const tick = () => setLeft(Math.max(0, Math.round((target - Date.now()) / 1000)));
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [seconds]);

  return left;
}