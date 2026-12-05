import { useState } from 'react';
import { Linking, Text, TextInput, View } from 'react-native';
import { api, type Stock } from './api';
import { Action, colors, Message, ui } from './interface';
import { signTestTransaction, signWalletTransaction, type WalletSession } from './wallet';

const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const maxAmount = 18446744073709551615n;

type Quote = {
  transaction: string;
  orderToken: string;
  expected: string;
  minimum: string;
  outputSymbol: string;
  expires: number;
};

function baseUnits(input: string, decimals: number) {
  const match = input.trim().replace(',', '.').match(/^(\d+)(?:\.(\d+))?$/);
  const fraction = match?.[2] ?? '';
  if (!match || fraction.length > decimals) throw new Error('Enter a valid amount with at most ' + decimals + ' decimal places.');
  const result = BigInt(match[1] + fraction.padEnd(decimals, '0'));
  if (!result || result > maxAmount) throw new Error('Enter a positive amount within the supported range.');
  return result.toString();
}

function tokenAmount(amount: string, decimals: number) {
  if (!/^\d+$/.test(amount)) throw new Error('Jupiter returned an invalid quote amount.');
  if (decimals === 0) return amount;
  const padded = amount.padStart(decimals + 1, '0');
  const fraction = padded.slice(-decimals).replace(/0+$/, '');
  return padded.slice(0, -decimals) + (fraction ? '.' + fraction : '');
}

export function Trade({ stock, session, token, pending, run, onSession }: {
  stock: Stock;
  session: WalletSession;
  token: string;
  pending: boolean;
  run: (action: () => Promise<void>, label: string) => void;
  onSession: (session: WalletSession) => void;
}) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [amount, setAmount] = useState('');
  const [quote, setQuote] = useState<Quote>();
  const [status, setStatus] = useState('');
  const [signature, setSignature] = useState<string>();
  const inputSymbol = side === 'buy' ? 'USDC' : stock.ticker;

  function reset() {
    setQuote(undefined);
    setStatus('');
    setSignature(undefined);
  }

  async function loadQuote() {
    reset();
    const meta = await api.metadata(stock.mint);
    if (meta.mint !== stock.mint || !Number.isInteger(meta.decimals) || meta.decimals < 0 || meta.decimals > 255) {
      throw new Error('Could not verify the token precision.');
    }
    const inputMint = side === 'buy' ? usdc : stock.mint;
    const outputMint = side === 'buy' ? stock.mint : usdc;
    const inputAmount = baseUnits(amount, side === 'buy' ? 6 : meta.decimals);
    const outputDecimals = side === 'buy' ? meta.decimals : 6;
    const order = await api.order(token, { inputMint, outputMint, amount: inputAmount });
    if (!order.transaction || !order.orderToken) {
      throw new Error(order.errorMessage || order.error || 'Jupiter could not build a transaction for this wallet and amount.');
    }
    if (order.inputMint !== inputMint || order.outputMint !== outputMint || order.taker !== session.address ||
      order.inAmount !== inputAmount || order.swapMode !== 'ExactIn' ||
      !order.outAmount || !order.otherAmountThreshold) {
      throw new Error('The quote does not match your requested swap.');
    }
    const expiry = order.expireAt ? Date.parse(order.expireAt) : NaN;
    setQuote({
      transaction: order.transaction,
      orderToken: order.orderToken,
      expected: tokenAmount(order.outAmount, outputDecimals),
      minimum: tokenAmount(order.otherAmountThreshold, outputDecimals),
      outputSymbol: side === 'buy' ? stock.ticker : 'USDC',
      expires: Number.isFinite(expiry) ? Math.min(expiry, Date.now() + 110000) : Date.now() + 110000,
    });
  }

  async function submitQuote() {
    if (!quote) return;
    if (Date.now() >= quote.expires) {
      setQuote(undefined);
      throw new Error('This quote expired. Get a fresh quote.');
    }
    const { session: updated, signedTransaction } = await signWalletTransaction(session, quote.transaction);
    onSession(updated);
    setQuote(undefined);
    if (Date.now() >= quote.expires) throw new Error('The quote expired while signing. Get a fresh quote.');
    let result;
    try {
      result = await api.execute(token, quote.orderToken, signedTransaction);
    } catch (error) {
      setStatus('Check your wallet activity before requesting another swap.');
      throw error;
    }
    if (result.signature && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(result.signature)) {
      setSignature(result.signature);
    }
    if (result.status !== 'Success') throw new Error(result.error || 'Jupiter could not complete the swap. Check your wallet activity.');
    setStatus('Swap confirmed by Jupiter.');
  }

  return (
    <View style={ui.section}>
      <Text accessibilityRole="header" style={ui.heading}>Swap with Jupiter</Text>
      <View style={ui.row}>
        <Action label="Buy" selected={side === 'buy'} disabled={pending} onPress={() => { reset(); setSide('buy'); }} />
        <Action label="Sell" selected={side === 'sell'} disabled={pending} onPress={() => { reset(); setSide('sell'); }} />
      </View>
      <TextInput
        accessibilityLabel={'Amount in ' + inputSymbol}
        placeholder={'Amount in ' + inputSymbol}
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
        editable={!pending}
        value={amount}
        onChangeText={value => { reset(); setAmount(value); }}
        style={ui.input}
      />
      <Action label="Get quote" disabled={pending || !amount.trim()} onPress={() => run(loadQuote, 'Getting quote…')} />
      {quote && (
        <>
          <Text style={ui.label}>Estimated {quote.expected} {quote.outputSymbol}</Text>
          <Text style={ui.detail}>Minimum {quote.minimum} {quote.outputSymbol}</Text>
          <Action label="Sign and submit swap" primary disabled={pending} onPress={() => run(submitQuote, 'Waiting for wallet and Jupiter…')} />
        </>
      )}
      <Action
        label="Test wallet signature"
        disabled={pending}
        onPress={() => run(async () => {
          reset();
          onSession(await signTestTransaction(session));
          setStatus('Test transaction signed. Funds were not moved.');
        }, 'Waiting for wallet…')}
      />
      {status ? <Message>{status}</Message> : null}
      {signature && <Text
        accessibilityRole="link"
        style={ui.label}
        onPress={() => { Linking.openURL('https://explorer.solana.com/tx/' + signature).catch(() => undefined); }}
      >
        View transaction
      </Text>}
    </View>
  );
}
