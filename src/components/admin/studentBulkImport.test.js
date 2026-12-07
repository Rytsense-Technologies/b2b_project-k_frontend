import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/superadmin/QuirriModal', () => ({ default: () => null }));
vi.mock('@/components/shared/module-ui', () => ({ ConfirmNote: null, Icon: null, Panel: null, countLabel: String }));
vi.mock('@/lib/api/superadmin/users', () => ({ usersApi: {} }));
vi.mock('@/lib/api/superadmin/http', () => ({ apiErrorMessage: String, unwrap: (v) => v }));

const { decodeCsv, rowsFromCsv } = await import('./StudentBulkImport');

const H = 'first_name,last_name,email,department';
const bytes = (text, enc) => Uint8Array.from(Buffer.from(text, enc));

describe('D-24 student CSV', () => {
  it('reads every CSV flavour Excel saves', () => {
    const body = `${H}\r\nRené,Kumar,r@x.in,CSE`;
    const utf16 = Uint8Array.from(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(body.replace(/,/g, '\t'), 'utf16le')]));
    [bytes(body, 'utf8'), bytes(`﻿${body}`, 'utf8'), bytes(body, 'latin1'), bytes(body.replace(/,/g, ';'), 'utf8'), utf16]
      .forEach((file) => expect(rowsFromCsv(decodeCsv(file))).toEqual({
        rows: [{ line: 2, first_name: 'René', last_name: 'Kumar', email: 'r@x.in', department: 'CSE' }], error: null,
      }));
  });

  it('keeps the spreadsheet line when blank rows are skipped', () => {
    const { rows } = rowsFromCsv(`${H}\nA,B,a@x.in,CSE\n\n,,,\nC,D,c@x.in,CSE`);
    expect(rows.map((r) => r.line)).toEqual([2, 5]);
  });

  it('refuses more than 100 rows', () => {
    expect(rowsFromCsv([H, ...Array(101).fill('A,B,a@x.in,C')].join('\n')).error).toMatch(/up to 100/);
  });
});
