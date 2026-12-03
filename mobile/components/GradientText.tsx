import React, { useState } from 'react';
import { TextStyle, View, Text } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';
import { ACCENT_GRADIENT } from '../theme';

interface Props {
  style?: TextStyle | TextStyle[];
  children: string;
}

export default function GradientText({ style, children }: Props) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const flatStyle: TextStyle = Array.isArray(style)
    ? Object.assign({}, ...style)
    : style || {};

  const { fontSize = 16, fontWeight, letterSpacing } = flatStyle;

  return (
    <View>
      {/* Invisible Text used only to measure natural dimensions */}
      <Text
        style={[flatStyle, { opacity: 0, position: 'absolute' }]}
        onLayout={e => {
          const { width, height } = e.nativeEvent.layout;
          setSize({ width: Math.ceil(width) + 4, height: Math.ceil(height) + 4 });
        }}
      >
        {children}
      </Text>

      {size && (
        <Svg width={size.width} height={size.height}>
          <Defs>
            <LinearGradient id="tg" x1="0" y1="0" x2="1" y2="0">
              {ACCENT_GRADIENT.map((color, i) => (
                <Stop
                  key={i}
                  offset={`${(i / (ACCENT_GRADIENT.length - 1)) * 100}%`}
                  stopColor={color}
                />
              ))}
            </LinearGradient>
          </Defs>
          <SvgText
            fill="url(#tg)"
            fontSize={fontSize as number}
            fontWeight={fontWeight as string}
            letterSpacing={letterSpacing as number}
            x={size.width / 2}
            y={(fontSize as number) * 1.05}
            textAnchor="middle"
          >
            {children}
          </SvgText>
        </Svg>
      )}
    </View>
  );
}
