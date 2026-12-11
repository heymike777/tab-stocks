import { Linking, StyleSheet, Switch, Text, View } from 'react-native';
import type { useAnalyticsPreference } from './analytics';
import { colors, Message, ui } from './interface';

type Options = ReturnType<typeof useAnalyticsPreference>;

export function AnalyticsSetting({ preference, choose, saving, failed }: Options) {
  if (preference === 'loading' || preference === 'unavailable') return null;
  return (
    <View style={ui.section}>
      <View style={ui.between}>
        <Text style={[ui.label, ui.fill]}>Share usage analytics</Text>
        <Switch
          accessibilityLabel="Share usage analytics"
          value={preference === 'enabled'}
          disabled={saving}
          trackColor={{ true: colors.green }}
          onValueChange={enabled => { choose(enabled); }}
        />
      </View>
      <Text style={ui.detail}>Share feature usage with Firebase Analytics to help improve TabStocks.</Text>
      <Text accessibilityRole="link" style={styles.policyLink} onPress={() => {
        Linking.openURL('https://tabstocks.app/privacy/#usage-analytics').catch(() => undefined);
      }}>Privacy Policy</Text>
      {failed && <Message error>Could not save your preference. Try again.</Message>}
    </View>
  );
}

const styles = StyleSheet.create({
  policyLink: { ...ui.detail, color: colors.green, textDecorationLine: 'underline' },
});
