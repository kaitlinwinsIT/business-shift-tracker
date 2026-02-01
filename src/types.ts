import { type Dispatch, type SetStateAction } from 'react';

export type Role = 'admin' | 'manager' | 'employee';

export type User = {
  id: string;
  name: string;
  role: Role;
  phone?: string;
  email?: string;
};

export type LedgerLine = {
  id: string;
  label: string;
  inCount?: number;
  outCount?: number;
  sold?: number;
  revenue?: number;
  note?: string;
};

export type Penalty = {
  id: string;
  shiftId: string;
  amount: number;
  reason: string;
  appliedBy: string;
  createdAt: string;
};

export type ShiftLedger = {
  id: string;
  employeeId: string;
  shiftDate: string; // ISO date
  startedAt: string; // ISO datetime
  endedAt?: string;
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  managerId?: string;
  managerNote?: string;
  lines: LedgerLine[];
  authorizations?: string;
  notes?: string;
  merchNotes?: string;
  penalty?: Penalty | null;
};

export type StockRequest = {
  id: string;
  shiftId?: string;
  employeeId: string;
  item: string;
  quantity: number;
  reason?: string;
  status: 'pending' | 'approved' | 'denied';
  managerId?: string;
  decidedAt?: string;
};

export type TradeRecord = {
  id: string;
  fromEmployeeId: string;
  toEmployeeId: string;
  amount: number;
  unit: string;
  status: 'pending' | 'approved' | 'denied';
  managerId?: string;
  signedAt?: string;
  note?: string;
};

export type BackendState = {
  shifts: ShiftLedger[];
  stockRequests: StockRequest[];
  trades: TradeRecord[];
};

export type Setter<T> = Dispatch<SetStateAction<T>>;
