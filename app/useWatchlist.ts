import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type WatchlistChanges } from './api';
import { track } from './analytics';

const storageKey = 'tabstocks.watchlist.v1';
const limit = 30;
type Account = { mints: string[]; pending: Record<string, boolean> };
type Lists = { guest: string[]; accounts: Record<string, Account> };
const emptyAccount: Account = { mints: [], pending: {} };

function updateMints(mints: string[], add: string[], remove: Set<string>) {
  return [...new Set([...mints, ...add])].filter(mint => !remove.has(mint));
}

export function useWatchlist(wallet?: string, token?: string, onExpired?: () => void) {
  const [lists, setLists] = useState<Lists>();
  const [error, setError] = useState('');
  const stored = useRef<Lists | undefined>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const currentToken = useRef(token);
  const currentWallet = useRef(wallet);
  useEffect(() => {
    currentToken.current = token;
    currentWallet.current = wallet;
  }, [token, wallet]);

  const enqueue = useCallback((job: () => Promise<void>) => {
    const next = queue.current.then(job);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  const load = useCallback(async () => {
    if (stored.current) return stored.current;
    const value = await AsyncStorage.getItem(storageKey);
    const next = value ? JSON.parse(value) as Lists : { guest: [], accounts: {} };
    if (!Array.isArray(next.guest) || !next.accounts) throw new Error('Invalid watchlist storage');
    stored.current = next;
    setLists(next);
    return next;
  }, []);

  const write = useCallback(async (next: Lists) => {
    await AsyncStorage.setItem(storageKey, JSON.stringify(next));
    stored.current = next;
    setLists(next);
  }, []);

  const sync = useCallback(async (local: Lists) => {
    if (!wallet || !token || currentToken.current !== token || currentWallet.current !== wallet) return;
    try {
      const { mints: remote } = await api.watchlist(token);
      if (currentToken.current !== token || currentWallet.current !== wallet) return;
      const account = local.accounts[wallet] ?? emptyAccount;
      const remove = new Set(Object.keys(account.pending).filter(mint => !account.pending[mint]));
      const add = Object.keys(account.pending).filter(mint => account.pending[mint]);
      const target = new Set(updateMints(remote, add, remove));
      for (const mint of local.guest) {
        if (target.size >= limit) break;
        if (!remove.has(mint)) target.add(mint);
      }

      const remoteSet = new Set(remote);
      const changes: WatchlistChanges = {
        add: [...target].filter(mint => !remoteSet.has(mint)),
        remove: remote.filter(mint => !target.has(mint)),
      };
      if (target.size > limit) throw new ApiError(409, 'Watchlist is full');
      const saved = changes.add.length || changes.remove.length
        ? (await api.changeWatchlist(token, changes, [...target])).mints
        : remote;
      const savedSet = new Set(saved);
      const guest = local.guest.filter(mint => !savedSet.has(mint) && !remove.has(mint));
      await write({ guest, accounts: { ...local.accounts, [wallet]: { mints: saved, pending: {} } } });
      if (currentToken.current === token) {
        setError(guest.length ? 'Your wallet watchlist is full. Extra favorites are saved on this device.' : '');
      }
    } catch (failure) {
      if (currentToken.current !== token) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired?.();
      else if (failure instanceof ApiError && failure.status === 409) {
        setError('Your wallet watchlist is full. Remove an item to sync your device changes.');
      } else {
        setError('Could not sync your watchlist. Your changes are saved on this device.');
      }
    }
  }, [onExpired, token, wallet, write]);

  const refresh = useCallback(() => enqueue(async () => {
    try {
      setError('');
      await sync(await load());
    } catch {
      setError('Could not load favorites from this device. Try again.');
    }
  }), [enqueue, load, sync]);

  useEffect(() => { refresh(); }, [refresh]);

  const toggle = useCallback((mint: string) => enqueue(async () => {
    const local = await load();
    const account = wallet ? local.accounts[wallet] ?? emptyAccount : undefined;
    const mints = account?.mints ?? local.guest;
    const saved = mints.includes(mint);
    if (!saved && mints.length >= limit) throw new Error('Your watchlist is full. Remove an item first.');
    const updated = saved ? mints.filter(item => item !== mint) : [...mints, mint];
    const next: Lists = wallet && account
      ? { ...local, accounts: { ...local.accounts, [wallet]: { mints: updated, pending: { ...account.pending, [mint]: !saved } } } }
      : { ...local, guest: updated };
    await write(next);
    track(saved ? 'watchlist_removed' : 'watchlist_added');
    if (!wallet) setError('');
    await sync(next);
  }), [enqueue, load, sync, wallet, write]);

  const mints = lists && (wallet ? lists.accounts[wallet]?.mints ?? [] : lists.guest);
  return { mints, error, refresh, toggle };
}
