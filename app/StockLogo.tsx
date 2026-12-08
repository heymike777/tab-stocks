import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { Stock } from './api';
import { colors } from './interface';

export function StockLogo({ stock, large = false }: { stock: Stock; large?: boolean }) {
  const image = stock.image?.startsWith('https://') ? stock.image : undefined;
  const [failedImage, setFailedImage] = useState<string>();

  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.logo, large && styles.large]}>
      <Text style={[styles.initials, large && styles.largeInitials]}>{stock.ticker.slice(0, 2).toUpperCase()}</Text>
      {image && image !== failedImage && (
        <Image source={{ uri: image }} onError={() => setFailedImage(image)} style={styles.image} resizeMode="cover" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  logo: {
    width: 31, height: 31, borderRadius: 10, backgroundColor: '#253944',
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  large: { width: 40, height: 40, borderRadius: 12 },
  initials: { color: colors.green, fontWeight: '700', fontSize: 12 },
  largeInitials: { fontSize: 14 },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
});
