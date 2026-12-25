import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { PaymentsDashboardComponent } from './payments-dashboard.component';
import { ApiService } from '../../core/services/api.service';

describe('PaymentsDashboardComponent', () => {
  let component: PaymentsDashboardComponent;
  let mockApi: any;

  const sampleSummary: any = {
    year: 2026,
    month: 11,
    students: [
      {
        student_id: 's1',
        first_name: 'Giulia',
        last_name: 'Neri',
        school: 'Manzoni',
        extra_days_count: 2,
        extra_days_total: 20,
        extra_paid: false,
        meals_count: 3,
        meals_total: 15,
        meals_paid: false,
        payment_method: 'Contanti',
        notes: 'Nota',
        previous_month_pending: {
          year: 2026,
          month: 10,
          extra_days_count: 1,
          extra_days_total: 10,
          extra_paid: false,
          meals_count: 0,
          meals_total: 0,
          meals_paid: true
        }
      },
      {
        student_id: 's2',
        first_name: 'Marco',
        last_name: 'Bianchi',
        school: 'Pascoli',
        extra_days_count: 0,
        extra_days_total: 0,
        extra_paid: true,
        meals_count: 0,
        meals_total: 0,
        meals_paid: true
      }
    ]
  };

  beforeEach(() => {
    mockApi = {
      getAfterschoolPackages: vi.fn().mockReturnValue(
        of([
          { id: 'pkg1', name: 'Base', is_active: true },
          { id: 'pkg2', name: 'Old', is_active: false }
        ])
      ),
      getMonthlyBilling: vi.fn().mockReturnValue(of(sampleSummary)),
      assignTariffToStudent: vi.fn(),
      removeStudentTariff: vi.fn(),
      settleMonthlyPayments: vi.fn(),
      collectPayment: vi.fn(),
      deletePaymentMovement: vi.fn()
    };

    TestBed.configureTestingModule({
      providers: [
        PaymentsDashboardComponent,
        { provide: ApiService, useValue: mockApi }
      ]
    });

    component = TestBed.inject(PaymentsDashboardComponent);
  });

  it('should load active packages and billing on init', () => {
    component.ngOnInit();

    expect(component.availablePackages()).toEqual([{ id: 'pkg1', name: 'Base', is_active: true }]);
    expect(component.billingData()).toEqual(sampleSummary);
    expect(component.isLoading()).toBe(false);
  });

  it('should handle errors when loading packages and billing', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockApi.getAfterschoolPackages.mockReturnValue(throwError(() => new Error('fail')));
    mockApi.getMonthlyBilling.mockReturnValue(throwError(() => ({ error: { error: 'DB error' } })));

    component.ngOnInit();

    expect(consoleSpy).toHaveBeenCalled();
    expect(component.alertType()).toBe('error');
    expect(component.alertMessage()).toBe('DB error');
    expect(component.isLoading()).toBe(false);
    consoleSpy.mockRestore();
  });

  it('should navigate months and years correctly', () => {
    component.selectedYear = 2026;
    component.selectedMonth = 1;
    component.previousMonth();
    expect(component.selectedYear).toBe(2025);
    expect(component.selectedMonth).toBe(12);

    component.nextMonth();
    expect(component.selectedYear).toBe(2026);
    expect(component.selectedMonth).toBe(1);

    component.nextMonth();
    expect(component.selectedMonth).toBe(2);

    component.previousMonth();
    expect(component.selectedMonth).toBe(1);

    expect(component.getMonthName(1)).toBe('Gennaio');
    expect(component.getMonthName(99)).toBe('');
  });

  it('should filter students by name or school', () => {
    component.billingData.set(sampleSummary);
    expect(component.filteredStudents()).toHaveLength(2);

    component.searchQuery = 'pascoli';
    expect(component.filteredStudents().map(s => s.student_id)).toEqual(['s2']);

    component.searchQuery = 'giulia';
    expect(component.filteredStudents().map(s => s.student_id)).toEqual(['s1']);
  });

  it('should assign and remove packages', () => {
    const stu = sampleSummary.students[0];
    component.openAssignModal(stu);
    expect(component.showAssignModal()).toBe(true);

    // No package selected -> no API call
    component.submitAssignPackage();
    expect(mockApi.assignTariffToStudent).not.toHaveBeenCalled();

    component.selectedPackageId = 'pkg1';
    component.assignNotes = '  test  ';
    mockApi.assignTariffToStudent.mockReturnValue(of({}));
    component.submitAssignPackage();

    expect(mockApi.assignTariffToStudent).toHaveBeenCalledWith(
      expect.objectContaining({ student_id: 's1', package_id: 'pkg1', notes: 'test' })
    );
    expect(component.showAssignModal()).toBe(false);
    expect(component.alertType()).toBe('success');

    mockApi.assignTariffToStudent.mockReturnValue(throwError(() => ({})));
    component.openAssignModal(stu);
    component.selectedPackageId = 'pkg1';
    component.submitAssignPackage();
    expect(component.alertType()).toBe('error');

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    component.removePackage('a1');
    expect(mockApi.removeStudentTariff).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    mockApi.removeStudentTariff.mockReturnValue(of({}));
    component.removePackage('a1');
    expect(mockApi.removeStudentTariff).toHaveBeenCalledWith('a1');

    mockApi.removeStudentTariff.mockReturnValue(throwError(() => ({})));
    component.removePackage('a1');
    expect(component.alertType()).toBe('error');
    confirmSpy.mockRestore();
  });

  it('should clear alert after timeout', () => {
    vi.useFakeTimers();
    component.showAlert('Test', 'success');
    expect(component.alertMessage()).toBe('Test');
    vi.advanceTimersByTime(4000);
    expect(component.alertMessage()).toBeNull();
    vi.useRealTimers();
  });

  it('should open unified collect modal with Saldo Inizio Mese, toggle items, validate date/method, send receipt_reference and storno movements', () => {
    const stuWithArrears: any = {
      student_id: 's1',
      first_name: 'Giulia',
      last_name: 'Neri',
      assigned_packages: [
        { id: 't-cur-unpaid', tariff_id: 't-cur-unpaid', package_name: 'Base', amount_paid: 80, is_paid: false, year: 2026, month: 11 },
        { id: 't-cur-paid', tariff_id: 't-cur-paid', package_name: 'Extra', amount_paid: 40, is_paid: true, year: 2026, month: 11 }
      ],
      extra_days_count: 2,
      extra_days_total: 20,
      extra_paid: false,
      meals_count: 3,
      meals_total: 15,
      meals_paid: false,
      arrears: {
        unpaid_packages: [
          { id: 't-prev-unpaid', package_name: 'Base Ott', amount_paid: 80, year: 2026, month: 10 }
        ],
        periods: [
          { year: 2026, month: 10, extra_days: 1, extra_residual: 10, meals_count: 2, meals_residual: 10, total_residual: 20 }
        ],
        total_arrears: 100
      },
      opening_balance: {
        current_unpaid_packages_total: 80,
        arrears_total: 100,
        total_due: 180
      },
      movements: [
        { id: 'mov-1', payment_date: '2026-10-05', payment_method: 'BONIFICO', receipt_reference: 'RIC-01', total_amount: 40, allocations: [] }
      ]
    };

    component.selectedYear = 2026;
    component.selectedMonth = 11;
    component.openCollectModal(stuWithArrears);

    expect(component.showCollectModal()).toBe(true);
    expect(component.getOpeningBalanceTotal(stuWithArrears)).toBe(180);
    // Unpaid tariffs (current + prior) and arrears periods pre-selected
    expect(component.isTariffSelected('t-cur-unpaid')).toBe(true);
    expect(component.isTariffSelected('t-prev-unpaid')).toBe(true);
    expect(component.isTariffSelected('t-cur-paid')).toBe(false);
    expect(component.isExtraPeriodSelected(2026, 10)).toBe(true);
    expect(component.isMealsPeriodSelected(2026, 10)).toBe(true);
    expect(component.getPackageStatusLabel({ is_paid: false } as any)).toBe('Da incassare');
    expect(component.getPackageStatusLabel({ is_paid: true } as any)).toBe('Incassato');

    // Toggle off one item for partial collection
    component.toggleTariffSelection('t-prev-unpaid');
    expect(component.isTariffSelected('t-prev-unpaid')).toBe(false);

    // Requires payment_date & payment_method in ('CONTANTI'|'POS'|'BONIFICO')
    component.collectPaymentDate = '';
    component.submitCollectPayment();
    expect(mockApi.collectPayment).not.toHaveBeenCalled();

    component.collectPaymentDate = '2026-11-05';
    component.collectPaymentMethod = 'POS';
    component.collectReceiptReference = 'POS-9988';
    mockApi.collectPayment.mockReturnValue(of({ id: 'mov-2', total_amount: 135 }));

    component.submitCollectPayment();

    expect(mockApi.collectPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        student_id: 's1',
        payment_date: '2026-11-05',
        payment_method: 'POS',
        receipt_reference: 'POS-9988',
        tariff_ids: ['t-cur-unpaid']
      })
    );
    expect(component.showCollectModal()).toBe(false);

    // Storno movement closes collect modal to avoid stale modal state
    component.openCollectModal(stuWithArrears);
    expect(component.showCollectModal()).toBe(true);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    mockApi.deletePaymentMovement.mockReturnValue(of({ success: true }));
    component.stornoMovement('mov-1');
    expect(mockApi.deletePaymentMovement).toHaveBeenCalledWith('mov-1');
    expect(component.showCollectModal()).toBe(false);
    confirmSpy.mockRestore();
  });

  it('should use pkg.id (never pkg.tariff_id), preselect only Opening Balance items, and show paid_at & unconfirmed_days banner', () => {
    const stu: any = {
      student_id: 's-pkg',
      first_name: 'Luca',
      last_name: 'Bianchi',
      assigned_packages: [
        { id: 'smt-1', tariff_id: 'catalog-tariff-99', package_name: 'Base', amount_paid: 80, is_paid: false, year: 2026, month: 11 },
        { id: 'smt-2', tariff_id: 'catalog-tariff-88', package_name: 'Extra', amount_paid: 40, is_paid: true, paid_at: '2026-11-02', year: 2026, month: 11 }
      ],
      extra_days_count: 1,
      extra_days_total: 10,
      extra_paid: false,
      meals_count: 2,
      meals_total: 12,
      meals_paid: false,
      arrears: {
        unpaid_packages: [],
        periods: [{ year: 2026, month: 10, extra_days: 1, extra_residual: 10, meals_count: 0, meals_residual: 0, total_residual: 10 }],
        total_arrears: 10
      }
    };

    mockApi.getMonthlyBilling.mockReturnValue(of({
      year: 2026,
      month: 11,
      unit_rates: { one_off_fee: 10, meal_fee_student: 6 },
      unconfirmed_days: ['2026-11-03', '2026-11-04'],
      totals: {
        total_students: 1,
        total_packages_revenue: 120,
        total_extra_pending: 10,
        total_extra_collected: 0,
        total_meals_pending: 12,
        total_meals_collected: 0,
        grand_total_potential: 142
      },
      students: [stu]
    }));

    const fixture = TestBed.createComponent(PaymentsDashboardComponent);
    const comp = fixture.componentInstance;
    comp.selectedYear = 2026;
    comp.selectedMonth = 11;
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('2026-11-03');
    expect(fixture.nativeElement.textContent).toContain('2026-11-02');

    comp.openCollectModal(stu);
    expect(comp.isTariffSelected('smt-1')).toBe(true);
    expect(comp.isTariffSelected('catalog-tariff-99')).toBe(false);
    // Arrears preselected, current month extra/meals NOT preselected
    expect(comp.isExtraPeriodSelected(2026, 10)).toBe(true);
    expect(comp.isExtraPeriodSelected(2026, 11)).toBe(false);
    expect(comp.isMealsPeriodSelected(2026, 11)).toBe(false);
    expect(comp.getCollectionSelectedTotal()).toBe(90);
  });
});
