import React from 'react';
import { Image, ImageStyle, StyleProp } from 'react-native';
import { useTheme } from '../theme/useTheme';

// VeriCircle brand assets — same lockups the web app uses
// (frontend public/vericircle-logo-*.png). Light surfaces get the
// gradient lockup; dark surfaces get the white knockout.
const LOGO_LIGHT = require('../../assets/images/vericircle-logo-lockup.png');
const LOGO_DARK = require('../../assets/images/vericircle-logo-light.png');
const ICON = require('../../assets/images/vericircle-icon.png');

// Intrinsic aspect ratios of the source PNGs
const LOCKUP_RATIO = 1475 / 461;
const DARK_RATIO = 1536 / 1024;

export function BrandLogo({ height = 48, style }: { height?: number; style?: StyleProp<ImageStyle> }) {
  const { isDark } = useTheme();
  return (
    <Image
      source={isDark ? LOGO_DARK : LOGO_LIGHT}
      style={[{ height, width: height * (isDark ? DARK_RATIO : LOCKUP_RATIO) }, style]}
      resizeMode="contain"
      accessibilityLabel="VeriCircle"
    />
  );
}

export function BrandIcon({ size = 48, style }: { size?: number; style?: StyleProp<ImageStyle> }) {
  return (
    <Image
      source={ICON}
      style={[{ width: size, height: size }, style]}
      resizeMode="cover"
      accessibilityLabel="VeriCircle"
    />
  );
}
