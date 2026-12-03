'use client';

import { Icon } from '@/components/shared/module-ui';

/**
 * D-07: a department has one head. Shown when the chosen department already has one, so naming a
 * new HOD never takes the post away unnoticed.
 */
export default function HodReplaceConfirm({ headName, departmentName, checked, onChange }) {
  if (!headName) return null;
  return (
    <label className="pm-check">
      <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} />
      <span className="pm-check-box" aria-hidden="true"><Icon name="tick" size={14} /></span>
      <span className="pm-check-text">
        <b>Replace {headName} as head{departmentName ? ` of ${departmentName}` : ''}</b>
        <small>{headName} keeps their HOD account and sign-in, but no longer heads the department.</small>
      </span>
    </label>
  );
}
