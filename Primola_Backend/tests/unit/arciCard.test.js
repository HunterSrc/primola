const { resolveArciCard, computeCardStatus } = require('../../src/utils/arciCard');

describe('arciCard utility', () => {
  test('2026-09-30 resolves to social year 2025/2026 and expiry 2026-09-30', () => {
    const res = resolveArciCard({
      possiede_tessera: true,
      referenceDate: '2026-09-30'
    });
    expect(res.possiede_tessera).toBe(true);
    expect(res.anno_tessera_arci).toBe('2025/2026');
    expect(res.data_scadenza_tessera).toBe('2026-09-30');
    expect(res.card_status).toBe('IN_SCADENZA');
    expect(res.days_to_expiry).toBe(0);
  });

  test('2026-10-01 resolves to social year 2026/2027 and expiry 2027-09-30', () => {
    const res = resolveArciCard({
      possiede_tessera: true,
      referenceDate: '2026-10-01'
    });
    expect(res.possiede_tessera).toBe(true);
    expect(res.anno_tessera_arci).toBe('2026/2027');
    expect(res.data_scadenza_tessera).toBe('2027-09-30');
    expect(res.card_status).toBe('VALIDA');
    expect(res.days_to_expiry).toBe(364);
  });

  test('explicit anno_tessera_arci 2027/2028 resolves to expiry 2028-09-30', () => {
    const res = resolveArciCard({
      possiede_tessera: true,
      anno_tessera_arci: '2027/2028',
      referenceDate: '2026-12-01'
    });
    expect(res.anno_tessera_arci).toBe('2027/2028');
    expect(res.data_scadenza_tessera).toBe('2028-09-30');
    expect(res.card_status).toBe('VALIDA');
  });

  test('arbitrary user expiry date is ignored and overwritten with YYYY-09-30', () => {
    const res = resolveArciCard({
      possiede_tessera: true,
      anno_tessera_arci: '2026/2027',
      data_scadenza_tessera: '2026-12-31',
      referenceDate: '2026-11-15'
    });
    expect(res.data_scadenza_tessera).toBe('2027-09-30');
    expect(res.data_scadenza_tessera).not.toBe('2026-12-31');
  });

  test('possiede_tessera false returns NESSUNA_TESSERA and null expiry', () => {
    const res = resolveArciCard({
      possiede_tessera: false,
      anno_tessera_arci: '2026/2027',
      referenceDate: '2026-11-15'
    });
    expect(res.possiede_tessera).toBe(false);
    expect(res.anno_tessera_arci).toBe('');
    expect(res.data_scadenza_tessera).toBeNull();
    expect(res.card_status).toBe('NESSUNA_TESSERA');
    expect(res.days_to_expiry).toBeNull();
  });

  test('computeCardStatus reports SCADUTA when past 30/09', () => {
    const status = computeCardStatus(true, '2025-09-30', '2026-10-01');
    expect(status.card_status).toBe('SCADUTA');
    expect(status.days_to_expiry).toBeLessThan(0);
  });
});
