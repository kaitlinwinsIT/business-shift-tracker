import 'react-native-get-random-values';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useState } from 'react';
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
  { id: newId(), label: 'Currency (main)', inCount: 0, outCount: 0, sold: 0, revenue: 0 },
  { id: newId(), label: 'Trade A', inCount: 0, outCount: 0, sold: 0, revenue: 0 },
  { id: newId(), label: 'Trade B', inCount: 0, outCount: 0, sold: 0, revenue: 0 },
];

const nowIso = () => new Date().toISOString();

export default function App() {
  const [backend, setBackend] = useState<Awaited<ReturnType<typeof createBackend>> | null>(null);
  const [state, setState] = useState<BackendState>({ shifts: [], stockRequests: [], trades: [] });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('shift');
  const [currentUser, setCurrentUser] = useState<User>(defaultUsers[2]); // default to first employee
  const [lastCodeMsg, setLastCodeMsg] = useState<string>('');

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

  const manager = useMemo(() => defaultUsers.find((u) => u.role === 'manager')!, []);

  const handleAddLine = () => {
    setLines((prev) => [...prev, { id: newId(), label: 'New line', inCount: 0, outCount: 0, sold: 0, revenue: 0 }]);
  };

  const updateLine = (id: string, patch: Partial<LedgerLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const submitShift = async () => {
    if (!backend) return;
    setLoading(true);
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
    };
    await backend.upsertShift(shift);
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
    if (!backend || !stockItem.trim()) return;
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
    if (!backend || !tradeTo || !tradeUnit) return;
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
    if (!backend) return;
    setLoading(true);
    if (type === 'shift') await backend.updateShiftStatus(id, approve ? 'approved' : 'rejected', approve ? 'OK' : 'Denied', manager.id);
    if (type === 'stock') await backend.updateStockRequest(id, approve ? 'approved' : 'denied', manager.id);
    if (type === 'trade') await backend.updateTrade(id, approve ? 'approved' : 'denied', manager.id);
    const st = await backend.refresh();
    setState(st);
    setLoading(false);
  };

  const applyPenalty = async (shiftId: string) => {
    if (!backend) return;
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

  const currentUserName = currentUser?.name ?? 'User';

  const pendingShifts = state.shifts.filter((s) => s.status === 'submitted');
  const pendingStocks = state.stockRequests.filter((s) => s.status === 'pending');
  const pendingTrades = state.trades.filter((t) => t.status === 'pending');

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.title}>Shift Ledger & Stock Control</Text>
        <Text style={styles.subtitle}>Web + Mobile • Supabase-ready • Twilio-ready</Text>
      </View>

      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 120 }}>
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
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Shift ledger (start → end)</Text>
            <Text style={styles.helper}>Log IN/OUT/SOLD and $$$ like the sheet. Trades count as units and must be signed by manager.</Text>

            {lines.map((line) => (
              <View key={line.id} style={styles.lineRow}>
                <TextInput
                  style={[styles.input, styles.lineLabel]}
                  value={line.label}
                  onChangeText={(v) => updateLine(line.id, { label: v })}
                  placeholder="Item / currency / trade"
                />
                <TextInput
                  style={styles.inputSmall}
                  keyboardType="numeric"
                  value={String(line.inCount ?? '')}
                  onChangeText={(v) => updateLine(line.id, { inCount: Number(v) || 0 })}
                  placeholder="IN"
                />
                <TextInput
                  style={styles.inputSmall}
                  keyboardType="numeric"
                  value={String(line.outCount ?? '')}
                  onChangeText={(v) => updateLine(line.id, { outCount: Number(v) || 0 })}
                  placeholder="OUT"
                />
                <TextInput
                  style={styles.inputSmall}
                  keyboardType="numeric"
                  value={String(line.sold ?? '')}
                  onChangeText={(v) => updateLine(line.id, { sold: Number(v) || 0 })}
                  placeholder="SOLD"
                />
                <TextInput
                  style={styles.inputSmall}
                  keyboardType="numeric"
                  value={String(line.revenue ?? '')}
                  onChangeText={(v) => updateLine(line.id, { revenue: Number(v) || 0 })}
                  placeholder="$$$"
                />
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

            <Pressable style={styles.primaryBtn} onPress={submitShift} disabled={loading}>
              <Text style={styles.primaryText}>{loading ? 'Saving…' : 'Submit shift for approval'}</Text>
            </Pressable>
          </View>
        )}

        {activeTab === 'stock' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Request stock / resupply</Text>
            <TextInput style={styles.input} value={stockItem} onChangeText={setStockItem} placeholder="Item or merch" />
            <TextInput style={styles.input} value={stockQty} onChangeText={setStockQty} keyboardType="numeric" placeholder="Quantity" />
            <TextInput style={[styles.input, styles.textArea]} value={stockReason} onChangeText={setStockReason} placeholder="Why do you need it?" multiline />
            <Pressable style={styles.primaryBtn} onPress={submitStockRequest} disabled={loading}>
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
          <View style={styles.card}>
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
            <Pressable style={styles.primaryBtn} onPress={submitTrade} disabled={loading}>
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

            <Section title={`Shift logs (${pendingShifts.length} pending)`}>
              {pendingShifts.map((s) => (
                <ApprovalRow
                  key={s.id}
                  title={`Shift from ${idToName(s.employeeId)}`}
                  subtitle={`${s.lines.length} lines • ${s.shiftDate}`}
                  status={s.status}
                  canAct={currentUser.id === manager.id}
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
                  canAct={currentUser.id === manager.id}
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
                  canAct={currentUser.id === manager.id}
                  onApprove={() => handleApproval('trade', t.id, true)}
                  onReject={() => handleApproval('trade', t.id, false)}
                />
              ))}
              {pendingTrades.length === 0 && <Text style={styles.meta}>No pending trades.</Text>}
            </Section>

            <Section title="Penalties (apply end of day)">
              <TextInput style={styles.input} value={penaltyAmount} onChangeText={setPenaltyAmount} keyboardType="numeric" placeholder="Deduction amount" />
              <TextInput style={[styles.input, styles.textArea]} value={penaltyReason} onChangeText={setPenaltyReason} placeholder="Reason" multiline />
              <View style={styles.pillRow}>
                {state.shifts.map((s) => (
                  <Pressable key={s.id} style={styles.pill} onPress={() => applyPenalty(s.id)}>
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
  inputSmall: { width: 70, backgroundColor: '#0f1730', borderWidth: 1, borderColor: '#1f2a44', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 10, color: '#fff', marginRight: 6 },
  lineRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  lineLabel: { flex: 1 },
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
  approveBtn: { backgroundColor: '#3fbf5a' },
  rejectBtn: { backgroundColor: '#e45757' },
  smallBtnText: { color: '#fff', fontWeight: '700' },
  loadingOverlay: { position: 'absolute', bottom: 20, left: 20, right: 20, backgroundColor: '#0c1222cc', padding: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  loadingText: { color: '#fff', fontWeight: '700' },
  notice: { color: '#9ef0c0', marginTop: 8, fontWeight: '700' },
});
