import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { BoardComponent } from './board.component';
import { BoardService, BoardMessage } from '../../core/services/board.service';
import { AuthService } from '../../core/services/auth.service';
import { ApiService } from '../../core/services/api.service';

describe('BoardComponent', () => {
  let component: BoardComponent;
  let mockBoardService: any;
  let mockAuthService: any;
  let mockApiService: any;

  const sampleMessages: BoardMessage[] = [
    {
      id: 'm1',
      title: 'Avviso turno',
      body: 'Portare chiavi palestra',
      target_scope: 'ALL_STAFF',
      workflow_status: 'INFO',
      is_read: false,
      created_at: '2026-12-25T10:00:00Z'
    },
    {
      id: 'm2',
      title: 'Materiale mancante',
      body: 'Servono risme di carta',
      target_scope: 'OFFICE_ONLY',
      workflow_status: 'DA_GESTIRE',
      is_read: true,
      created_at: '2026-12-24T09:00:00Z'
    },
    {
      id: 'm3',
      title: 'Richiesta chiusa',
      body: 'Sistemato',
      target_scope: 'OFFICE_ONLY',
      workflow_status: 'RISOLTO',
      is_read: true,
      created_at: '2026-12-23T09:00:00Z'
    }
  ];

  beforeEach(() => {
    mockBoardService = {
      getMessages: vi.fn().mockReturnValue(of(sampleMessages)),
      getUnreadSummary: vi.fn().mockReturnValue(of({ unread_count: 1, da_gestire_count: 1 })),
      createMessage: vi.fn(),
      markAsRead: vi.fn(),
      updateStatus: vi.fn()
    };

    mockAuthService = {
      isAdmin: vi.fn().mockReturnValue(true),
      isOffice: vi.fn().mockReturnValue(false)
    };

    mockApiService = {
      getUsers: vi.fn().mockReturnValue(of([{ id: 'u1', email: 'doc@primola.it', first_name: 'Luca', last_name: 'Verdi' }]))
    };

    TestBed.configureTestingModule({
      providers: [
        BoardComponent,
        { provide: BoardService, useValue: mockBoardService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: ApiService, useValue: mockApiService }
      ]
    });

    component = TestBed.inject(BoardComponent);
  });

  it('should load messages and users on init for staff', () => {
    component.ngOnInit();

    expect(mockBoardService.getMessages).toHaveBeenCalled();
    expect(mockBoardService.getUnreadSummary).toHaveBeenCalled();
    expect(mockApiService.getUsers).toHaveBeenCalled();
    expect(component.messages()).toHaveLength(3);
    expect(component.unreadCount()).toBe(1);
    expect(component.daGestireCount()).toBe(1);
  });

  it('should filter messages by ALL, UNREAD, DA_GESTIRE, and RISOLTO', () => {
    component.messages.set(sampleMessages);

    component.setFilter('UNREAD');
    expect(component.filteredMessages().map(m => m.id)).toEqual(['m1']);

    component.setFilter('DA_GESTIRE');
    expect(component.filteredMessages().map(m => m.id)).toEqual(['m2']);

    component.setFilter('RISOLTO');
    expect(component.filteredMessages().map(m => m.id)).toEqual(['m3']);

    component.setFilter('ALL');
    expect(component.filteredMessages()).toHaveLength(3);
  });

  it('should submit TEACHER report with OFFICE_ONLY and DA_GESTIRE', () => {
    mockAuthService.isAdmin.mockReturnValue(false);
    mockAuthService.isOffice.mockReturnValue(false);
    component.ngOnInit();
    expect(mockApiService.getUsers).not.toHaveBeenCalled();

    const created: BoardMessage = {
      id: 'm4',
      title: 'Segnalazione',
      body: 'Proiettore guasto',
      target_scope: 'OFFICE_ONLY',
      workflow_status: 'DA_GESTIRE',
      is_read: true,
      created_at: '2026-12-25T11:00:00Z'
    };
    mockBoardService.createMessage.mockReturnValue(of(created));

    component.title = 'Segnalazione';
    component.body = 'Proiettore guasto';
    component.submitMessage();

    expect(mockBoardService.createMessage).toHaveBeenCalledWith({
      target_scope: 'OFFICE_ONLY',
      title: 'Segnalazione',
      body: 'Proiettore guasto',
      workflow_status: 'DA_GESTIRE'
    });
    expect(component.messages()[0].id).toBe('m4');
  });

  it('should validate SINGLE_USER and SHIFT_DATE targets for staff', () => {
    component.targetScope = 'SINGLE_USER';
    component.targetUserId = '';
    component.title = 'Titolo';
    component.body = 'Corpo';
    component.submitMessage();
    expect(component.formError()).toContain('utente');
    expect(mockBoardService.createMessage).not.toHaveBeenCalled();

    component.targetScope = 'SHIFT_DATE';
    component.targetShiftDate = '';
    component.submitMessage();
    expect(component.formError()).toContain('data');
    expect(mockBoardService.createMessage).not.toHaveBeenCalled();
  });

  it('should mark message as read and update workflow status', () => {
    component.messages.set(sampleMessages);
    mockBoardService.markAsRead.mockReturnValue(of({ ...sampleMessages[0], is_read: true }));

    component.markRead(sampleMessages[0]);
    expect(mockBoardService.markAsRead).toHaveBeenCalledWith('m1');
    expect(component.messages().find(m => m.id === 'm1')?.is_read).toBe(true);

    mockBoardService.updateStatus.mockReturnValue(of({ ...sampleMessages[1], workflow_status: 'RISOLTO' }));
    component.changeWorkflowStatus(sampleMessages[1], 'RISOLTO');
    expect(mockBoardService.updateStatus).toHaveBeenCalledWith('m2', 'RISOLTO');
    expect(component.messages().find(m => m.id === 'm2')?.workflow_status).toBe('RISOLTO');
  });

  it('should handle errors when loading or creating messages', () => {
    mockBoardService.getMessages.mockReturnValue(throwError(() => ({ error: { error: 'Errore rete' } })));
    component.loadMessages();
    expect(component.errorMessage()).toBe('Errore rete');

    mockBoardService.createMessage.mockReturnValue(throwError(() => ({})));
    component.title = 'Test';
    component.body = 'Corpo';
    component.submitMessage();
    expect(component.formError()).toBe('Errore durante la pubblicazione del messaggio.');
  });
});
