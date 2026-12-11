import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let readInitialPreference = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
      readInitialPreference = false;
      setReduceMotion(enabled);
    });
    AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (readInitialPreference) setReduceMotion(enabled);
    }).catch(() => undefined);
    return () => {
      readInitialPreference = false;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
}
