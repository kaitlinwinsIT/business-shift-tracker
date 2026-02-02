import AsyncStorage from '@react-native-async-storage/async-storage';
import { BackendState } from '../types';

const KEY = 'ttapp.state.v1';

const emptyState: BackendState = {
  shifts: [],
  stockRequests: [],
  trades: [],
  weeklyOrder: null,
  lockdown: null,
};

export async function loadState(): Promise<BackendState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return emptyState;
    return JSON.parse(raw) as BackendState;
  } catch (err) {
    console.warn('Failed to load local state', err);
    return emptyState;
  }
}

export async function saveState(state: BackendState): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Failed to save local state', err);
  }
}

export function getEmptyState() {
  return { ...emptyState, shifts: [], stockRequests: [], trades: [] } as BackendState;
}
