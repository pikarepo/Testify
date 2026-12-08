import { describe, expect, test } from 'bun:test';
import { csvCell } from '../modules/analytics/application/analytics.app.service';

describe('csvCell', () => {
  test('neutralizes spreadsheet formulas in user-controlled cells', () => {
    expect(csvCell('=WEBSERVICE("http://evil")')).toBe('"\'=WEBSERVICE(""http://evil"")"');
    expect(csvCell('+1+2')).toBe('"\'+1+2"');
    expect(csvCell('-2+3')).toBe('"\'-2+3"');
    expect(csvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"');
    expect(csvCell('\t=cmd')).toBe('"\'\t=cmd"');
  });

  test('quotes ordinary values and escapes embedded quotes', () => {
    expect(csvCell('Ada Lovelace')).toBe('"Ada Lovelace"');
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell(0)).toBe('"0"');
  });
});
