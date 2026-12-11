import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Signature } from '@solana/kit';
import { api, ApiError, solMint, swapFeeBasisPoints, usdcMint, type Stock, type SwapBuild } from './api';
import { Action, colors, Message, ui } from './interface';
import { StockLogo } from './StockLogo';
import { sendWalletSwap, type WalletSession } from './wallet';
import { readWalletBalances, tokenIcons, waitForSwapConfirmation } from './walletBalances';
import { WalletSubmissionUnknownError } from './walletTransaction';
import { track } from './analytics';

const maxAmount = 18446744073709551615n;
const quoteDelay = 500;
// Leave room for fees and token-account deposits when filling a percentage of SOL.
const solReserve = 5_000_000n;
const settlement = { USDC: { mint: usdcMint, decimals: 6 }, SOL: { mint: solMint, decimals: 9 } };
const assets = ['USDC', 'SOL'] as const;
const shortcuts = [[25n, '25%'], [50n, '50%'], [75n, '75%'], [100n, 'MAX']] as const;
const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];

type Settlement = (typeof assets)[number];
type Balances = Awaited<ReturnType<typeof readWalletBalances>>;
type Quote = {
  transaction: string;
  minContextSlot: number;
  expected: string;
  minimum: string;
  platformFee?: string;
  networkFee?: bigint;
  rent: bigint;
  expires: number;
};
type QuoteRequest = {
  owner: string;
  token: string;
  inputMint: string;
  outputMint: string;
  amount: bigint;
  assetDecimals: number;
  inputDecimals: number;
  solBalance: bigint;
  revision: number;
};
type QuoteResult = { request: QuoteRequest; quote?: Quote; error?: string; retryable?: boolean };
const statusMessage = {
  confirmed: 'Swap confirmed.',
  failed: 'The transaction failed on Solana. Check wallet activity for details.',
  submitted: 'Swap submitted. Waiting for Solana confirmation.',
  uncertain: 'Check your wallet activity before requesting another swap.',
} as const;

function baseUnits(input: string, decimals: number) {
  const match = input.match(/^(\d+)(?:\.(\d*))?$/);
  const fraction = match?.[2] ?? '';
  if (!match || fraction.length > decimals) return 0n;
  return BigInt(match[1] + fraction.padEnd(decimals, '0'));
}

function tokenAmount(amount: bigint, decimals: number) {
  if (decimals === 0) return amount.toString();
  const padded = amount.toString().padStart(decimals + 1, '0');
  const fraction = padded.slice(-decimals).replace(/0+$/, '');
  return padded.slice(0, -decimals) + (fraction ? '.' + fraction : '');
}

function balanceOf(balances: Balances, mint: string, decimals: number) {
  return balances.tokens.reduce((total, account) => {
    if (account.mint !== mint || account.decimals !== decimals || account.state === 'frozen') return total;
    if (!/^\d+$/.test(account.amount)) throw new Error('Invalid token balance');
    return total + BigInt(account.amount);
  }, 0n);
}

function feeBaseUnits(amount: string | undefined) {
  if (amount === undefined) return;
  if (!/^\d{1,20}$/.test(amount) || BigInt(amount) > maxAmount) throw new Error('The estimated swap fee is invalid.');
  return BigInt(amount);
}

function quoteAmounts(order: SwapBuild) {
  if (!order.outAmount || !order.otherAmountThreshold ||
    !/^\d+$/.test(order.outAmount) || !/^\d+$/.test(order.otherAmountThreshold)) {
    throw new Error('Jupiter returned an invalid quote amount.');
  }
  const expected = BigInt(order.outAmount);
  const minimum = BigInt(order.otherAmountThreshold);
  if (minimum <= 0n || minimum > expected || expected > maxAmount) {
    throw new Error('Jupiter returned an invalid quote amount.');
  }
  return { expected, minimum };
}

function validateQuote(order: SwapBuild, request: QuoteRequest, outputDecimals: number): Quote {
  if (!order.transaction || !Number.isSafeInteger(order.minContextSlot) || order.minContextSlot < 0 ||
    !Number.isSafeInteger(order.expiresInMs) || order.expiresInMs <= 0 || order.expiresInMs > 45000) {
    throw new Error('Jupiter could not prepare a valid transaction for this wallet and amount.');
  }
  const { amount, inputMint, outputMint, owner, solBalance } = request;
  if (order.inputMint !== inputMint || order.outputMint !== outputMint || order.taker !== owner ||
    order.inAmount !== amount.toString() || order.swapMode !== 'ExactIn') {
    throw new Error('The quote does not match your requested swap.');
  }
  const { expected, minimum } = quoteAmounts(order);
  const networkFee = feeBaseUnits(order.networkFeeLamports);
  const rent = feeBaseUnits(order.accountDepositLamports) ?? 0n;
  let platformFee: string | undefined;
  if (order.platformFee !== undefined) {
    const fee = order.platformFee;
    const asset = assets.find(symbol => settlement[symbol].mint === fee?.mint);
    const feeAmount = feeBaseUnits(fee?.amount);
    if (!asset || fee.basisPoints !== swapFeeBasisPoints || !feeAmount ||
      (fee.mint !== inputMint && fee.mint !== outputMint)) {
      throw new Error('The estimated TabStocks fee is invalid.');
    }
    platformFee = tokenAmount(feeAmount, settlement[asset].decimals) + ' ' + asset;
  }
  const payWithSol = inputMint === solMint;
  if ((payWithSol ? amount : 0n) + (networkFee ?? 0n) + rent > solBalance) {
    throw new Error(payWithSol ? 'Lower the amount to leave enough SOL for fees.' : 'Add SOL to cover the network fees and any account deposit.');
  }
  return {
    transaction: order.transaction,
    minContextSlot: order.minContextSlot,
    expected: tokenAmount(expected, outputDecimals),
    minimum: tokenAmount(minimum, outputDecimals),
    platformFee,
    networkFee,
    rent,
    expires: Date.now() + order.expiresInMs,
  };
}

export type TradeSide = 'buy' | 'sell';

export function Trade({ stock, side, session, token, pending, run, onEdit, onSessionExpired }: {
  stock: Stock;
  side: TradeSide;
  session: WalletSession;
  token: string;
  pending: boolean;
  run: (action: () => Promise<void>, label: string) => void;
  onEdit: () => void;
  onSessionExpired: () => void;
}) {
  const [asset, setAsset] = useState<Settlement>('USDC');
  const [amount, setAmount] = useState('');
  const [quoteResult, setQuoteResult] = useState<QuoteResult>();
  const [quoteRevision, setQuoteRevision] = useState(0);
  const verifiedPrecision = useRef<{ mint: string; decimals: number } | undefined>(undefined);
  const [status, setStatus] = useState<keyof typeof statusMessage>();
  const [signature, setSignature] = useState<Signature>();
  const [wallet, setWallet] = useState<{ USDC: bigint; SOL: bigint; stock: bigint; stockDecimals: number }>();
  const [walletError, setWalletError] = useState(false);
  const [revision, setRevision] = useState(0);
  const { address: owner } = session;
  const buy = side === 'buy';
  const currency = settlement[asset];
  const inputSymbol = buy ? asset : stock.ticker;
  const outputSymbol = buy ? stock.ticker : asset;
  const inputDecimals = buy ? currency.decimals : wallet?.stockDecimals ?? 0;
  const inputBalance = buy ? wallet?.[asset] : wallet?.stock;
  const inputAmount = baseUnits(amount, inputDecimals);
  const payWithSol = buy && asset === 'SOL';
  const available = inputBalance ?? 0n;
  const shortcutBalance = payWithSol ? (available > solReserve ? available - solReserve : 0n) : available;
  const exceedsBalance = inputBalance !== undefined && inputAmount > inputBalance;
  const awaitingSwap = status === 'submitted' || status === 'uncertain';
  const inputLocked = pending || awaitingSwap;
  const request = useMemo<QuoteRequest | undefined>(() => {
    if (!wallet || !inputAmount || inputAmount > maxAmount || exceedsBalance || awaitingSwap) return;
    return {
      owner, token, amount: inputAmount,
      inputMint: buy ? currency.mint : stock.mint,
      outputMint: buy ? stock.mint : currency.mint,
      inputDecimals, assetDecimals: currency.decimals, solBalance: wallet.SOL,
      revision: quoteRevision,
    };
  }, [wallet, inputAmount, exceedsBalance, awaitingSwap, owner, token, buy, currency, stock.mint, inputDecimals, quoteRevision]);
  const currentQuote = request && quoteResult?.request === request ? quoteResult : undefined;
  const quote = currentQuote?.quote;
  const quoting = Boolean(request && !currentQuote);
  const canSwap = Boolean(quote && quote.expires > Date.now()) && !inputLocked;
  const includesDeposit = Boolean(quote && quote.rent > 0n);
  const solCost = quote && (quote.networkFee !== undefined || includesDeposit)
    ? tokenAmount((quote.networkFee ?? 0n) + quote.rent, 9) + ' SOL' : '—';

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let active = true;
    readWalletBalances(owner, controller.signal, 'confirmed').then(balances => {
      if (!active) return;
      const stockDecimals = balances.tokens.find(account => account.mint === stock.mint)?.decimals ?? 0;
      setWallet({
        SOL: balances.sol,
        USDC: balanceOf(balances, usdcMint, settlement.USDC.decimals),
        stock: balanceOf(balances, stock.mint, stockDecimals),
        stockDecimals,
      });
    }).catch(() => {
      if (active) setWalletError(true);
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [owner, stock.mint, revision]);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    const currentRequest = request;

    async function loadQuote() {
      track('swap_quote_requested', { side });
      try {
        let meta = verifiedPrecision.current;
        if (meta?.mint !== stock.mint) {
          meta = await api.metadata(stock.mint, signal);
          if (signal.aborted) return;
          if (meta.mint !== stock.mint || !Number.isInteger(meta.decimals) || meta.decimals < 0 || meta.decimals > 255) {
            throw new Error('Could not verify the token precision.');
          }
          verifiedPrecision.current = meta;
        }
        if (!buy && meta.decimals !== currentRequest.inputDecimals) {
          throw new Error('Could not verify the token precision.');
        }
        const { inputMint, outputMint } = currentRequest;
        const order = await api.buildSwap(currentRequest.token, {
          inputMint, outputMint, amount: currentRequest.amount.toString(),
        }, signal);
        if (signal.aborted) return;
        const validated = validateQuote(order, currentRequest, buy ? meta.decimals : currentRequest.assetDecimals);
        setQuoteResult({ request: currentRequest, quote: validated });
        track('swap_quote_received', { side });
      } catch (error) {
        if (signal.aborted) return;
        track('swap_failed', { side, stage: 'quote' });
        if (error instanceof ApiError && error.status === 401) {
          onSessionExpired();
          return;
        }
        setQuoteResult({
          request: currentRequest,
          error: error instanceof Error ? error.message : 'Could not get a quote.',
          retryable: error instanceof ApiError && (error.status === 0 || error.status === 429 || error.status >= 500),
        });
      }
    }

    const timer = setTimeout(loadQuote, quoteDelay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [request, stock.mint, side, buy, onSessionExpired]);

  useEffect(() => {
    if (!quote || pending) return;
    const timer = setTimeout(() => {
      setQuoteRevision(current => current + 1);
    }, Math.max(0, quote.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [quote, pending]);

  function refreshBalances() {
    setWallet(undefined);
    setWalletError(false);
    setRevision(current => current + 1);
  }

  function clearFeedback() {
    setStatus(undefined);
    setSignature(undefined);
    onEdit();
  }

  function selectAsset(next: Settlement) {
    if (inputLocked || asset === next) return;
    clearFeedback();
    setAsset(next);
    if (buy) setAmount('');
  }

  function editAmount(next: string) {
    if (inputLocked || next === amount) return;
    clearFeedback();
    setAmount(next);
  }

  function enterKey(key: string) {
    if (key === '⌫') {
      editAmount(amount.slice(0, -1));
      return;
    }
    if (key === '.') {
      if (inputDecimals && !amount.includes('.')) editAmount((amount || '0') + '.');
      return;
    }
    const next = amount === '0' ? key : amount + key;
    if ((next.split('.')[1]?.length ?? 0) <= inputDecimals && baseUnits(next, inputDecimals) <= maxAmount) {
      editAmount(next);
    }
  }

  async function submitQuote() {
    if (!quote) return;
    if (Date.now() >= quote.expires) {
      setQuoteRevision(current => current + 1);
      track('swap_failed', { side, stage: 'expired' });
      return;
    }
    let submitted: Signature;
    try {
      submitted = await sendWalletSwap(session, quote.transaction, quote.minContextSlot);
    } catch (error) {
      track('swap_failed', { side, stage: 'sign' });
      if (error instanceof WalletSubmissionUnknownError) setStatus('uncertain');
      throw error;
    }
    track('swap_signed', { side });
    setSignature(submitted);
    setStatus('submitted');
    await checkConfirmation(submitted);
  }

  async function checkConfirmation(submitted: Signature) {
    const result = await waitForSwapConfirmation(submitted);
    setStatus(result);
    if (result === 'failed') {
      track('swap_failed', { side, stage: 'execute' });
      refreshBalances();
    } else if (result === 'confirmed') {
      track('swap_confirmed', { side });
      setAmount('');
      refreshBalances();
    }
  }

  return (
    <View style={styles.trade}>
      <ScrollView bounces={false} style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.currencies} accessibilityRole="radiogroup" accessibilityLabel={buy ? 'Pay with' : 'Receive in'}>
          {assets.map(symbol => {
            const balance = wallet ? tokenAmount(wallet[symbol], settlement[symbol].decimals) : '—';
            return (
              <Pressable key={symbol} accessibilityRole="radio" accessibilityLabel={symbol}
                accessibilityHint={buy ? 'Select payment token' : 'Select receive token'}
                accessibilityValue={{ text: wallet ? balance + ' ' + symbol + ' available' : 'Balance unavailable' }}
                accessibilityState={{ checked: symbol === asset, disabled: inputLocked }}
                disabled={inputLocked} onPress={() => selectAsset(symbol)}
                style={({ pressed }) => [styles.currency, symbol === asset && styles.currencyActive, pressed && styles.pressed]}>
                <Coin symbol={symbol} />
                <View style={styles.currencyText}>
                  <Text style={styles.symbol}>{symbol}</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.balance}>{balance}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        {walletError ? <Action label="Retry balances" disabled={pending} onPress={refreshBalances} /> : null}
        <View style={styles.exchange}>
          <View style={styles.assetRow}>
            <View style={styles.amountGroup}>
              <Text style={styles.caption}>You pay</Text>
              <Text accessibilityLabel={'Amount in ' + inputSymbol} accessibilityValue={{ text: amount || '0' }}
                adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.5} style={styles.amount}>{amount || '0'}</Text>
            </View>
            <View style={styles.token}>
              {buy ? <Coin symbol={asset} /> : <StockLogo stock={stock} />}
              <Text style={styles.symbol}>{inputSymbol}</Text>
            </View>
          </View>
          <Text style={exceedsBalance ? styles.invalid : styles.balance}>
            {exceedsBalance ? 'Insufficient ' + inputSymbol : inputBalance !== undefined
              ? 'Available ' + tokenAmount(inputBalance, inputDecimals) + ' ' + inputSymbol
              : walletError ? 'Balance unavailable' : 'Checking balances…'}
          </Text>
          <View style={styles.shortcuts}>
            {shortcuts.map(([percent, label]) => {
              const portion = shortcutBalance * percent / 100n;
              return <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
                disabled={inputLocked || !portion} onPress={() => editAmount(tokenAmount(portion, inputDecimals))}
                style={({ pressed }) => [styles.shortcut, (inputLocked || !portion || pressed) && styles.pressed]}>
                <Text style={styles.shortcutLabel}>{label}</Text>
              </Pressable>;
            })}
          </View>
          {payWithSol && inputBalance !== undefined && <Text style={styles.balance}>
            {shortcutBalance > 0n ? 'Shortcuts reserve 0.005 SOL for fees' : 'Shortcuts need more SOL to leave a fee reserve'}
          </Text>}
          <View style={styles.divider} />
          <View style={styles.assetRow}>
            <View style={styles.amountGroup}>
              <Text style={styles.caption}>Estimated receive</Text>
              <Text adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.5}
                style={quoting ? styles.quoting : styles.receive}>{quote?.expected ?? (quoting ? 'Quoting…' : '—')}</Text>
            </View>
            <View style={styles.token}>
              {buy ? <StockLogo stock={stock} /> : <Coin symbol={asset} />}
              <Text style={styles.symbol}>{outputSymbol}</Text>
            </View>
          </View>
          <View style={styles.review}>
            <QuoteRow label="Minimum received" value={quote ? quote.minimum + ' ' + outputSymbol : '—'} />
            <QuoteRow label={quote?.platformFee ? 'TabStocks fee (1%)' : 'TabStocks fee'}
              value={quote?.platformFee ?? (quote ? '0' : '—')} />
            <QuoteRow label={includesDeposit ? 'Est. base fee + account deposit' : 'Est. base fee'} value={solCost} />
          </View>
        </View>
        <View style={styles.keypad}>
          {keys.map(key => <Pressable key={key} accessibilityRole="button"
            accessibilityLabel={key === '⌫' ? 'Delete digit' : key === '.' ? 'Decimal point' : key}
            disabled={inputLocked} onPress={() => enterKey(key)}
            style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}>
            <Text style={[styles.digit, (key === '⌫' || key === '.') && styles.special]}>{key}</Text>
          </Pressable>)}
        </View>
        {status ? <Message>{statusMessage[status]}</Message> : null}
        {signature && <Text accessibilityRole="link" style={styles.explorer}
          onPress={() => { Linking.openURL('https://explorer.solana.com/tx/' + signature).catch(() => undefined); }}>
          View transaction ↗
        </Text>}
      </ScrollView>
      <View style={styles.footer}>
        {currentQuote?.error && (
          <View style={styles.quoteError}>
            <View style={styles.amountGroup}><Message error>{currentQuote.error}</Message></View>
            {currentQuote.retryable && <Pressable accessibilityRole="button" accessibilityLabel="Retry quote"
              disabled={pending}
              onPress={() => setQuoteRevision(current => current + 1)} style={styles.retry}>
              <Text style={styles.retryLabel}>Retry</Text>
            </Pressable>}
          </View>
        )}
        {status === 'submitted' && signature && !pending ? (
          <Action label="Check status" primary onPress={() => run(() => checkConfirmation(signature), 'Checking Solana…')} />
        ) : (
          <Action label="Swap" primary disabled={!canSwap} onPress={() => {
            if (canSwap) run(submitQuote, 'Waiting for Seeker Wallet and Solana…');
          }} />
        )}
      </View>
    </View>
  );
}

function Coin({ symbol }: { symbol: Settlement }) {
  return <Image accessible={false} importantForAccessibility="no" source={tokenIcons[symbol]} style={styles.coin} />;
}

function QuoteRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.quoteRow}><Text style={styles.caption}>{label}</Text><Text style={styles.quoteValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  trade: { flexShrink: 1, minHeight: 0 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: 16, paddingTop: 2, paddingBottom: 8, gap: 8 },
  currencies: { flexDirection: 'row', gap: 8 },
  currency: {
    ...ui.row, flex: 1, gap: 8, minHeight: 54, paddingHorizontal: 10, paddingVertical: 6,
    backgroundColor: colors.panel, borderRadius: 13, borderWidth: 1, borderColor: colors.border,
  },
  currencyActive: { backgroundColor: '#1b322e', borderColor: '#477b69' },
  currencyText: { flex: 1 },
  symbol: { color: colors.text, fontSize: 14, fontWeight: '700' },
  coin: { width: 24, height: 24, borderRadius: 12 },
  balance: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  invalid: { color: colors.red, fontSize: 12 },
  exchange: {
    backgroundColor: colors.panel, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16, paddingHorizontal: 12, paddingVertical: 9, gap: 5,
  },
  assetRow: { ...ui.between, minHeight: 35 },
  amountGroup: { flex: 1, minWidth: 0 },
  caption: { color: colors.muted, fontSize: 13, fontWeight: '500' },
  amount: { color: colors.text, fontSize: 31, fontWeight: '700', fontVariant: ['tabular-nums'], includeFontPadding: false },
  receive: { color: colors.green, fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'], includeFontPadding: false },
  quoting: { color: colors.muted, fontSize: 24, fontWeight: '600', includeFontPadding: false },
  token: { ...ui.row, gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20, backgroundColor: colors.screen },
  shortcuts: { flexDirection: 'row', gap: 6 },
  shortcut: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  shortcutLabel: {
    color: colors.green, backgroundColor: '#233832', borderRadius: 8, overflow: 'hidden',
    paddingHorizontal: 8, paddingVertical: 6, fontSize: 12, fontWeight: '700', textAlign: 'center', width: '100%',
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 2 },
  keypad: { flexDirection: 'row', flexWrap: 'wrap' },
  key: { width: '33.333%', minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, paddingVertical: 4 },
  keyPressed: { backgroundColor: '#243c33' },
  digit: { color: colors.text, fontVariant: ['tabular-nums'], fontSize: 25, fontWeight: '600' },
  special: { color: colors.muted, fontSize: 22 },
  pressed: { opacity: 0.45 },
  review: { paddingTop: 4, gap: 2 },
  quoteRow: { ...ui.between, minHeight: 18, gap: 8 },
  quoteValue: { ...ui.label, fontSize: 13, flexShrink: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
  quoteError: { ...ui.between, gap: 8 },
  retry: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  retryLabel: { ...ui.label, color: colors.green },
  explorer: { color: colors.green, fontWeight: '600', minHeight: 44, textAlignVertical: 'center' },
  footer: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12, gap: 4 },
});
