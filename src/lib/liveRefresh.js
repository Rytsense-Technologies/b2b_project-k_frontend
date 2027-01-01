/**
 * The clock behind useLiveRefresh (FE-05). `refresh` runs when the data is `intervalMs` old and the tab is visible:
 * on the timer, or on coming back to a tab that slept past it. Coming back earlier does nothing, and every run
 * restarts the timer, so focus and the timer never fetch the same data twice in a row.
 */
export function createLiveRefresh({ refresh, intervalMs, isVisible, onDone = () => {} }) {
  let last = Date.now(); // the page loads its own data when it mounts
  let timer = null;
  let stopped = false;

  const plan = () => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(run, intervalMs);
  };
  function run() {
    if (stopped || !isVisible()) return; // onReturn picks it up
    last = Date.now();
    plan();
    Promise.resolve().then(refresh).catch(() => {}).finally(() => { if (!stopped) onDone(); });
  }

  plan();
  return {
    onReturn: () => { if (isVisible() && Date.now() - last >= intervalMs) run(); },
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
