import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AuditLogsComponent } from './audit-logs.component';
import { AuditService, AuditLogEntry } from '../../core/services/audit.service';

describe('AuditLogsComponent', () => {
  let component: AuditLogsComponent;
  let mockAuditService: any;

  const sampleLogs: AuditLogEntry[] = [
    {
      id: 'a1',
      actor_name: 'Mario Rossi',
      actor_role: 'ADMIN',
      entity_type: 'PAYMENT',
      entity_id: 'p1',
      action: 'CREATE',
      summary: 'Registrato pagamento € 50',
      details: { amount: 50, method: 'POS' },
      created_at: '2026-12-25T10:00:00Z'
    },
    {
      id: 'a2',
      actor_name: 'Segreteria',
      actor_role: 'OFFICE',
      entity_type: 'ATTENDANCE',
      action: 'UPDATE',
      summary: 'Aggiornata presenza',
      details: {},
      created_at: '2026-12-25T09:00:00Z'
    }
  ];

  beforeEach(() => {
    mockAuditService = {
      getAuditLogs: vi.fn().mockReturnValue(of(sampleLogs))
    };

    TestBed.configureTestingModule({
      providers: [
        AuditLogsComponent,
        { provide: AuditService, useValue: mockAuditService }
      ]
    });

    component = TestBed.inject(AuditLogsComponent);
  });

  it('should load audit logs on init', () => {
    component.ngOnInit();

    expect(mockAuditService.getAuditLogs).toHaveBeenCalledWith({
      entityType: 'ALL',
      startDate: undefined,
      endDate: undefined
    });
    expect(component.logs()).toHaveLength(2);
    expect(component.loading()).toBe(false);
  });

  it('should pass entityType and date range filters to AuditService', () => {
    component.entityType = 'PAYMENT';
    component.startDate = '2026-12-01';
    component.endDate = '2026-12-31';
    component.loadLogs();

    expect(mockAuditService.getAuditLogs).toHaveBeenCalledWith({
      entityType: 'PAYMENT',
      startDate: '2026-12-01',
      endDate: '2026-12-31'
    });
  });

  it('should toggle expandable details and detect empty details', () => {
    expect(component.hasDetails(sampleLogs[0])).toBe(true);
    expect(component.hasDetails(sampleLogs[1])).toBe(false);
    expect(component.isExpanded('a1')).toBe(false);

    component.toggleExpand('a1');
    expect(component.isExpanded('a1')).toBe(true);

    component.toggleExpand('a1');
    expect(component.isExpanded('a1')).toBe(false);
    expect(component.formatDetails(sampleLogs[0].details)).toContain('"amount": 50');
  });

  it('should handle error when loading audit logs fails', () => {
    mockAuditService.getAuditLogs.mockReturnValue(throwError(() => ({ error: { error: 'Accesso negato' } })));
    component.loadLogs();
    expect(component.loading()).toBe(false);
    expect(component.errorMessage()).toBe('Accesso negato');
  });
});
