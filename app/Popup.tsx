import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable,
  StyleSheet, View, type StyleProp, type ViewStyle,
} from 'react-native';

const restingScale = 1;
const hiddenScale = 0.88;

export function Popup({ children, onClose, closeDisabled, placement = 'center', panelStyle }: {
  children: (dismiss: () => void) => ReactNode;
  onClose: () => void | false;
  closeDisabled?: boolean;
  placement?: 'center' | 'bottom';
  panelStyle?: StyleProp<ViewStyle>;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(hiddenScale));
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const mounted = useRef(true);
  const reduceMotion = useRef(false);
  const animation = useRef<Animated.CompositeAnimation | null>(null);
  const panelOpacity = useMemo(() => opacity.interpolate({
    inputRange: [0, 0.65, 1],
    outputRange: [0, 1, 1],
    extrapolate: 'clamp',
  }), [opacity]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      animation.current?.stop();
    };
  }, []);

  function show() {
    const fade = Animated.timing(opacity, { toValue: 1, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    if (reduceMotion.current) {
      scale.setValue(restingScale);
      animation.current = fade;
    } else {
      animation.current = Animated.parallel([
        fade,
        Animated.spring(scale, { toValue: restingScale, stiffness: 300, damping: 17, mass: 0.72, useNativeDriver: true }),
      ]);
    }
    animation.current.start();
  }

  async function onShow() {
    const preferred = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
    if (!mounted.current || closingRef.current) return;
    reduceMotion.current = preferred;
    show();
  }

  function dismiss() {
    if (closeDisabled || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    animation.current?.stop();
    const fade = Animated.timing(opacity, { toValue: 0, duration: 150, easing: Easing.in(Easing.quad), useNativeDriver: true });
    animation.current = reduceMotion.current ? fade : Animated.parallel([
      fade,
      Animated.timing(scale, { toValue: 0.96, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]);
    animation.current.start(({ finished }) => {
      if (!finished || !mounted.current) return;
      if (onClose() === false) {
        closingRef.current = false;
        setClosing(false);
        show();
      }
    });
  }

  const bottom = placement === 'bottom';
  return (
    <Modal transparent animationType="none" onShow={onShow} onRequestClose={dismiss} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.overlay}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, { opacity }]} />
        <Pressable accessible={false} importantForAccessibility="no" disabled={closeDisabled || closing} onPress={dismiss} style={StyleSheet.absoluteFill} />
        <KeyboardAvoidingView
          pointerEvents="box-none"
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.positioner, bottom && styles.bottom]}
        >
          <Animated.View
            accessibilityViewIsModal
            pointerEvents={closing ? 'none' : 'auto'}
            style={[panelStyle, bottom && styles.bottomOrigin, { opacity: panelOpacity, transform: [{ scale }] }]}
          >
            {children(dismiss)}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  backdrop: { backgroundColor: '#05090eb5' },
  positioner: { flex: 1, justifyContent: 'center' },
  bottom: { justifyContent: 'flex-end' },
  bottomOrigin: { transformOrigin: 'center bottom' },
});
