import toast from 'react-hot-toast';

/**
 * FE-20: pickers and counts that load "every row" stop at a page limit. When the server has more,
 * say so once instead of showing a short list as if it were complete.
 */
export function listCapMessage(shown, total) {
  const fmt = (n) => Number(n).toLocaleString('en-IN');
  return `Showing the first ${fmt(shown)} of ${fmt(total)}. Use search or filters to find the rest.`;
}

const told = new Set(); // once per page load and size: list polls must not repeat the notice

export function reportListCap(shown, total) {
  if (!(Number(total) > Number(shown))) return false;
  const key = `${shown}/${total}`;
  if (typeof window !== 'undefined' && !told.has(key)) {
    told.add(key);
    toast(listCapMessage(shown, total), { id: `list-cap-${total}`, duration: 6000 });
  }
  return true;
}
