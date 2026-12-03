import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Drawer } from 'expo-router/drawer';
import { useColorScheme } from '@/hooks/useColorScheme';
import { Colors } from '@/constants/Colors';
import { AppDrawerContent } from '@/components/Chat/AppDrawerContent';

export default function DrawerLayout() {
  const colorScheme = useColorScheme();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Drawer
        drawerContent={(props) => <AppDrawerContent {...props} />}
        screenOptions={{
          headerShown: false,
          drawerActiveTintColor: Colors[colorScheme ?? 'light'].tint,
          drawerStyle: {
            width: '80%',
          },
        }}
      >
        <Drawer.Screen
          name="index"
          options={{
            title: 'Chat',
          }}
        />
      </Drawer>
    </GestureHandlerRootView>
  );
}
