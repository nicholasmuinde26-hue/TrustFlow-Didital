import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

type Props = { name: string; color: string; size?: number; boxSize?: number; radius?: number };

export default function AreaIcon({ name, color, size = 20, boxSize = 40, radius = 13 }: Props) {
  const bg = `${color}1a`; // 10% opacity tint
  return (
    <View style={[styles.box, { width: boxSize, height: boxSize, borderRadius: radius, backgroundColor: bg }]}>
      <Ionicons name={name as any} size={size} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
});
