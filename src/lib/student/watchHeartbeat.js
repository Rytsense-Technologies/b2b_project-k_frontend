/**
 * Reports one lecture's watch progress while it plays (FE-07): at the start, every `intervalMs` while playing,
 * once when it is paused and once when the student leaves it. Nothing is sent while it is paused or has ended
 * (the page sends the final 100% itself).
 *
 * @param {object} o
 * @param {() => { paused: boolean, ended: boolean } | null} o.player
 * @param {() => { percent: number, maxPos: number }} o.claim      furthest point, read from the player
 * @param {() => { percent: number, maxPos: number }} o.lastClaim  the same without the player (it may be gone)
 * @param {(percent: number, maxPos: number) => Promise<{ limited?: boolean } | null>} o.send
 */
export function startWatchHeartbeat({ player, claim, lastClaim, send, intervalMs }) {
  let sent = -1;
  // The server counted less than was reported (skipped ahead): watching the skipped part moves its count, not maxPos.
  let limited = false;
  const push = ({ percent, maxPos }) => {
    sent = Math.round(maxPos);
    Promise.resolve(send(percent, maxPos)).then((res) => { if (res) limited = Boolean(res.limited); }).catch(() => {});
  };
  const report = () => {
    const now = claim();
    if (Math.round(now.maxPos) === sent && !limited) return; // nothing new to count
    push(now);
  };
  report();
  const id = setInterval(() => {
    const el = player();
    if (el && !el.paused && !el.ended) report();
  }, intervalMs);
  return {
    onPause: () => { if (!player()?.ended) report(); },
    stop: () => {
      clearInterval(id);
      const last = lastClaim();
      if (last.percent < 100 && Math.round(last.maxPos) > sent) push(last);
    },
  };
}
