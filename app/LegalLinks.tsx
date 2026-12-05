import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, Message, ui } from './interface';

const documents = [
  { label: 'Privacy Policy', url: 'https://tabstocks.app/privacy/' },
  { label: 'Terms of Use', url: 'https://tabstocks.app/terms/' },
];

export function LegalLinks() {
  const [unopenedUrl, setUnopenedUrl] = useState('');

  return (
    <View style={ui.section}>
      <Text accessibilityRole="header" style={ui.heading}>Legal</Text>
      <View>
        {documents.map(({ label, url }) => (
          <Pressable
            key={url}
            accessibilityRole="link"
            accessibilityLabel={label}
            accessibilityHint="Opens in your browser"
            onPress={() => {
              setUnopenedUrl('');
              Linking.openURL(url).catch(() => setUnopenedUrl(url));
            }}
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          >
            <Text style={styles.label}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {unopenedUrl ? <Message error>Could not open the link. Visit {unopenedUrl} in your browser.</Message> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 48, justifyContent: 'center', paddingVertical: 8 },
  label: { color: colors.green, fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  pressed: { opacity: 0.72 },
});
