# AdaptixAI

A comprehensive Expo Router application with Supabase authentication, synced chat history, and server-controlled credits system.

## Project Overview

AdaptixAI is a full-featured mobile application built with Expo and React Native that integrates Supabase for authentication, real-time database functionality, and AI-powered features.

## Key Features

- **Authentication**: Google OAuth sign-in via Supabase Auth
- **Real-time Chat**: Synced chat history across all user devices
- **AI Gateway**: Integrated Gemini API for AI-powered conversations
- **Credit System**: Server-controlled credit tracking for user interactions
- **Ad Reward System**: Native Google Mobile Ads integration
- **File-based Routing**: Using Expo Router for seamless navigation

## Technology Stack

- **Framework**: Expo 51+ with React Native
- **Navigation**: Expo Router (file-based routing)
- **Backend**: Supabase (PostgreSQL, Auth, Edge Functions)
- **AI**: Google Gemini API
- **Ads**: React Native Google Mobile Ads
- **State Management**: React Context + Supabase subscriptions

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```

2. Environment setup - create `.env` file with:
   ```bash
   EXPO_PUBLIC_SUPABASE_URL=your-project-url
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   GEMINI_API_KEY=your-server-key
   ```

3. Push Supabase migrations:
   ```bash
   npm run supabase:push
   ```

4. Deploy Edge Functions:
   ```bash
   supabase functions deploy chat-completion
   supabase functions deploy compress-character-memory
   ```

5. Start the development server:
   ```bash
   npx expo start
   ```

## Available Scripts

- `npm run supabase:push` - Push migrations to Supabase
- `npm run supabase:lint` - Lint Supabase configurations
- `npx expo start` - Start Expo development server

## Learn More

- [Expo Documentation](https://docs.expo.dev)
- [Supabase Docs](https://supabase.com/docs)
- [Gemini API Docs](https://ai.google.dev)

## Project Status

🟡 Under active development
- Core authentication flow complete
- Chat functionality implemented
- AI gateway integration in progress
- Credit system configured

## Directory Structure

```
app/              # Expo Router screens
assets/           # App assets and images
components/       # Reusable UI components
constants/        # Color and configuration constants
context/          # React context providers
dist-export/      # Built distribution files
hocks/            # Custom React hooks
lib/              # Utility libraries and services
metro.config.js   # Metro bundler configuration
package.json      # Project dependencies
tsconfig.json     # TypeScript configuration
```

## Screens

- Auth: Login, Register, Onboarding
- Main: Chat, Assistants, Wallet, Profile
- AI: Gemini-powered conversations

## Credits

Built with Expo and Supabase. Special thanks to the open-source community.
