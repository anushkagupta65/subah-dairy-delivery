import { addDays, istDate } from '../utils/time';
import { syncLiveManifests } from '../modules/deliveries/manifest.service';
import { applyLockout } from '../modules/deliveries/delivery.service';

/**
 * Minute ticker: freezes manifests once their cutoff passes and applies the
 * rider lockout. Every read path also applies these lazily, so correctness
 * does not depend on this timer (e.g. on hosts that sleep when idle).
 */
export function startScheduler() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      await syncLiveManifests(now);
      await applyLockout(istDate(now), now);
      await applyLockout(addDays(istDate(now), -1), now);
    } catch (e) {
      console.error('[scheduler] tick failed', e);
    } finally {
      running = false;
    }
  };
  void tick();
  return setInterval(tick, 60_000);
}
