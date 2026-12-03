import React from 'react';
import { TouchableOpacity, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ACCENT_GRADIENT } from '../theme';

interface Props {
  onPress: () => void;
  disabled?: boolean;
  style?: ViewStyle;
  activeOpacity?: number;
  children: React.ReactNode;
}

export default function GradientButton({ onPress, disabled, style, activeOpacity = 0.8, children }: Props) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={activeOpacity}
      style={{ opacity: disabled ? 0.45 : 1, alignSelf: 'stretch' }}
    >
      <LinearGradient
        colors={ACCENT_GRADIENT}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[{ alignItems: 'center', justifyContent: 'center' }, style]}
      >
        {children}
      </LinearGradient>
    </TouchableOpacity>
  );
}
