import { useFonts } from 'expo-font';
import { Stack, ErrorBoundary } from 'expo-router';
import 'react-native-reanimated';

import { ThemeProvider as AppThemeProvider } from '@/context/ThemeContext';
import { AuthProvider } from '@/context/AuthContext';
import { CharacterProvider } from '@/context/CharacterContext';
import { ChatProvider } from '@/context/ChatContext';
import { ThemeProvider as NavigationThemeProvider } from '@/components/ThemeProvider';

export { ErrorBoundary };

export default function RootLayout() {
  const [loaded] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  if (!loaded) {
    // Async font loading only occurs in development.
    return null;
  }

  return (
    <AppThemeProvider>
      <AuthProvider>
        <CharacterProvider>
          <ChatProvider>
            <NavigationThemeProvider>
              <Stack>
                <Stack.Screen name="(drawer)" options={{ headerShown: false }} />
                <Stack.Screen name="+not-found" />
              </Stack>
            </NavigationThemeProvider>
          </ChatProvider>
        </CharacterProvider>
      </AuthProvider>
    </AppThemeProvider>
  );
}
