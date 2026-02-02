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
  inCash?: number;
  inSupply?: number;
  outCount?: number;
  outCash?: number;
  outSupply?: number;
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

export type WeeklyOrder = {
  order: string[];
  startedAt: string;
  signedBy: string;
};

export type LockdownState = {
  active: boolean;
  reason: string;
  createdAt: string;
  triggeredByShiftId?: string;
  triggeredByEmployeeId?: string;
  previousShiftId?: string;
  expectedCashIn?: number;
  actualCashIn?: number;
  expectedSupplyIn?: number;
  actualSupplyIn?: number;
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
  weeklyOrder?: WeeklyOrder | null;
  lockdown?: LockdownState | null;
};

export type Setter<T> = Dispatch<SetStateAction<T>>;
