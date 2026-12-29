const {
  buildStudentSummaryFilename,
  buildPdfSectionsModel,
  buildStudentSummaryPdfBuffer
} = require('../../src/utils/studentSummaryPdf');

const baseSummary = {
  period: { year: 2026, month: 12, from: '2026-12-01', to: '2026-12-31' },
  student: {
    id: 'stu-1',
    first_name: 'Mariò',
    last_name: 'Rossi De Luca',
    school: 'Scuola Primaria Verdi',
    main_tutor: { full_name: 'Anna Bianchi', phone: '3331234567', email: 'anna@example.com' }
  },
  metrics: {
    paid_covered_days: 4,
    unpaid_covered_days: 4,
    total_covered_days: 8,
    days_present: 9,
    extra_days_count: 1,
    days_absent: 1,
    meals_count: 5,
    meals_paid_count: 2,
    meals_paid: false
  },
  financials: {
    packages_total: 120,
    packages_paid_total: 60,
    packages_unpaid_total: 60,
    extra_days_total: 15,
    extra_allocated: 0,
    extra_residual: 15,
    extra_paid: false,
    meals_total: 27.5,
    meals_allocated: 11,
    meals_residual: 16.5,
    arrears_total: 10,
    opening_balance_total: 70,
    total_due_month: 162.5
  },
  assigned_packages: [
    { id: 'p1', package_name: '1 giorno/settimana', covered_days: 4, amount_paid: 60, is_paid: true, paid_at: '2026-12-02' },
    { id: 'p2', package_name: '1 giorno/settimana', covered_days: 4, amount_paid: 60, is_paid: false, paid_at: null }
  ],
  payments: [
    { id: 'pay-1', payment_date: '2026-12-02', total_amount: 60, payment_method: 'BONIFICO', receipt_reference: 'CRO-123' }
  ],
  daily_attendances: [
    { date: '2026-12-01', status: 'PRESENT', is_present: true, canteen_used: true, notes: 'Uscita anticipata' },
    { date: '2026-12-03', status: 'ABSENT', is_present: false, canteen_used: false, notes: 'Influenza' }
  ]
};

describe('studentSummaryPdf', () => {
  test('buildStudentSummaryFilename slugifies accented names and pads month', () => {
    const filename = buildStudentSummaryFilename(baseSummary);
    expect(filename).toBe('riepilogo-doposcuola-rossi-de-luca-mario-2026-12.pdf');
  });

  test('buildPdfSectionsModel omits financials and empty notes when disabled', () => {
    const model = buildPdfSectionsModel(baseSummary, { includeAmounts: false, familyNotes: '   ' });
    expect(model.includeAmounts).toBe(false);
    expect(model.financials).toBeNull();
    expect(model.assignedPackages).toEqual([]);
    expect(model.payments).toEqual([]);
    expect(model.familyNotes).toBeNull();
  });

  test('buildStudentSummaryPdfBuffer generates valid PDF with amounts and notes', async () => {
    const buf = await buildStudentSummaryPdfBuffer(baseSummary, {
      includeAmounts: true,
      familyNotes: 'Si prega di saldare il residuo entro il 10 del mese successivo.'
    });
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(500);
    expect(buf.slice(0, 5).toString('utf8')).toBe('%PDF-');
  });

  test('buildStudentSummaryPdfBuffer handles empty student data without amounts', async () => {
    const emptySummary = {
      ...baseSummary,
      metrics: {
        paid_covered_days: 0,
        unpaid_covered_days: 0,
        total_covered_days: 0,
        days_present: 0,
        extra_days_count: 0,
        days_absent: 0,
        meals_count: 0,
        meals_paid_count: 0,
        meals_paid: false
      },
      assigned_packages: [],
      payments: [],
      daily_attendances: []
    };
    const buf = await buildStudentSummaryPdfBuffer(emptySummary, {
      includeAmounts: false,
      familyNotes: ''
    });
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.slice(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
