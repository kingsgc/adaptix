import { ImageStyle, StyleSheet, TextStyle, ViewStyle } from 'react-native';
import { useTheme } from '../context/ThemeContext';

interface Styles {
  container: ViewStyle;
  screen: ViewStyle;
  text: TextStyle;
  card: ViewStyle;
  input: TextStyle;
  button: ViewStyle;
  buttonText: TextStyle;
  tabBar: ViewStyle;
  tabBarLabel: TextStyle;
  avatar: ImageStyle;
  header: ViewStyle;
  section: ViewStyle;
  item: ViewStyle;
  itemLeft: ViewStyle;
  icon: ViewStyle;
  divider: ViewStyle;
  deleteButton: ViewStyle;
  cardHeader: ViewStyle;
  cardContent: ViewStyle;
  cardTitle: TextStyle;
  cardSubtitle: TextStyle;
  infoRow: ViewStyle;
  infoText: TextStyle;
  avatarContainer: ViewStyle;
  avatarText: TextStyle;
  tagsContainer: ViewStyle;
  tag: ViewStyle;
  tagText: TextStyle;
  listContainer: ViewStyle;
  searchContainer: ViewStyle;
  contentContainer: ViewStyle;
  headerContent: ViewStyle;
  headerTitle: TextStyle;
  headerSubtitle: TextStyle;
  backButton: ViewStyle;
  newChatButton: ViewStyle;
  messageBubble: ViewStyle;
  userBubble: ViewStyle;
  aiBubble: ViewStyle;
  messageText: TextStyle;
  keyboardAvoidingView: ViewStyle;
  inputContainer: ViewStyle;
  sendButton: ViewStyle;
}

export const useThemeStyles = () => {
  const { colors, isDark } = useTheme();

  // Return default styles if colors are not yet loaded
  if (!colors) {
    return StyleSheet.create({
      container: {
        flex: 1,
        backgroundColor: '#FFFFFF',
        padding: 16,
      },
      screen: {
        flex: 1,
        backgroundColor: '#FFFFFF',
      },
      text: {
        color: '#000000',
        fontSize: 16,
        fontWeight: '400' as const,
      },
      card: {
        backgroundColor: '#FFFFFF',
        padding: 16,
        marginBottom: 16,
        borderRadius: 12,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      cardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
      },
      cardContent: {
        marginTop: 8,
        gap: 8,
      },
      cardTitle: {
        fontSize: 16,
        fontWeight: '600',
        marginBottom: 2,
      },
      cardSubtitle: {
        fontSize: 13,
        opacity: 0.8,
      },
      infoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      },
      infoText: {
        fontSize: 13,
        flex: 1,
      },
      avatarContainer: {
        width: 40,
        height: 40,
        borderRadius: 20,
        overflow: 'hidden',
        justifyContent: 'center',
        alignItems: 'center',
      },
      avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        justifyContent: 'center',
        alignItems: 'center',
      },
      avatarText: {
        color: '#000000',
        fontWeight: '700',
        fontSize: 16,
      },
      tagsContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginTop: 12,
      },
      tag: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 12,
        alignSelf: 'flex-start',
      },
      tagText: {
        fontSize: 12,
        fontWeight: '500',
      },
      input: {
        backgroundColor: '#FFFFFF',
        color: '#000000',
        borderRadius: 8,
        padding: 12,
        marginVertical: 8,
      },
      button: {
        backgroundColor: '#007AFF',
        padding: 16,
        borderRadius: 8,
        alignItems: 'center',
        marginVertical: 8,
      },
      buttonText: {
        color: '#FFFFFF',
        fontWeight: '600',
      },
      tabBar: {
        backgroundColor: '#FFFFFF',
        borderTopColor: '#CCCCCC',
      },
      tabBarLabel: {
        color: '#000000',
      },
      header: {
        alignItems: 'center',
        paddingVertical: 24,
        marginBottom: 16,
      },
      section: {
        backgroundColor: '#FFFFFF',
        borderRadius: 12,
        padding: 16,
        marginHorizontal: 16,
      },
      item: {},
      itemLeft: {},
      icon: {
        marginRight: 12,
      },
      divider: {
        height: 1,
        width: '100%',
      },
      deleteButton: {
        padding: 4,
        marginLeft: 8,
      },
      listContainer: {
        flex: 1,
        marginTop: 10,
      },
      searchContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderRadius: 8,
        paddingHorizontal: 12,
        marginBottom: 16,
      },
      contentContainer: {
        flexGrow: 1,
        paddingBottom: 20,
      },
      headerContent: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 15,
      },
      headerTitle: {
        color: 'white',
        fontSize: 18,
        fontWeight: '600',
        flex: 1,
        textAlign: 'center',
        marginHorizontal: 10,
      },
      backButton: {
        padding: 5,
      },
      newChatButton: {
        padding: 5,
      },
      messageBubble: {
        maxWidth: '80%',
        padding: 12,
        borderRadius: 15,
        marginBottom: 10,
      },
      userBubble: {
        alignSelf: 'flex-end',
        borderBottomRightRadius: 0,
      },
      aiBubble: {
        backgroundColor: '#FFFFFF',
        borderBottomLeftRadius: 0,
        alignSelf: 'flex-start',
      },
      messageText: {
        fontSize: 16,
        lineHeight: 22,
      },
      keyboardAvoidingView: {
        flex: 1,
        position: 'relative',
      },
      inputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 15,
        borderTopWidth: 1,
        borderTopColor: '#CCCCCC',
        backgroundColor: '#FFFFFF',
      },
      sendButton: {
        width: 46,
        height: 46,
        borderRadius: 23,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'transparent',
      },
    });
  }

  const styles = StyleSheet.create({
    ...createThemedStyles(colors),
    contentContainer: {
      flexGrow: 1,
      paddingBottom: 20,
    },
    header: {
      paddingTop: 50,
      paddingBottom: 15,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.primary,
    },
    headerContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 15,
    },
    headerTitle: {
      color: 'white',
      fontSize: 18,
      fontWeight: '600',
      flex: 1,
      textAlign: 'center',
      marginHorizontal: 10,
    },
    backButton: {
      padding: 5,
    },
    newChatButton: {
      padding: 5,
    },
    messageBubble: {
      maxWidth: '80%',
      padding: 12,
      borderRadius: 15,
      marginBottom: 10,
    },
    userBubble: {
      alignSelf: 'flex-end',
      borderBottomRightRadius: 0,
    },
    aiBubble: {
      backgroundColor: colors.card,
      borderBottomLeftRadius: 0,
      alignSelf: 'flex-start',
    },
    messageText: {
      fontSize: 16,
      lineHeight: 22,
    },
    keyboardAvoidingView: {
      flex: 1,
      position: 'relative',
    },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 15,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.background,
    },
    input: {
      flex: 1,
      minHeight: 48,
      maxHeight: 120,
      borderRadius: 24,
      paddingHorizontal: 16,
      fontSize: 16,
      marginRight: 10,
      backgroundColor: colors.inputBackground || (isDark ? '#2D2D2D' : '#F3F4F6'),
      color: colors.text,
      paddingTop: 0,
    },
    sendButton: {
      width: 46,
      height: 46,
      borderRadius: 23,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: 'transparent',
    },
  });

  return styles;
};

export const createThemedStyles = (colors: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  text: {
    color: colors.text,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  input: {
    backgroundColor: colors.inputBackground,
    color: colors.text,
    borderRadius: 8,
    padding: 12,
    marginVertical: 8,
  },
  button: {
    backgroundColor: colors.primary,
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginVertical: 8,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  header: {
    alignItems: 'center',
    paddingVertical: 24,
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 4,
    textAlign: 'center',
  },
  headerSubtitle: {
    fontSize: 18,
    color: colors.secondaryText,
    textAlign: 'center',
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 28,
  },
  section: {
    backgroundColor: colors.card,
    borderRadius: 12,
    marginHorizontal: 16,
    overflow: 'hidden',
  },
  item: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  itemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginLeft: 52,
  },
  tabBar: {
    backgroundColor: colors.card,
    borderTopColor: colors.border,
  },
  tabBarLabel: {
    color: colors.text,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.inputBackground,
    borderRadius: 8,
    paddingHorizontal: 12,
    marginBottom: 16,
  },
});