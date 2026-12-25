export interface AssignedTariff {
  id: string;
  student_id: number;
  year: number;
  month: number;
  package_id: string;
  package_name: string;
  package_code?: string | null;
  tariff_id: string;
  amount_paid: number;
  covered_days: number;
  is_paid?: boolean;
  paid_at?: string | null;
  payment_method?: string | null;
  receipt_reference?: string | null;
  assigned_at?: string;
  notes?: string | null;
}

export interface PreviousMonthPending {
  year: number;
  month: number;
  extra_days_count: number;
  extra_days_total: number;
  extra_paid: boolean;
  meals_count: number;
  meals_total: number;
  meals_paid: boolean;
  total_pending: number;
  has_pending: boolean;
}

export interface ArrearPeriod {
  year: number;
  month: number;
  extra_days: number;
  extra_residual: number;
  meals_count: number;
  meals_residual: number;
  total_residual: number;
}

export interface StudentArrears {
  unpaid_packages: AssignedTariff[];
  periods: ArrearPeriod[];
  total_arrears: number;
}

export interface StudentOpeningBalance {
  current_unpaid_packages_total: number;
  arrears_total: number;
  total_due: number;
}

export interface StudentMonthlyBilling {
  student_id: number;
  first_name: string;
  last_name: string;
  school?: string | null;
  assigned_packages: AssignedTariff[];
  tariffs?: AssignedTariff[];
  total_paid_packages: number;
  total_covered_days: number;
  days_present: number;
  extra_days_count: number;
  extra_days_unit_fee: number;
  extra_days_total: number;
  extra_paid: boolean;
  extra_paid_at?: string | null;
  meals_count: number;
  meal_unit_fee: number;
  meals_total: number;
  meals_paid: boolean;
  meals_paid_at?: string | null;
  payment_method?: string | null;
  total_due_month: number;
  notes?: string | null;
  package_alert_state?: 'OK' | 'OVER_PACKAGE' | 'NO_PACKAGE';
  arrears?: StudentArrears;
  opening_balance?: StudentOpeningBalance;
  previous_month_pending?: PreviousMonthPending | null;
  movements?: PaymentMovement[];
}

export interface MonthlyBillingSummary {
  year: number;
  month: number;
  unit_rates: {
    one_off_fee: number;
    meal_fee_student: number;
  };
  closures?: { id?: string; date: string; title: string; notes?: string | null }[];
  unconfirmed_days?: string[];
  totals: {
    total_students: number;
    total_packages_revenue: number;
    total_extra_pending: number;
    total_extra_collected: number;
    total_meals_pending: number;
    total_meals_collected: number;
    grand_total_potential: number;
  };
  students: StudentMonthlyBilling[];
}

export interface AssignPackagePayload {
  student_id: number;
  year: number;
  month: number;
  package_id: string;
  notes?: string | null;
}

export interface UpdateAssignedTariffPayload {
  notes?: string | null;
}

export interface SettlePayload {
  student_id: number;
  year: number;
  month: number;
  settle_extra?: boolean;
  settle_meals?: boolean;
  payment_method?: string | null;
  notes?: string | null;
}

export type PaymentAllocationType = 'PACKAGE' | 'EXTRA' | 'MEALS';

export interface PaymentAllocation {
  id: string;
  payment_id: string;
  allocation_type: PaymentAllocationType;
  tariff_id?: string | null;
  ref_year: number;
  ref_month: number;
  amount: number;
  created_at?: string;
}

export interface PaymentMovement {
  id: string;
  student_id: string | number;
  payment_date: string;
  payment_method: string;
  receipt_reference?: string | null;
  total_amount: number;
  notes?: string;
  created_by?: string | null;
  created_at?: string;
  allocations: PaymentAllocation[];
}

export interface CollectPaymentPeriod {
  year: number;
  month: number;
}

export interface CollectPaymentPayload {
  student_id: string | number;
  payment_date: string;
  payment_method: string;
  receipt_reference?: string | null;
  notes?: string;
  tariff_ids?: string[];
  extra_periods?: CollectPaymentPeriod[];
  meals_periods?: CollectPaymentPeriod[];
}
