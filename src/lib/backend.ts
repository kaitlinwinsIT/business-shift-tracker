import 'react-native-url-polyfill/auto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { v4 as uuidv4 } from 'uuid';
import { BackendState, ShiftLedger, StockRequest, TradeRecord, Penalty, WeeklyOrder, LockdownState } from '../types';
import { getEmptyState, loadState, saveState } from './localStore';

// Simple abstraction so the UI can work offline; it will use Supabase when env is set.
export type Backend = {
  state: BackendState;
  refresh(): Promise<BackendState>;
  upsertShift(shift: ShiftLedger): Promise<void>;
  updateShiftStatus(id: string, status: ShiftLedger['status'], managerNote?: string, managerId?: string): Promise<void>;
  upsertStockRequest(req: StockRequest): Promise<void>;
  updateStockRequest(id: string, status: StockRequest['status'], managerId?: string): Promise<void>;
  upsertTrade(trade: TradeRecord): Promise<void>;
  updateTrade(id: string, status: TradeRecord['status'], managerId?: string): Promise<void>;
  addPenalty(penalty: Penalty): Promise<void>;
  startWeeklyCycle(order: string[], signedBy: string, startedAt?: string): Promise<void>;
  setLockdown(lockdown: LockdownState | null): Promise<void>;
  sendManagerCode(code: string, phone?: string): Promise<boolean>;
};

function supabaseAvailable() {
  return !!process.env.EXPO_PUBLIC_SUPABASE_URL && !!process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
}

function createSupabaseClient(): SupabaseClient | null {
  if (!supabaseAvailable()) return null;
  return createClient(
    process.env.EXPO_PUBLIC_SUPABASE_URL as string,
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function createBackend(): Promise<Backend> {
  const supabase = createSupabaseClient();
  if (!supabase) {
    const state = await loadState();
    return createLocalBackend(state);
  }
  try {
    // You can extend here with Supabase table calls; for now fallback to local so the app works immediately.
    const state = await loadState();
    return createLocalBackend(state, supabase);
  } catch (err) {
    console.warn('Supabase unavailable, using local store', err);
    const state = await loadState();
    return createLocalBackend(state);
  }
}

function createLocalBackend(initialState: BackendState, supabase?: SupabaseClient | null): Backend {
  let state = initialState ?? getEmptyState();

  const persist = async () => saveState(state);

  const refresh = async () => {
    state = await loadState();
    return state;
  };

  const upsertShift = async (shift: ShiftLedger) => {
    const exists = state.shifts.findIndex((s) => s.id === shift.id);
    if (exists >= 0) {
      state.shifts[exists] = shift;
    } else {
      state.shifts.unshift(shift);
    }
    await persist();
    // TODO: Push to Supabase if configured
    return;
  };

  const updateShiftStatus = async (id: string, status: ShiftLedger['status'], managerNote?: string, managerId?: string) => {
    state.shifts = state.shifts.map((s) => (s.id === id ? { ...s, status, managerNote, managerId } : s));
    await persist();
  };

  const upsertStockRequest = async (req: StockRequest) => {
    const idx = state.stockRequests.findIndex((r) => r.id === req.id);
    if (idx >= 0) state.stockRequests[idx] = req; else state.stockRequests.unshift(req);
    await persist();
  };

  const updateStockRequest = async (id: string, status: StockRequest['status'], managerId?: string) => {
    state.stockRequests = state.stockRequests.map((r) => (r.id === id ? { ...r, status, managerId, decidedAt: new Date().toISOString() } : r));
    await persist();
  };

  const upsertTrade = async (trade: TradeRecord) => {
    const idx = state.trades.findIndex((t) => t.id === trade.id);
    if (idx >= 0) state.trades[idx] = trade; else state.trades.unshift(trade);
    await persist();
  };

  const updateTrade = async (id: string, status: TradeRecord['status'], managerId?: string) => {
    state.trades = state.trades.map((t) => (t.id === id ? { ...t, status, managerId, signedAt: new Date().toISOString() } : t));
    await persist();
  };

  const addPenalty = async (penalty: Penalty) => {
    const shiftIdx = state.shifts.findIndex((s) => s.id === penalty.shiftId);
    if (shiftIdx >= 0) {
      state.shifts[shiftIdx] = { ...state.shifts[shiftIdx], penalty };
    }
    await persist();
  };

  const startWeeklyCycle = async (order: string[], signedBy: string, startedAt?: string) => {
    const week: WeeklyOrder = {
      order,
      signedBy,
      startedAt: startedAt ?? new Date().toISOString(),
    };
    state.weeklyOrder = week;
    state.lockdown = null;
    await persist();
  };

  const setLockdown = async (lockdown: LockdownState | null) => {
    state.lockdown = lockdown;
    await persist();
  };

  const sendManagerCode = async (code: string, phone?: string) => {
    const phoneNumber = phone || process.env.MANAGER_PHONE;
    const webhook = process.env.EXPO_PUBLIC_NOTIFY_URL;
    if (webhook) {
      try {
        await fetch(webhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, phone: phoneNumber }),
        });
        return true;
      } catch (err) {
        console.warn('Notify webhook failed', err);
        return false;
      }
    }
    console.log(`[notify] Manager code ${code} -> ${phoneNumber ?? 'no phone set'}`);
    return false;
  };

  return {
    get state() {
      return state;
    },
    refresh,
    upsertShift,
    updateShiftStatus,
    upsertStockRequest,
    updateStockRequest,
    upsertTrade,
    updateTrade,
    addPenalty,
    startWeeklyCycle,
    setLockdown,
    sendManagerCode,
  };
}

export function newId() {
  return uuidv4();
}
