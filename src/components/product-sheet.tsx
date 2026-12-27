import { Ionicons } from '@expo/vector-icons';
import { type ReactNode, useEffect, useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

export function useProductPhotoHeight() {
  const { height, width } = useWindowDimensions();
  return Math.round(Math.min(height * 0.345, width * 0.8, 340));
}

export function ProductSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const offset = useRef(new Animated.Value(0)).current;
  const { height } = useWindowDimensions();
  const sheetHeight = Math.round(Math.min(height * 0.92, Math.max(440, height * 0.685)));
  useEffect(() => {
    offset.setValue(sheetHeight);
    const animation = Animated.timing(offset, { toValue: 0, duration: 230, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [offset, sheetHeight]);

  const reset = () => Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start();
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && g.dy > Math.abs(g.dx),
    onPanResponderMove: (_, g) => offset.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 80 || g.vy > 0.8) onClose();
      else reset();
    },
    onPanResponderTerminate: reset,
  });

  return (
    <View style={styles.overlay} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View style={[styles.sheet, { height: sheetHeight, transform: [{ translateY: offset }] }]}>
        {children}
        <View style={styles.handleArea} {...pan.panHandlers}>
          <View style={styles.handle} />
        </View>
        <View pointerEvents="box-none" style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={onClose} style={styles.close}>
            <Ionicons name="close" size={22} color="#242424" />
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { width: '100%', alignSelf: 'center', maxWidth: 560, backgroundColor: 'white',
    borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  handleArea: { position: 'absolute', top: 0, alignSelf: 'center', width: '55%', height: 36, alignItems: 'center' },
  handle: { width: 46, height: 4, marginTop: 9, backgroundColor: '#FFFFFFDD', borderRadius: 2 },
  controls: { ...StyleSheet.absoluteFill, direction: 'ltr', alignItems: 'flex-end', padding: 16 },
  close: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'white' },
});
