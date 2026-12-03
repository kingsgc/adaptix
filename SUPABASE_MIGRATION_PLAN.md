# Supabase Migration Plan

## Goal

Replace Clerk with Supabase Auth and move user-owned app data from local device storage to Supabase so each signed-in user has:

1. Online account/session management
2. Synced chat history across devices
3. Synced custom characters and preferences
4. Server-controlled credits and usage rules
5. A cleaner base for subscriptions, analytics, and admin control

## Current State In This Repo

### Clerk is currently used in

1. `app/_layout.tsx`
   Root auth provider and signed-in route gating
2. `app/auth/index.tsx`
   Google OAuth login flow
3. `app/components/AppDrawerContent.tsx`
   User profile summary and sign out
4. `app/components/ChatInterface.tsx`
   Uses Clerk user for greeting and identity
5. `app/main/profile.tsx`
   Profile screen and sign out flow

### Per-user data is still local-only

1. `lib/chatStorage.ts`
   Chat history in `AsyncStorage`
2. `lib/characterStorage.ts`
   Custom characters in `AsyncStorage`
3. `lib/draftStorage.ts`
   Draft messages in `AsyncStorage`
4. `lib/creditService.ts`
   Credits, refresh dates, and ad rewards in `AsyncStorage`

### Main architectural issue

Auth is remote, but state is local. That means a user can sign in, yet their chats, credits, and custom setup still belong to the device instead of the account.

## Target Architecture

### Authentication

Use Supabase Auth as the only auth system.

Recommended methods:

1. Google sign-in through Supabase Auth
2. Email magic link as a fallback

For Expo React Native, keep the session in secure storage and expose it through a small auth wrapper instead of using Supabase directly throughout the UI.

### Data ownership model

Every user-owned row should be tied to `auth.users.id`.

Use this as the primary ownership key:

`user_id uuid not null references auth.users(id)`

### Data strategy

Supabase becomes the source of truth.

Local storage remains optional only for:

1. short-lived offline cache
2. optimistic UI
3. temporary drafts before sync

Do not keep `AsyncStorage` as the primary database once the migration is complete.

## Recommended Supabase Schema

### 1. `profiles`

Use for app-level user metadata.

Suggested columns:

1. `id uuid primary key references auth.users(id)`
2. `email text`
3. `full_name text`
4. `avatar_url text`
5. `plan text default 'free'`
6. `theme text`
7. `notifications_enabled boolean default false`
8. `created_at timestamptz default now()`
9. `updated_at timestamptz default now()`

### 2. `characters`

Store user-created or user-customized assistants.

Suggested columns:

1. `id uuid primary key`
2. `user_id uuid not null references auth.users(id)`
3. `name text not null`
4. `description text not null`
5. `role text not null`
6. `education_level text`
7. `experience text`
8. `tone text`
9. `category text`
10. `color text`
11. `icon text`
12. `mode text`
13. `favorite boolean default false`
14. `starter_prompt text`
15. `example_prompts jsonb default '[]'::jsonb`
16. `use_cases jsonb default '[]'::jsonb`
17. `personality_style text`
18. `memory text`
19. `created_at timestamptz default now()`
20. `updated_at timestamptz default now()`

Note:
Default bundled characters should stay in code. Only store user-created or user-overridden characters in Supabase.

### 3. `chats`

Top-level chat sessions.

Suggested columns:

1. `id uuid primary key default gen_random_uuid()`
2. `user_id uuid not null references auth.users(id)`
3. `character_id uuid null`
4. `title text not null`
5. `preview text`
6. `pinned boolean default false`
7. `last_opened timestamptz`
8. `search_text text`
9. `created_at timestamptz default now()`
10. `updated_at timestamptz default now()`

If you want immutable historical character snapshots, also add:

`character_snapshot jsonb`

That avoids old chats changing when a character is edited later.

### 4. `messages`

Store each message separately instead of embedding the whole chat as a JSON array.

Suggested columns:

1. `id uuid primary key default gen_random_uuid()`
2. `chat_id uuid not null references chats(id) on delete cascade`
3. `user_id uuid not null references auth.users(id)`
4. `role text not null`
5. `content text not null`
6. `attachments jsonb`
7. `sequence_index integer not null`
8. `created_at timestamptz default now()`

This is better than the current `StoredChat.messages[]` model because it gives you:

1. easier pagination
2. realtime updates later
3. analytics
4. safer partial writes

### 5. `chat_drafts`

Optional if you want draft sync between devices.

Suggested columns:

1. `id uuid primary key default gen_random_uuid()`
2. `user_id uuid not null references auth.users(id)`
3. `character_key text not null`
4. `content text not null`
5. `updated_at timestamptz default now()`

Unique constraint:

`unique (user_id, character_key)`

### 6. `credit_wallets`

Server-controlled balance.

Suggested columns:

1. `user_id uuid primary key references auth.users(id)`
2. `balance integer not null default 50`
3. `daily_limit integer not null default 50`
4. `last_refresh_date date`
5. `updated_at timestamptz default now()`

### 7. `credit_events`

Ledger for audit and control.

Suggested columns:

1. `id uuid primary key default gen_random_uuid()`
2. `user_id uuid not null references auth.users(id)`
3. `event_type text not null`
4. `amount integer not null`
5. `metadata jsonb default '{}'::jsonb`
6. `created_at timestamptz default now()`

Examples:

1. `daily_refresh`
2. `message_cost`
3. `ad_reward`
4. `admin_adjustment`
5. `plan_upgrade`

### 8. `ad_reward_events`

Only needed if ad rewards remain separate from the ledger logic.

Suggested columns:

1. `id uuid primary key default gen_random_uuid()`
2. `user_id uuid not null references auth.users(id)`
3. `reward_date date not null`
4. `reward_count integer not null default 0`
5. `updated_at timestamptz default now()`

Unique constraint:

`unique (user_id, reward_date)`

## Row Level Security

Enable RLS on every user-owned table.

Base policy pattern:

1. `select` where `auth.uid() = user_id`
2. `insert` where `auth.uid() = user_id`
3. `update` where `auth.uid() = user_id`
4. `delete` where `auth.uid() = user_id`

For `profiles`, use `id = auth.uid()`.

This is the main part that gives you "more control" without losing user isolation.

## App Refactor Plan

## Phase 1. Add Supabase foundation

### Create these new files

1. `lib/supabase.ts`
   Supabase client setup
2. `lib/auth.ts` or `context/AuthContext.tsx`
   Small app-facing auth layer
3. `lib/repositories/`
   Separate repositories for chats, messages, credits, characters, drafts

### Environment variables

Add:

1. `EXPO_PUBLIC_SUPABASE_URL`
2. `EXPO_PUBLIC_SUPABASE_ANON_KEY`

Remove after full migration:

1. `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`

### Decision

Do not replace every storage call inline. First introduce a repository layer so UI code stops knowing whether data comes from local storage or Supabase.

## Phase 2. Replace Clerk with Supabase Auth

### Replace auth wiring in

1. `app/_layout.tsx`
   Replace `ClerkProvider` and `useAuth` with a Supabase session provider
2. `app/auth/index.tsx`
   Replace Clerk Google OAuth with Supabase OAuth flow
3. `app/components/AppDrawerContent.tsx`
   Replace Clerk `useUser` and `signOut`
4. `app/components/ChatInterface.tsx`
   Replace Clerk `useUser`
5. `app/main/profile.tsx`
   Replace Clerk profile data and sign out

### New auth API your app should use

Expose one internal hook like:

1. `user`
2. `session`
3. `isLoading`
4. `signInWithGoogle()`
5. `signOut()`

That keeps the rest of the app independent from the auth vendor.

## Phase 3. Move chats to Supabase

### First backend feature to migrate

Chats and messages should move first. That is the main user value.

### Refactor `context/ChatContext.tsx`

Current problem:

It writes full chat objects into local storage through `lib/chatStorage.ts`.

New approach:

1. Create chat record in Supabase when a chat starts
2. Insert messages row-by-row in `messages`
3. Query chat history by `user_id`
4. Query messages by `chat_id`
5. Update `last_opened`, `pinned`, `title`, `preview`, `search_text` on `chats`

### Important design decision

Stop storing the entire message array inside one `StoredChat` row. Split chat metadata and messages into separate tables now, not later.

## Phase 4. Move characters, drafts, and preferences

### Characters

Replace `lib/characterStorage.ts` with a Supabase-backed repository.

Recommended behavior:

1. default characters remain bundled in `lib/defaultCharacters.ts`
2. user-created characters are stored remotely
3. user edits to default characters are stored as overrides in Supabase

### Drafts

Replace `lib/draftStorage.ts` with:

1. local-only draft cache if you want speed first
2. optional remote sync to `chat_drafts` if cross-device draft recovery matters

If scope is tight, keep drafts local in the first release and migrate later.

### Profile and settings

Move these to `profiles`:

1. theme
2. notifications preference
3. plan

## Phase 5. Move credits and usage control server-side

`lib/creditService.ts` must not stay local if you want real control.

Right now a device-local credit wallet can be bypassed or desynced.

### Recommended approach

Use Supabase functions or RPC-backed SQL logic for:

1. daily refresh
2. deducting one credit per message
3. ad reward limits
4. plan-based daily limits

### Why server-side matters

This is the part that actually gives you stronger product control:

1. prevent easy tampering
2. enforce daily limits consistently
3. support subscriptions later
4. support admin adjustments

## Phase 6. Move AI calls behind a server boundary

This is not strictly required for the Clerk to Supabase migration, but it is the right next step.

Right now your AI flow appears client-driven through files like:

1. `lib/deepseek.ts`
2. `lib/gemini.ts`

Recommended future state:

1. client sends prompt payload to your backend or Supabase Edge Function
2. backend validates auth and credits
3. backend calls model provider
4. backend stores message result
5. backend returns final response

That gives you:

1. API key protection
2. usage metering
3. moderation hooks
4. better billing control

## Suggested Implementation Order

1. Add Supabase project, schema, RLS, and auth
2. Build `lib/supabase.ts` and internal auth wrapper
3. Swap Clerk auth UI to Supabase auth
4. Introduce repository layer for chats and messages
5. Migrate chat history reads and writes to Supabase
6. Migrate characters
7. Migrate profile/preferences
8. Move credits to backend-controlled tables and RPC/functions
9. Remove old AsyncStorage-based storage for migrated domains
10. Remove Clerk dependency and clean config

## Data Migration Strategy

Because existing chats are local in `AsyncStorage`, there is no automatic backend history yet.

Use a one-time migration on first sign-in after the update:

1. read local chats from existing storage
2. upload them to Supabase under the signed-in user
3. mark migration complete locally
4. stop reading local history after successful upload

Do the same for:

1. custom characters
2. credits if you want to preserve current balances

Do not migrate credits blindly if abuse matters. In many apps it is better to reset everyone to the server-defined free balance on first Supabase login.

## Repo-Level Change Map

### Files to replace or heavily refactor

1. `app/_layout.tsx`
2. `app/auth/index.tsx`
3. `app/components/AppDrawerContent.tsx`
4. `app/components/ChatInterface.tsx`
5. `app/main/profile.tsx`
6. `context/ChatContext.tsx`
7. `lib/chatStorage.ts`
8. `lib/characterStorage.ts`
9. `lib/draftStorage.ts`
10. `lib/creditService.ts`

### Files to add

1. `lib/supabase.ts`
2. `context/AuthContext.tsx`
3. `lib/repositories/chatRepository.ts`
4. `lib/repositories/messageRepository.ts`
5. `lib/repositories/characterRepository.ts`
6. `lib/repositories/profileRepository.ts`
7. `lib/repositories/creditRepository.ts`
8. `supabase/migrations/*.sql`

## Risks To Watch

1. OAuth flow differences in Expo between Clerk and Supabase
2. Migrating from embedded chat arrays to normalized messages
3. Preserving existing local data during first sync
4. Making sure RLS policies cover every table correctly
5. Avoiding duplicate writes if you temporarily support both local and remote persistence

## Practical Recommendation

Do this migration in two releases, not one.

### Release 1

1. Supabase Auth
2. Supabase chats and messages
3. local-to-remote chat migration

### Release 2

1. characters
2. drafts
3. profile/preferences
4. credits and ad rewards on the backend
5. AI calls through server functions

This reduces breakage and gets the most important user value live first.

## Bottom Line

If your goal is "everything stays online per user for more control", the right move is:

1. replace Clerk with Supabase Auth
2. move chats, messages, characters, and profile state into Supabase tables with RLS
3. move credits and AI usage decisions to server-side logic
4. keep local storage only as a cache, not as the truth

If you want, I can take the next step and start the actual code migration in this repo beginning with:

1. Supabase client setup and auth wrapper
2. replacing Clerk in the login flow
3. creating the first SQL schema for chats and messages
