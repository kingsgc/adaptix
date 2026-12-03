import React from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, SafeAreaView } from 'react-native';
import { DrawerContentScrollView } from '@react-navigation/drawer';
import { useChat } from '@/context/ChatContext';
import { useCharacter } from '@/context/CharacterContext';
import { defaultCharacters } from '@/lib/defaultCharacters';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { useRouter } from 'expo-router';
import { useColorScheme } from '@/hooks/useColorScheme';

export function AppDrawerContent(props: any) {
  const { history, startNewChat, credits, openChat, currentChatId } = useChat();
  const { activeCharacter, setActiveCharacter } = useCharacter();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  const handleNewChat = () => {
    startNewChat();
    props.navigation.closeDrawer();
  };

  const handleOpenChat = (id: string) => {
    openChat(id);
    props.navigation.closeDrawer();
  };

  const handleSelectPersona = (persona: any) => {
    setActiveCharacter(persona);
    startNewChat(persona);
    props.navigation.closeDrawer();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: isDark ? '#1C1C1E' : '#F2F2F7' }}>
      <DrawerContentScrollView {...props} contentContainerStyle={{ paddingTop: 10 }}>
        <TouchableOpacity style={styles.newChatBtn} onPress={handleNewChat}>
          <IconSymbol name="plus" size={24} color="#FFF" />
          <ThemedText style={{ color: '#FFF', fontWeight: 'bold' }}>New Chat</ThemedText>
        </TouchableOpacity>

        <View style={styles.section}>
          <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>Recent Chats</ThemedText>
          {history.length === 0 ? (
            <ThemedText style={styles.emptyText}>No recent chats</ThemedText>
          ) : (
            history.map((chat) => (
              <TouchableOpacity
                key={chat.id}
                style={[styles.chatItem, currentChatId === chat.id && styles.activeItem]}
                onPress={() => handleOpenChat(chat.id)}
              >
                <IconSymbol name="chatbubble-outline" size={20} color={isDark ? '#A1A1AA' : '#52525B'} />
                <ThemedText numberOfLines={1} style={styles.chatTitle}>
                  {chat.title || 'New Chat'}
                </ThemedText>
              </TouchableOpacity>
            ))
          )}
        </View>

        <View style={styles.section}>
          <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>Personalities</ThemedText>
          {defaultCharacters.map((char) => (
            <TouchableOpacity
              key={char.name}
              style={[
                styles.chatItem,
                activeCharacter?.name === char.name && styles.activeItem
              ]}
              onPress={() => handleSelectPersona(char)}
            >
              <View style={[styles.avatar, { backgroundColor: char.color }]}>
                <ThemedText style={styles.avatarText}>{char.name.charAt(0)}</ThemedText>
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText style={styles.chatTitle}>{char.name}</ThemedText>
                <ThemedText style={styles.subtitle} numberOfLines={1}>{char.role}</ThemedText>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </DrawerContentScrollView>

      <View style={styles.footer}>
        <ThemedText style={styles.creditsText}>Daily Coins: {credits}</ThemedText>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  newChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10A37F',
    marginHorizontal: 16,
    padding: 12,
    borderRadius: 8,
    gap: 8,
    marginBottom: 20,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginHorizontal: 16,
    marginBottom: 8,
    fontSize: 12,
    textTransform: 'uppercase',
    color: '#888',
  },
  chatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 12,
  },
  activeItem: {
    backgroundColor: 'rgba(150, 150, 150, 0.15)',
  },
  chatTitle: {
    fontSize: 15,
    flex: 1,
  },
  subtitle: {
    fontSize: 12,
    color: '#888',
  },
  emptyText: {
    marginHorizontal: 16,
    color: '#888',
    fontStyle: 'italic',
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#FFF',
    fontWeight: 'bold',
    fontSize: 16,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(150, 150, 150, 0.2)',
  },
  creditsText: {
    fontWeight: 'bold',
    color: '#EAB308',
  },
});
