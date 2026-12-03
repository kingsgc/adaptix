import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';

export type Theme = 'light' | 'dark' | 'slate' | 'sand';

type ThemeColors = {
  background: string;
  card: string;
  text: string;
  border: string;
  primary: string;
  notification: string;
  secondaryText: string;
  inputBackground: string;
  shadow: string;
  placeholder: string;
  accent: string;
  accentSecondary: string;
  gradientPrimary: string[];
  gradientSecondary: string[];
  glass: string;
  surface: string;
  surfaceAlt: string;
};

export type ThemeContextType = {
  theme: Theme;
  colors: ThemeColors;
  isDark: boolean;
  toggleTheme: () => Promise<void>;
  setTheme: (theme: Theme) => Promise<void>;
  availableThemes: { id: Theme; label: string }[];
};

const lightColors: ThemeColors = {
  background: '#FAFAFC',
  card: '#FFFFFF',
  text: '#0F172A',
  border: '#E2E8F0',
  primary: '#4F46E5',
  notification: '#EF4444',
  secondaryText: '#64748B',
  inputBackground: '#F1F5F9',
  shadow: 'rgba(15, 23, 42, 0.08)',
  placeholder: '#94A3B8',
  accent: '#7C3AED',
  accentSecondary: '#EC4899',
  gradientPrimary: ['#4F46E5', '#7C3AED'],
  gradientSecondary: ['#38BDF8', '#818CF8'],
  glass: 'rgba(255, 255, 255, 0.65)',
  surface: '#EEF2FF',
  surfaceAlt: '#FAF5FF',
};

const darkColors: ThemeColors = {
  background: '#0B0F19',
  card: '#161B22',
  text: '#F8FAFC',
  border: '#1E293B',
  primary: '#6366F1',
  notification: '#F87171',
  secondaryText: '#94A3B8',
  inputBackground: '#1E293B',
  shadow: 'rgba(0, 0, 0, 0.4)',
  placeholder: '#64748B',
  accent: '#A78BFA',
  accentSecondary: '#F472B6',
  gradientPrimary: ['#312E81', '#4C1D95'],
  gradientSecondary: ['#0C4A6E', '#1E3A8A'],
  glass: 'rgba(15, 23, 42, 0.65)',
  surface: '#1E1B4B',
  surfaceAlt: '#312E81',
};

const slateColors: ThemeColors = {
  background: '#0F172A',
  card: '#111827',
  text: '#E5EEF8',
  border: '#243244',
  primary: '#38BDF8',
  notification: '#FB7185',
  secondaryText: '#94A3B8',
  inputBackground: '#172033',
  shadow: 'rgba(0, 0, 0, 0.45)',
  placeholder: '#64748B',
  accent: '#22D3EE',
  accentSecondary: '#60A5FA',
  gradientPrimary: ['#0F172A', '#1D4ED8'],
  gradientSecondary: ['#155E75', '#0F172A'],
  glass: 'rgba(15, 23, 42, 0.78)',
  surface: '#10233B',
  surfaceAlt: '#1E3A5F',
};

const sandColors: ThemeColors = {
  background: '#F6F1E8',
  card: '#FFF9F1',
  text: '#352719',
  border: '#E8DCCB',
  primary: '#B45309',
  notification: '#DC2626',
  secondaryText: '#7C5E3B',
  inputBackground: '#F2E7D8',
  shadow: 'rgba(79, 54, 28, 0.12)',
  placeholder: '#B08968',
  accent: '#D97706',
  accentSecondary: '#C2410C',
  gradientPrimary: ['#B45309', '#F59E0B'],
  gradientSecondary: ['#FDE68A', '#FED7AA'],
  glass: 'rgba(255, 249, 241, 0.72)',
  surface: '#FDEBD3',
  surfaceAlt: '#F5DFC2',
};

const THEME_STORAGE_KEY = '@app_theme';
const availableThemes = [
  { id: 'light' as Theme, label: 'Paper' },
  { id: 'dark' as Theme, label: 'Midnight' },
  { id: 'slate' as Theme, label: 'Slate' },
  { id: 'sand' as Theme, label: 'Sand' },
];

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const systemColorScheme = useColorScheme();
  const [theme, setThemeState] = useState<Theme>('sand');
  const [isReady, setIsReady] = useState(false);

  // Load saved theme or use system preference
  useEffect(() => {
    const loadTheme = async () => {
      try {
        const savedTheme = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'slate' || savedTheme === 'sand') {
          setThemeState(savedTheme);
        } else if (systemColorScheme === 'dark') {
          setThemeState('dark');
        } else {
          setThemeState('sand');
        }
      } catch (error) {
        console.error('Failed to load theme', error);
      } finally {
        setIsReady(true);
      }
    };

    loadTheme();
  }, [systemColorScheme]);

  const setTheme = async (newTheme: Theme) => {
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, newTheme);
      setThemeState(newTheme);
    } catch (error) {
      console.error('Failed to save theme', error);
    }
  };

  const toggleTheme = async () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    await setTheme(newTheme);
  };

  const colors =
    theme === 'dark'
      ? darkColors
      : theme === 'slate'
        ? slateColors
        : theme === 'sand'
          ? sandColors
          : lightColors;

  const isDark = theme === 'dark' || theme === 'slate';

  // Don't render until theme is loaded to avoid flash of wrong theme
  if (!isReady) {
    return null;
  }

  return (
    <ThemeContext.Provider value={{ theme, colors, isDark, toggleTheme, setTheme, availableThemes }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
