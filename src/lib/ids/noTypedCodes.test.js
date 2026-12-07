// D-08 / D-09 (merged API): a typed non-series code is refused (422) for university / college / department /
// programme. No create or edit form may send one, and no form previews the next ID (GET /codes/next stays unused).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FORMS = [
  'src/app/superadmin/universities/page.jsx',
  'src/components/superadmin/colleges/collegeParts.jsx',
  'src/app/superadmin/departments/page.jsx',
  'src/components/admin/departments/DepartmentFormDrawer.jsx',
  'src/components/shared/AcademicStructureWorkspace.jsx',
];
const CALL = /(universitiesApi|collegesApi|departmentsApi)\.(create|update)\(|academicsApi\.(createProgram|updateProgram)\(/g;

/** The argument text of every create/update call (up to its closing parenthesis). */
function calls(src) {
  const out = [];
  for (const m of src.matchAll(CALL)) {
    let depth = 0;
    let i = m.index + m[0].length - 1;
    const start = i;
    for (; i < src.length; i += 1) {
      if (src[i] === '(') depth += 1;
      else if (src[i] === ')') { depth -= 1; if (!depth) break; }
    }
    out.push(src.slice(start, i + 1));
  }
  return out;
}

describe('no typed institution / department / programme code is sent', () => {
  it.each(FORMS)('%s', (file) => {
    const found = calls(readFileSync(file, 'utf8'));
    expect(found.length).toBeGreaterThan(0);
    found.forEach((args) => expect(args, file).not.toMatch(/\bcode\s*:/));
  });
  it('no form previews the next ID', () => {
    FORMS.forEach((file) => expect(readFileSync(file, 'utf8'), file).not.toMatch(/codes\/next|nextCode/));
  });
  it('subjects may still send their official code', () => {
    expect(readFileSync('src/components/shared/AcademicStructureWorkspace.jsx', 'utf8')).toMatch(/createSubject\([^)]*code: v\.code/);
  });
});
