import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import type { AlertInput, PriceAlert, Stock } from './api';
import { Action, colors, Message, ui, usd } from './interface';

export function AlertForm({ mint, pending, onCreate }: {
  mint: string;
  pending: boolean;
  onCreate: (input: AlertInput) => void;
}) {
  const [direction, setDirection] = useState<AlertInput['direction']>('above');
  const [threshold, setThreshold] = useState('');
  const value = Number(threshold.trim().replace(',', '.'));
  const valid = /^\d+(?:[.,]\d+)?$/.test(threshold.trim()) && value > 0 && value <= 10000000;
  return (
    <View style={ui.section}>
      <Text accessibilityRole="header" style={ui.heading}>Price alert</Text>
      <View style={ui.row}>
        <Action label="Above" selected={direction === 'above'} disabled={pending} onPress={() => setDirection('above')} />
        <Action label="Below" selected={direction === 'below'} disabled={pending} onPress={() => setDirection('below')} />
      </View>
      <TextInput
        accessibilityLabel="Price threshold in USD"
        placeholder="Price threshold in USD"
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
        editable={!pending}
        value={threshold}
        onChangeText={setThreshold}
        style={ui.input}
      />
      <Action label="Create alert" disabled={pending || !valid} onPress={() => onCreate({ mint, direction, threshold: value })} />
    </View>
  );
}

export function AlertList({ alerts, stocks, pending, onOpen, onDelete }: {
  alerts: PriceAlert[];
  stocks: Stock[];
  pending: boolean;
  onOpen: (mint: string) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <View style={ui.section}>
      <Text accessibilityRole="header" style={ui.heading}>Price alerts</Text>
      {!alerts.length && <Message>No price alerts. Open a stock to create one.</Message>}
      {alerts.map(alert => {
        const stock = stocks.find(item => item.mint === alert.mint);
        return (
          <View key={alert.id} style={ui.between}>
            <View style={ui.fill}>
              <Text
                accessibilityRole={stock ? 'button' : undefined}
                onPress={stock ? () => onOpen(alert.mint) : undefined}
                style={ui.label}
              >
                {stock?.ticker ?? alert.mint.slice(0, 8)} {alert.direction} {usd.format(alert.threshold)}
              </Text>
              <Text style={ui.detail}>{alert.triggeredAt ? 'Triggered' : 'Active'}</Text>
            </View>
            <Action label="Remove" disabled={pending} onPress={() => onDelete(alert.id)} />
          </View>
        );
      })}
    </View>
  );
}
