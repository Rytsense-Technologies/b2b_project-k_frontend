import { Fragment } from 'react';

/** Splits an e-mail or file name after @ . _ - / so it only wraps there (D-15). */
export function breakParts(text) {
  return String(text ?? '').match(/[^@._/-]*[@._/-]+|[^@._/-]+/g) || [];
}

/** Text that may wrap after @ . _ - / instead of in the middle of a word. */
export default function BreakText({ children }) {
  const parts = breakParts(children);
  return parts.map((p, i) => <Fragment key={i}>{p}{i < parts.length - 1 ? <wbr /> : null}</Fragment>);
}
