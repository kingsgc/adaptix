import { ThemeProvider as StyledThemeProvider } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { useTheme } from '../context/ThemeContext';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { theme, colors } = useTheme();

  return (
    <StyledThemeProvider value={{
      dark: theme === 'dark',
      colors: {
        primary: colors.primary,
        background: colors.background,
        card: colors.card,
        text: colors.text,
        border: colors.border,
        notification: colors.notification,
      },
      fonts: {
        regular: {
          fontFamily: 'System',
          fontWeight: '400',
        },
        medium: {
          fontFamily: 'System',
          fontWeight: '500',
        },
        bold: {
          fontFamily: 'System',
          fontWeight: '700',
        },
        heavy: {
          fontFamily: 'System',
          fontWeight: '900',
        },
      },
    }}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      {children}
    </StyledThemeProvider>
  );
}

// Removed re-export of darkColors and lightColors since they are not exported from ThemeContext