import 'react-native-get-random-values';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Pressable,
  ActivityIndicator,
} from 'react-native';

import { defaultUsers } from './src/data/mockData';
import { createBackend, newId } from './src/lib/backend';
import {
  BackendState,
  LedgerLine,
  ShiftLedger,
  StockRequest,
  TradeRecord,
  User,
} from './src/types';

const tabs = ['shift', 'stock', 'trades', 'approvals', 'summary'] as const;
type Tab = (typeof tabs)[number];

const ledgerTemplate: LedgerLine[] = [
  { id: newId(), label: 'Currency (main)', inCount: 0, inCash: 0, inSupply: 0, outCount: 0, outCash: 0, outSupply: 0 },
  { id: newId(), label: 'Trade A', inCount: 0, inCash: 0, inSupply: 0, outCount: 0, outCash: 0, outSupply: 0 },
  { id: newId(), label: 'Trade B', inCount: 0, inCash: 0, inSupply: 0, outCount: 0, outCash: 0, outSupply: 0 },
];

const nowIso = () => new Date().toISOString();

export default function App() {
  const [backend, setBackend] = useState<Awaited<ReturnType<typeof createBackend>> | null>(null);
  const [state, setState] = useState<BackendState>({
    shifts: [],
    stockRequests: [],
    trades: [],
    weeklyOrder: null,
    lockdown: null,
  });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('shift');
  const [currentUser, setCurrentUser] = useState<User>(defaultUsers[2]); // default to first employee
  const [lastCodeMsg, setLastCodeMsg] = useState<string>('');
  const [weeklyOrderDraft, setWeeklyOrderDraft] = useState<string[]>([]);
  const orderInitRef = useRef(false);

  // Shift form
  const [lines, setLines] = useState<LedgerLine[]>(ledgerTemplate);
  const [notes, setNotes] = useState('');
  const [authorizations, setAuthorizations] = useState('');
  const [merchNotes, setMerchNotes] = useState('');

  // Stock request form
  const [stockItem, setStockItem] = useState('');
  const [stockQty, setStockQty] = useState('0');
  const [stockReason, setStockReason] = useState('');

  // Trade form
  const [tradeTo, setTradeTo] = useState<User | null>(null);
  const [tradeAmount, setTradeAmount] = useState('0');
  const [tradeUnit, setTradeUnit] = useState('units');
  const [tradeNote, setTradeNote] = useState('');

  // Penalty
  const [penaltyAmount, setPenaltyAmount] = useState('0');
  const [penaltyReason, setPenaltyReason] = useState('');

  // Load backend & state
  useEffect(() => {
    createBackend().then(async (b) => {
      setBackend(b);
      const st = await b.refresh();
      setState(st);
      setLoading(false);
    });
  }, []);

  // Send transparency code to manager when admin signs in
  useEffect(() => {
    if (!backend) return;
    if (currentUser.role === 'admin') {
      const code = Math.floor(100000 + Math.random() * 900000).toString();
      backend.sendManagerCode(code, defaultUsers.find((u) => u.role === 'manager')?.phone).then((ok) => {
        setLastCodeMsg(ok ? `Sent code ${code} to Chantelle` : `Generated code ${code} (set MANAGER_PHONE to auto-send)`);
      });
    } else {
      setLastCodeMsg('');
    }
  }, [currentUser, backend]);

  useEffect(() => {
    if (state.weeklyOrder?.order?.length) {
      setWeeklyOrderDraft(state.weeklyOrder.order);
      orderInitRef.current = true;
      return;
    }
    if (!orderInitRef.current && employees.length) {
      setWeeklyOrderDraft(employees.map((u) => u.id));
      orderInitRef.current = true;
    }
  }, [state.weeklyOrder?.order, employees.length]);

  const manager = useMemo(() => defaultUsers.find((u) => u.role === 'manager')!, []);
  const employees = useMemo(() => defaultUsers.filter((u) => u.role === 'employee'), []);

  const handleAddLine = () => {
    setLines((prev) => [
      ...prev,
      { id: newId(), label: 'New line', inCount: 0, inCash: 0, inSupply: 0, outCount: 0, outCash: 0, outSupply: 0 },
    ]);
  };

  const updateLine = (id: string, patch: Partial<LedgerLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const addToWeeklyOrder = (id: string) => {
    setWeeklyOrderDraft((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const removeFromWeeklyOrder = (id: string) => {
    setWeeklyOrderDraft((prev) => prev.filter((entry) => entry !== id));
  };

  const useDefaultWeeklyOrder = () => {
    setWeeklyOrderDraft(employees.map((u) => u.id));
  };

  const sumInCash = (rows: LedgerLine[]) =>
    rows.reduce((sum, line) => sum + (Number(line.inCash) || 0), 0);

  const sumOutCash = (rows: LedgerLine[]) =>
    rows.reduce((sum, line) => sum + (Number(line.outCash) || 0), 0);

  const sumInSupply = (rows: LedgerLine[]) =>
    rows.reduce((sum, line) => sum + (Number(line.inSupply) || 0), 0);

  const sumOutSupply = (rows: LedgerLine[]) =>
    rows.reduce((sum, line) => sum + (Number(line.outSupply) || 0), 0);

  const findCashSupplyMismatch = (currentEmployeeId: string, currentInCash: number, currentInSupply: number) => {
    const weeklyOrder = state.weeklyOrder;
    if (!weeklyOrder?.order?.length) return null;
    const idx = weeklyOrder.order.indexOf(currentEmployeeId);
    if (idx < 0) return null;
    const prevEmployeeId = idx === 0 ? weeklyOrder.order[weeklyOrder.order.length - 1] : weeklyOrder.order[idx - 1];
    const prevShifts = state.shifts
      .filter((s) => s.employeeId === prevEmployeeId)
      .filter((s) => !weeklyOrder.startedAt || s.startedAt >= weeklyOrder.startedAt)
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
    if (!prevShifts.length) return null;
    const prevShift = prevShifts[0];
    const prevOutCash = sumOutCash(prevShift.lines);
    const prevOutSupply = sumOutSupply(prevShift.lines);
    const cashMatches = Math.abs(prevOutCash - currentInCash) <= 0.01;
    const supplyMatches = Math.abs(prevOutSupply - currentInSupply) <= 0.01;
    if (cashMatches && supplyMatches) return null;
    const prevName = idToName(prevEmployeeId);
    const currentName = idToName(currentEmployeeId);
    const reasons: string[] = [];
    if (!cashMatches) {
      reasons.push(`Cash mismatch — ${prevName} OUT $$ ${prevOutCash} ≠ ${currentName} IN $$ ${currentInCash}`);
    }
    if (!supplyMatches) {
      reasons.push(`Supply mismatch — ${prevName} OUT SUPPLY ${prevOutSupply} ≠ ${currentName} IN SUPPLY ${currentInSupply}`);
    }
    return {
      reason: reasons.join(' • '),
      previousShiftId: prevShift.id,
      expectedCashIn: prevOutCash,
      actualCashIn: currentInCash,
      expectedSupplyIn: prevOutSupply,
      actualSupplyIn: currentInSupply,
      previousEmployeeId: prevEmployeeId,
    };
  };

  const startWeeklyCycle = async () => {
    if (!backend || currentUser.id !== manager.id) return;
    if (!weeklyOrderDraft.length) return;
    setLoading(true);
    await backend.startWeeklyCycle(weeklyOrderDraft, currentUser.id, nowIso());
    const st = await backend.refresh();
    setState(st);
    setLoading(false);
  };

  const submitShift = async () => {
    if (!backend || state.lockdown?.active) return;
    setLoading(true);
    const currentInCash = sumInCash(lines);
    const currentInSupply = sumInSupply(lines);
    const mismatch = findCashSupplyMismatch(currentUser.id, currentInCash, currentInSupply);
    const shift: ShiftLedger = {
      id: newId(),
      employeeId: currentUser.id,
      shiftDate: nowIso().slice(0, 10),
      startedAt: nowIso(),
      status: 'submitted',
      managerId: manager.id,
      lines,
      notes,
      authorizations,
      merchNotes,
      managerNote: mismatch?.reason,
    };
    await backend.upsertShift(shift);
    if (mismatch) {
      await backend.setLockdown({
        active: true,
        reason: mismatch.reason,
        createdAt: nowIso(),
        triggeredByShiftId: shift.id,
        triggeredByEmployeeId: currentUser.id,
        previousShiftId: mismatch.previousShiftId,
        expectedCashIn: mismatch.expectedCashIn,
        actualCashIn: mismatch.actualCashIn,
        expectedSupplyIn: mismatch.expectedSupplyIn,
        actualSupplyIn: mismatch.actualSupplyIn,
      });
    }
    const st = await backend.refresh();
    setState(st);
    setLines(ledgerTemplate.map((l) => ({ ...l, id: newId() })));
    setNotes('');
    setAuthorizations('');
    setMerchNotes('');
    setLoading(false);
    setActiveTab('approvals');
  };

  const submitStockRequest = async () => {
    if (!backend || state.lockdown?.active || !stockItem.trim()) return;
    setLoading(true);
    const req: StockRequest = {
      id: newId(),
      employeeId: currentUser.id,
      item: stockItem.trim(),
      quantity: Number(stockQty) || 0,
      reason: stockReason,
      status: 'pending',
    };
    await backend.upsertStockRequest(req);
    const st = await backend.refresh();
    setState(st);
    setStockItem('');
    setStockQty('0');
    setStockReason('');
    setLoading(false);
    setActiveTab('approvals');
  };

  const submitTrade = async () => {
    if (!backend || state.lockdown?.active || !tradeTo || !tradeUnit) return;
    setLoading(true);
    const trade: TradeRecord = {
      id: newId(),
      fromEmployeeId: currentUser.id,
      toEmployeeId: tradeTo.id,
      amount: Number(tradeAmount) || 0,
      unit: tradeUnit,
      status: 'pending',
      note: tradeNote,
    };
    await backend.upsertTrade(trade);
    const st = await backend.refresh();
    setState(st);
    setTradeTo(null);
    setTradeAmount('0');
    setTradeNote('');
    setLoading(false);
    setActiveTab('approvals');
  };

  const handleApproval = async (type: 'shift' | 'stock' | 'trade', id: string, approve: boolean) => {
    if (!backend || state.lockdown?.active) return;
    setLoading(true);
    if (type === 'shift') await backend.updateShiftStatus(id, approve ? 'approved' : 'rejected', approve ? 'OK' : 'Denied', manager.id);
    if (type === 'stock') await backend.updateStockRequest(id, approve ? 'approved' : 'denied', manager.id);
    if (type === 'trade') await backend.updateTrade(id, approve ? 'approved' : 'denied', manager.id);
    const st = await backend.refresh();
    setState(st);
    setLoading(false);
  };

  const applyPenalty = async (shiftId: string) => {
    if (!backend || state.lockdown?.active) return;
    const amount = Number(penaltyAmount) || 0;
    if (!amount) return;
    setLoading(true);
    await backend.addPenalty({
      id: newId(),
      shiftId,
      amount,
      reason: penaltyReason || 'Penalty applied',
      appliedBy: manager.id,
      createdAt: nowIso(),
    });
    const st = await backend.refresh();
    setState(st);
    setPenaltyAmount('0');
    setPenaltyReason('');
    setLoading(false);
  };

  const lockdownActive = !!state.lockdown?.active;
  const previousShift = state.lockdown?.previousShiftId
    ? state.shifts.find((s) => s.id === state.lockdown!.previousShiftId)
    : null;
  const pendingShifts = state.shifts.filter((s) => s.status === 'submitted');
  const pendingStocks = state.stockRequests.filter((s) => s.status === 'pending');
  const pendingTrades = state.trades.filter((t) => t.status === 'pending');

  const formatAmount = (value?: number) => {
    if (value === undefined || value === null) return '—';
    if (Number.isNaN(value)) return '—';
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.title}>Shift Ledger & Stock Control</Text>
        <Text style={styles.subtitle}>Web + Mobile • Supabase-ready • Twilio-ready</Text>
      </View>

      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 120 }}>
        {state.lockdown?.active && (
          <View style={styles.alertCard}>
            <Text style={styles.alertTitle}>App locked — cash mismatch</Text>
            <Text style={styles.alertText}>{state.lockdown.reason}</Text>
            <Text style={styles.meta}>
              Expected IN $$ {formatAmount(state.lockdown.expectedCashIn)} • Actual IN $$ {formatAmount(state.lockdown.actualCashIn)}
            </Text>
            <Text style={styles.meta}>
              Expected IN SUPPLY {formatAmount(state.lockdown.expectedSupplyIn)} • Actual IN SUPPLY {formatAmount(state.lockdown.actualSupplyIn)}
            </Text>
            {previousShift && (
              <Text style={styles.meta}>
                Previous shift: {idToName(previousShift.employeeId)} • {previousShift.shiftDate}
              </Text>
            )}
            {state.lockdown.createdAt && (
              <Text style={styles.meta}>Locked on {state.lockdown.createdAt.slice(0, 10)}.</Text>
            )}
            {currentUser.id === manager.id && (
              <Pressable
                style={[styles.primaryBtn, (loading || weeklyOrderDraft.length === 0) && styles.btnDisabled]}
                onPress={startWeeklyCycle}
                disabled={loading || weeklyOrderDraft.length === 0}
              >
                <Text style={styles.primaryText}>Start new week (unlock)</Text>
              </Pressable>
            )}
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Who are you acting as?</Text>
          <View style={styles.pillRow}>
            {defaultUsers.map((u) => (
              <Pressable
                key={u.id}
                style={[styles.pill, currentUser.id === u.id && styles.pillActive]}
                onPress={() => setCurrentUser(u)}
              >
                <Text style={[styles.pillText, currentUser.id === u.id && styles.pillTextActive]}>
                  {u.name} {u.role === 'manager' ? '• Manager' : u.role === 'admin' ? '• Admin' : ''}
                </Text>
              </Pressable>
            ))}
          </View>
          {lastCodeMsg ? <Text style={styles.notice}>{lastCodeMsg}</Text> : null}
        </View>

        <View style={styles.tabRow}>
          {tabs.map((t) => (
            <Pressable key={t} style={[styles.tab, activeTab === t && styles.tabActive]} onPress={() => setActiveTab(t)}>
              <Text style={[styles.tabText, activeTab === t && styles.tabTextActive]}>{labelForTab(t)}</Text>
            </Pressable>
          ))}
        </View>

        {activeTab === 'shift' && (
          <View style={[styles.card, lockdownActive && styles.cardDisabled]} pointerEvents={lockdownActive ? 'none' : 'auto'}>
            <Text style={styles.cardTitle}>Shift ledger (start → end)</Text>
            <Text style={styles.helper}>Log IN/OUT with $$ and SUPPLY like the sheet. IN $$ + SUPPLY must match the previous shift’s OUT $$ + SUPPLY.</Text>
            {!state.weeklyOrder?.order?.length && (
              <Text style={styles.helper}>Weekly order not set. Ask Chantelle to start the week.</Text>
            )}

            {lines.map((line) => (
              <View key={line.id} style={styles.lineBlock}>
                <TextInput
                  style={[styles.input, styles.lineLabel]}
                  value={line.label}
                  onChangeText={(v) => updateLine(line.id, { label: v })}
                  placeholder="Item / currency / trade"
                />
                <View style={styles.lineRow}>
                  <TextInput
                    style={styles.lineInput}
                    keyboardType="numeric"
                    value={String(line.inCount ?? '')}
                    onChangeText={(v) => updateLine(line.id, { inCount: Number(v) || 0 })}
                    placeholder="IN"
                  />
                  <TextInput
                    style={styles.lineInput}
                    keyboardType="numeric"
                    value={String(line.inCash ?? '')}
                    onChangeText={(v) => updateLine(line.id, { inCash: Number(v) || 0 })}
                    placeholder="$$"
                  />
                  <TextInput
                    style={[styles.lineInput, styles.lineInputLast]}
                    keyboardType="numeric"
                    value={String(line.inSupply ?? '')}
                    onChangeText={(v) => updateLine(line.id, { inSupply: Number(v) || 0 })}
                    placeholder="SUPPLY"
                  />
                </View>
                <View style={[styles.lineRow, styles.lineRowLast]}>
                  <TextInput
                    style={styles.lineInput}
                    keyboardType="numeric"
                    value={String(line.outCount ?? '')}
                    onChangeText={(v) => updateLine(line.id, { outCount: Number(v) || 0 })}
                    placeholder="OUT"
                  />
                  <TextInput
                    style={styles.lineInput}
                    keyboardType="numeric"
                    value={String(line.outCash ?? '')}
                    onChangeText={(v) => updateLine(line.id, { outCash: Number(v) || 0 })}
                    placeholder="$$"
                  />
                  <TextInput
                    style={[styles.lineInput, styles.lineInputLast]}
                    keyboardType="numeric"
                    value={String(line.outSupply ?? '')}
                    onChangeText={(v) => updateLine(line.id, { outSupply: Number(v) || 0 })}
                    placeholder="SUPPLY"
                  />
                </View>
              </View>
            ))}
            <Pressable style={styles.linkBtn} onPress={handleAddLine}>
              <Text style={styles.linkText}>+ Add line</Text>
            </Pressable>

            <Text style={styles.fieldLabel}>Authorizations (manager initials)</Text>
            <TextInput style={styles.input} value={authorizations} onChangeText={setAuthorizations} placeholder="Manager initials or sign-off note" />

            <Text style={styles.fieldLabel}>Notes</Text>
            <TextInput style={[styles.input, styles.textArea]} value={notes} onChangeText={setNotes} placeholder="Shift notes" multiline />

            <Text style={styles.fieldLabel}>Merch / Stock on hand</Text>
            <TextInput style={[styles.input, styles.textArea]} value={merchNotes} onChangeText={setMerchNotes} placeholder="What merch is on hand?" multiline />

            <Pressable style={[styles.primaryBtn, (loading || lockdownActive) && styles.btnDisabled]} onPress={submitShift} disabled={loading || lockdownActive}>
              <Text style={styles.primaryText}>{loading ? 'Saving…' : 'Submit shift for approval'}</Text>
            </Pressable>
          </View>
        )}

        {activeTab === 'stock' && (
          <View style={[styles.card, lockdownActive && styles.cardDisabled]} pointerEvents={lockdownActive ? 'none' : 'auto'}>
            <Text style={styles.cardTitle}>Request stock / resupply</Text>
            <TextInput style={styles.input} value={stockItem} onChangeText={setStockItem} placeholder="Item or merch" />
            <TextInput style={styles.input} value={stockQty} onChangeText={setStockQty} keyboardType="numeric" placeholder="Quantity" />
            <TextInput style={[styles.input, styles.textArea]} value={stockReason} onChangeText={setStockReason} placeholder="Why do you need it?" multiline />
            <Pressable style={[styles.primaryBtn, (loading || lockdownActive) && styles.btnDisabled]} onPress={submitStockRequest} disabled={loading || lockdownActive}>
              <Text style={styles.primaryText}>{loading ? 'Sending…' : 'Send to Chantelle for approval'}</Text>
            </Pressable>

            <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Your recent requests</Text></View>
            {state.stockRequests
              .filter((r) => r.employeeId === currentUser.id)
              .map((r) => (
                <View key={r.id} style={styles.listItem}>
                  <Text style={styles.listTitle}>{r.item} × {r.quantity}</Text>
                  <Text style={styles.meta}>Status: {r.status}</Text>
                </View>
              ))}
          </View>
        )}

        {activeTab === 'trades' && (
          <View style={[styles.card, lockdownActive && styles.cardDisabled]} pointerEvents={lockdownActive ? 'none' : 'auto'}>
            <Text style={styles.cardTitle}>Trade (requires manager sign-off)</Text>
            <View style={styles.pillRow}>
              {defaultUsers
                .filter((u) => u.role === 'employee' && u.id !== currentUser.id)
                .map((u) => (
                  <Pressable
                    key={u.id}
                    style={[styles.pill, tradeTo?.id === u.id && styles.pillActive]}
                    onPress={() => setTradeTo(u)}
                  >
                    <Text style={[styles.pillText, tradeTo?.id === u.id && styles.pillTextActive]}>{u.name}</Text>
                  </Pressable>
                ))}
            </View>
            <TextInput style={styles.input} value={tradeAmount} onChangeText={setTradeAmount} keyboardType="numeric" placeholder="Amount" />
            <TextInput style={styles.input} value={tradeUnit} onChangeText={setTradeUnit} placeholder="Unit (currency / merch)" />
            <TextInput style={[styles.input, styles.textArea]} value={tradeNote} onChangeText={setTradeNote} placeholder="Notes" multiline />
            <Pressable style={[styles.primaryBtn, (loading || lockdownActive) && styles.btnDisabled]} onPress={submitTrade} disabled={loading || lockdownActive}>
              <Text style={styles.primaryText}>{loading ? 'Submitting…' : 'Submit trade for manager signature'}</Text>
            </Pressable>

            <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Pending trades</Text></View>
            {state.trades
              .filter((t) => t.fromEmployeeId === currentUser.id || t.toEmployeeId === currentUser.id)
              .map((t) => (
                <View key={t.id} style={styles.listItem}>
                  <Text style={styles.listTitle}>{t.amount} {t.unit} from {idToName(t.fromEmployeeId)} → {idToName(t.toEmployeeId)}</Text>
                  <Text style={styles.meta}>Status: {t.status}</Text>
                </View>
              ))}
          </View>
        )}

        {activeTab === 'approvals' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Approvals (manager: Chantelle)</Text>
            {currentUser.id !== manager.id && <Text style={styles.helper}>Visible but only Chantelle can approve.</Text>}
            {lockdownActive && <Text style={styles.helper}>App is locked. Approvals are paused until a new week is started.</Text>}

            {currentUser.id === manager.id && (
              <Section title="Weekly order picker (Chantelle sign-off)">
                <Text style={styles.helper}>Tap employees in order to build the weekly sequence. Tap again to remove.</Text>
                <Text style={styles.fieldLabel}>Available employees</Text>
                <View style={styles.pillRow}>
                  {employees.map((u) => {
                    const idx = weeklyOrderDraft.indexOf(u.id);
                    return (
                      <Pressable
                        key={u.id}
                        style={[styles.pill, idx >= 0 && styles.pillActive]}
                        onPress={() => (idx >= 0 ? removeFromWeeklyOrder(u.id) : addToWeeklyOrder(u.id))}
                      >
                        <Text style={[styles.pillText, idx >= 0 && styles.pillTextActive]}>
                          {u.name} {idx >= 0 ? `#${idx + 1}` : ''}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.fieldLabel}>Current weekly order</Text>
                <View style={styles.pillRow}>
                  {weeklyOrderDraft.length === 0 && <Text style={styles.meta}>No weekly order set.</Text>}
                  {weeklyOrderDraft.map((id) => (
                    <Pressable key={id} style={[styles.pill, styles.pillActive]} onPress={() => removeFromWeeklyOrder(id)}>
                      <Text style={styles.pillTextActive}>{idToName(id)}</Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.inlineBtns}>
                  <Pressable style={[styles.smallBtn, styles.smallBtnNeutral]} onPress={useDefaultWeeklyOrder} disabled={loading}>
                    <Text style={styles.smallBtnText}>Default order</Text>
                  </Pressable>
                  <Pressable style={[styles.smallBtn, styles.smallBtnDanger]} onPress={() => setWeeklyOrderDraft([])} disabled={loading}>
                    <Text style={styles.smallBtnText}>Clear</Text>
                  </Pressable>
                </View>

                <Pressable
                  style={[styles.primaryBtn, (loading || weeklyOrderDraft.length === 0) && styles.btnDisabled]}
                  onPress={startWeeklyCycle}
                  disabled={loading || weeklyOrderDraft.length === 0}
                >
                  <Text style={styles.primaryText}>
                    {state.lockdown?.active ? 'Start new week (unlock)' : 'Start week (sign-off)'}
                  </Text>
                </Pressable>

                {state.weeklyOrder?.startedAt && (
                  <Text style={styles.meta}>
                    Current week started {state.weeklyOrder.startedAt.slice(0, 10)} • Signed by {idToName(state.weeklyOrder.signedBy)}
                  </Text>
                )}
              </Section>
            )}

            {lockdownActive && (
              <Section title="Mismatch details">
                <Text style={styles.meta}>{state.lockdown?.reason}</Text>
                <Text style={styles.meta}>
                  Expected IN $$ {formatAmount(state.lockdown?.expectedCashIn)} • Actual IN $$ {formatAmount(state.lockdown?.actualCashIn)}
                </Text>
                <Text style={styles.meta}>
                  Expected IN SUPPLY {formatAmount(state.lockdown?.expectedSupplyIn)} • Actual IN SUPPLY {formatAmount(state.lockdown?.actualSupplyIn)}
                </Text>
                {previousShift && (
                  <Text style={styles.meta}>
                    Previous shift: {idToName(previousShift.employeeId)} • {previousShift.shiftDate}
                  </Text>
                )}
              </Section>
            )}

            <Section title={`Shift logs (${pendingShifts.length} pending)`}>
              {pendingShifts.map((s) => (
                <ApprovalRow
                  key={s.id}
                  title={`Shift from ${idToName(s.employeeId)}`}
                  subtitle={`${s.lines.length} lines • ${s.shiftDate}${s.managerNote ? ` • ${s.managerNote}` : ''}`}
                  status={s.status}
                  canAct={currentUser.id === manager.id && !lockdownActive}
                  onApprove={() => handleApproval('shift', s.id, true)}
                  onReject={() => handleApproval('shift', s.id, false)}
                />
              ))}
              {pendingShifts.length === 0 && <Text style={styles.meta}>No pending shifts.</Text>}
            </Section>

            <Section title={`Stock (${pendingStocks.length} pending)`}>
              {pendingStocks.map((r) => (
                <ApprovalRow
                  key={r.id}
                  title={`${r.item} × ${r.quantity}`}
                  subtitle={r.reason || 'No reason given'}
                  status={r.status}
                  canAct={currentUser.id === manager.id && !lockdownActive}
                  onApprove={() => handleApproval('stock', r.id, true)}
                  onReject={() => handleApproval('stock', r.id, false)}
                />
              ))}
              {pendingStocks.length === 0 && <Text style={styles.meta}>No pending stock requests.</Text>}
            </Section>

            <Section title={`Trades (${pendingTrades.length} pending)`}>
              {pendingTrades.map((t) => (
                <ApprovalRow
                  key={t.id}
                  title={`${t.amount} ${t.unit} from ${idToName(t.fromEmployeeId)} → ${idToName(t.toEmployeeId)}`}
                  subtitle={t.note || 'No note'}
                  status={t.status}
                  canAct={currentUser.id === manager.id && !lockdownActive}
                  onApprove={() => handleApproval('trade', t.id, true)}
                  onReject={() => handleApproval('trade', t.id, false)}
                />
              ))}
              {pendingTrades.length === 0 && <Text style={styles.meta}>No pending trades.</Text>}
            </Section>

            <Section title="Penalties (apply end of day)">
              <TextInput
                style={styles.input}
                value={penaltyAmount}
                onChangeText={setPenaltyAmount}
                keyboardType="numeric"
                placeholder="Deduction amount"
                editable={!lockdownActive}
              />
              <TextInput
                style={[styles.input, styles.textArea]}
                value={penaltyReason}
                onChangeText={setPenaltyReason}
                placeholder="Reason"
                multiline
                editable={!lockdownActive}
              />
              <View style={styles.pillRow}>
                {state.shifts.map((s) => (
                  <Pressable
                    key={s.id}
                    style={[styles.pill, lockdownActive && styles.btnDisabled]}
                    onPress={() => applyPenalty(s.id)}
                    disabled={lockdownActive}
                  >
                    <Text style={styles.pillText}>Apply to {idToName(s.employeeId)}</Text>
                  </Pressable>
                ))}
              </View>
            </Section>
          </View>
        )}

        {activeTab === 'summary' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Summary</Text>
            <Text style={styles.sectionTitle}>Recent shifts</Text>
            {state.shifts.map((s) => (
              <View key={s.id} style={styles.listItem}>
                <Text style={styles.listTitle}>{idToName(s.employeeId)} • {s.shiftDate} • {s.status}</Text>
                {s.penalty && <Text style={styles.meta}>Penalty: ${s.penalty.amount} — {s.penalty.reason}</Text>}
              </View>
            ))}

            <Text style={styles.sectionTitle}>Stock flow</Text>
            {state.stockRequests.map((r) => (
              <View key={r.id} style={styles.listItem}>
                <Text style={styles.listTitle}>{r.item} × {r.quantity} ({r.status})</Text>
                <Text style={styles.meta}>Requested by {idToName(r.employeeId)}</Text>
              </View>
            ))}

            <Text style={styles.sectionTitle}>Trades</Text>
            {state.trades.map((t) => (
              <View key={t.id} style={styles.listItem}>
                <Text style={styles.listTitle}>{t.amount} {t.unit} {t.status}</Text>
                <Text style={styles.meta}>{idToName(t.fromEmployeeId)} → {idToName(t.toEmployeeId)}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator color="#fff" size="large" />
          <Text style={styles.loadingText}>Working…</Text>
        </View>
      )}
    </SafeAreaView>
  );

  function idToName(id: string) {
    return defaultUsers.find((u) => u.id === id)?.name ?? 'Unknown';
  }
}

function labelForTab(tab: Tab) {
  switch (tab) {
    case 'shift':
      return 'Shift Ledger';
    case 'stock':
      return 'Stock & Supply';
    case 'trades':
      return 'Trades';
    case 'approvals':
      return 'Approvals';
    case 'summary':
      return 'Summary';
    default:
      return tab;
  }
}

type ApprovalProps = {
  title: string;
  subtitle?: string;
  status: string;
  canAct: boolean;
  onApprove: () => void;
  onReject: () => void;
};

function ApprovalRow({ title, subtitle, status, canAct, onApprove, onReject }: ApprovalProps) {
  return (
    <View style={styles.listItem}>
      <Text style={styles.listTitle}>{title}</Text>
      {subtitle ? <Text style={styles.meta}>{subtitle}</Text> : null}
      <Text style={styles.statusBadge}>Status: {status}</Text>
      {canAct && (
        <View style={styles.inlineBtns}>
          <Pressable style={[styles.smallBtn, styles.approveBtn]} onPress={onApprove}>
            <Text style={styles.smallBtnText}>Approve</Text>
          </Pressable>
          <Pressable style={[styles.smallBtn, styles.rejectBtn]} onPress={onReject}>
            <Text style={styles.smallBtnText}>Reject</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

type SectionProps = { title: string; children: React.ReactNode };
function Section({ title, children }: SectionProps) {
  return (
    <View style={{ marginTop: 16 }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0c1222' },
  container: { flex: 1, paddingHorizontal: 16 },
  header: { padding: 16, backgroundColor: '#0c1222' },
  title: { color: '#fff', fontSize: 22, fontWeight: '700' },
  subtitle: { color: '#9bb1ff', marginTop: 4 },
  card: { backgroundColor: '#10182f', padding: 16, borderRadius: 14, marginVertical: 12, borderWidth: 1, borderColor: '#1f2a44' },
  cardTitle: { color: '#fff', fontSize: 18, fontWeight: '700', marginBottom: 8 },
  helper: { color: '#9cb2d9', marginBottom: 12 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap' },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: '#324263', marginBottom: 8, marginRight: 8 },
  pillActive: { backgroundColor: '#4f7dff', borderColor: '#4f7dff' },
  pillText: { color: '#cdd7f5', fontSize: 14 },
  pillTextActive: { color: '#fff', fontWeight: '700' },
  tabRow: { flexDirection: 'row', paddingHorizontal: 16, marginTop: 6 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: '#0f1730', borderWidth: 1, borderColor: '#1f2a44', marginRight: 8 },
  tabActive: { backgroundColor: '#4f7dff', borderColor: '#4f7dff' },
  tabText: { textAlign: 'center', color: '#9cb2d9', fontWeight: '600' },
  tabTextActive: { color: '#fff' },
  input: { backgroundColor: '#0f1730', borderWidth: 1, borderColor: '#1f2a44', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: '#fff', marginBottom: 10 },
  lineBlock: { marginBottom: 12 },
  lineRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  lineRowLast: { marginBottom: 0 },
  lineLabel: { flex: 1 },
  lineInput: { flex: 1, backgroundColor: '#0f1730', borderWidth: 1, borderColor: '#1f2a44', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 10, color: '#fff', marginRight: 6 },
  lineInputLast: { marginRight: 0 },
  fieldLabel: { color: '#9cb2d9', marginBottom: 4, marginTop: 4 },
  textArea: { minHeight: 70, textAlignVertical: 'top' },
  primaryBtn: { backgroundColor: '#4f7dff', paddingVertical: 14, borderRadius: 12, alignItems: 'center', marginTop: 6 },
  primaryText: { color: '#fff', fontWeight: '700' },
  linkBtn: { paddingVertical: 6 },
  linkText: { color: '#8bb1ff', fontWeight: '600' },
  sectionHeader: { marginTop: 14, marginBottom: 6 },
  sectionTitle: { color: '#cdd7f5', fontWeight: '700', fontSize: 16 },
  listItem: { backgroundColor: '#0f1730', borderWidth: 1, borderColor: '#1f2a44', borderRadius: 10, padding: 12, marginBottom: 10 },
  listTitle: { color: '#fff', fontWeight: '700' },
  meta: { color: '#9cb2d9', marginTop: 4 },
  statusBadge: { color: '#f0c674', marginTop: 6 },
  inlineBtns: { flexDirection: 'row', marginTop: 10 },
  smallBtn: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, marginRight: 8 },
  smallBtnNeutral: { backgroundColor: '#324263' },
  smallBtnDanger: { backgroundColor: '#a03c3c' },
  approveBtn: { backgroundColor: '#3fbf5a' },
  rejectBtn: { backgroundColor: '#e45757' },
  smallBtnText: { color: '#fff', fontWeight: '700' },
  loadingOverlay: { position: 'absolute', bottom: 20, left: 20, right: 20, backgroundColor: '#0c1222cc', padding: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  loadingText: { color: '#fff', fontWeight: '700' },
  notice: { color: '#9ef0c0', marginTop: 8, fontWeight: '700' },
  alertCard: { backgroundColor: '#2b1b1b', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#5c2a2a', marginVertical: 12 },
  alertTitle: { color: '#ffbdbd', fontSize: 16, fontWeight: '700', marginBottom: 6 },
  alertText: { color: '#f2caca', marginBottom: 6 },
  btnDisabled: { opacity: 0.6 },
  cardDisabled: { opacity: 0.7 },
});
