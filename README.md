# AdaptixAI

Expo Router app with Supabase auth, synced chat history, synced assistants, synced drafts, and server-controlled credits.

## Current stack

- Expo Router
- Supabase Auth with Google OAuth
- Supabase tables for chats, messages, characters, drafts, wallets, and reward events
- React Native Google Mobile Ads

## Environment

Set these in `.env`:

```bash
EXPO_PUBLIC_SUPABASE_URL=your-project-url
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

Set these in Supabase Edge Function secrets, not in the Expo client:

```bash
GEMINI_API_KEY=your-server-key
GEMINI_EMERGENCY_API_KEY=your-second-server-key
GEMINI_MEMORY_COMPRESSION_MODEL=gemini-2.5-flash-lite
```

Do not keep the model key in `.env`, `app.json`, or Expo `extra` config.

## Supabase workflow

Install dependencies:

```bash
npm install
```

Push migrations:

```bash
npm run supabase:push
```

Deploy the AI gateway function:

```bash
supabase functions deploy chat-completion
supabase functions deploy compress-character-memory
supabase secrets set GEMINI_API_KEY=your-server-key
supabase secrets set GEMINI_EMERGENCY_API_KEY=your-second-server-key
supabase secrets set GEMINI_MEMORY_COMPRESSION_MODEL=gemini-2.5-flash-lite
```

Useful commands:

```bash
npm run supabase:lint
npx expo start
```

## What is online per user

- Auth session
- Chat history
- Chat messages
- Custom assistants
- Assistant memory
- Chat drafts
- Credits and ad reward tracking

## Remaining work

- Move image attachments to Supabase Storage
- Remove legacy local-only fallback paths when offline behavior is fully defined
