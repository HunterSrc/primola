import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { ApiResponse } from '../models';

export type BoardTargetScope = 'ALL_STAFF' | 'OFFICE_ONLY' | 'SINGLE_USER' | 'SHIFT_DATE';
export type BoardWorkflowStatus = 'INFO' | 'DA_GESTIRE' | 'RISOLTO';
export type BoardFilter = 'ALL' | 'UNREAD' | 'DA_GESTIRE' | 'RISOLTO';

export interface BoardMessage {
  id: string;
  author_id?: string | null;
  author_name?: string | null;
  author_role?: string | null;
  target_scope: BoardTargetScope;
  target_user_id?: string | null;
  target_user_name?: string | null;
  target_shift_date?: string | null;
  title: string;
  body: string;
  workflow_status: BoardWorkflowStatus;
  is_read?: boolean;
  read_at?: string | null;
  resolved_by?: string | null;
  resolved_by_name?: string | null;
  resolved_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface BoardUnreadSummary {
  unread_count: number;
  da_gestire_count?: number;
}

export interface CreateBoardMessageRequest {
  target_scope: BoardTargetScope;
  target_user_id?: string | null;
  target_shift_date?: string | null;
  title: string;
  body: string;
  workflow_status?: BoardWorkflowStatus;
}

@Injectable({
  providedIn: 'root'
})
export class BoardService {
  private http = inject(HttpClient);
  private readonly baseUrl = '/api/board';

  readonly unreadCount = signal<number>(0);
  readonly daGestireCount = signal<number>(0);
  readonly unreadSummary = signal<BoardUnreadSummary>({ unread_count: 0, da_gestire_count: 0 });

  getMessages(filter?: BoardFilter): Observable<BoardMessage[]> {
    let params = new HttpParams();
    if (filter && filter !== 'ALL') {
      if (filter === 'UNREAD') {
        params = params.set('unreadOnly', 'true');
      } else {
        params = params.set('workflowStatus', filter);
      }
      params = params.set('filter', filter);
    }

    return this.http.get<ApiResponse<BoardMessage[]>>(this.baseUrl, { params }).pipe(
      map(res => {
        const data = (res as any)?.data ?? res;
        return Array.isArray(data) ? data : (data?.messages ?? []);
      })
    );
  }

  getUnreadSummary(): Observable<BoardUnreadSummary> {
    return this.http.get<ApiResponse<BoardUnreadSummary>>(`${this.baseUrl}/unread-summary`).pipe(
      map(res => {
        const data = (res as any)?.data ?? res;
        return {
          unread_count: Number(data?.unread_count ?? data?.unreadCount ?? 0),
          da_gestire_count: Number(data?.da_gestire_count ?? data?.daGestireCount ?? 0)
        };
      }),
      tap(summary => {
        this.unreadSummary.set(summary);
        this.unreadCount.set(summary.unread_count);
        this.daGestireCount.set(summary.da_gestire_count ?? 0);
      })
    );
  }

  createMessage(payload: CreateBoardMessageRequest): Observable<BoardMessage> {
    return this.http.post<ApiResponse<BoardMessage>>(this.baseUrl, payload).pipe(
      map(res => (res as any)?.data ?? (res as unknown as BoardMessage))
    );
  }

  markAsRead(id: string): Observable<BoardMessage> {
    return this.http.post<ApiResponse<BoardMessage>>(`${this.baseUrl}/${id}/read`, {}).pipe(
      map(res => (res as any)?.data ?? (res as unknown as BoardMessage)),
      tap(() => {
        const current = this.unreadCount();
        if (current > 0) {
          this.unreadCount.set(current - 1);
          this.unreadSummary.update(s => ({ ...s, unread_count: Math.max(0, s.unread_count - 1) }));
        }
      })
    );
  }

  updateStatus(id: string, workflow_status: BoardWorkflowStatus): Observable<BoardMessage> {
    return this.http.patch<ApiResponse<BoardMessage>>(`${this.baseUrl}/${id}/status`, { workflow_status }).pipe(
      map(res => (res as any)?.data ?? (res as unknown as BoardMessage))
    );
  }
}
