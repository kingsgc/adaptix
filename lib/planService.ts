import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

export type PlanId = 'free' | 'basic' | 'pro' | 'elite';

export type Plan = {
  id: PlanId;
  name: string;
  priceLabel: string;
  googleProductId?: string;
  headline: string;
  description: string;
  features: string[];
  removesAds: boolean;
  accent: string;
  dailyCredits: number;
  dailyVoiceReplies: number;
  maxVisibleAssistants: number;
  maxCustomCharacters: number;
  badge?: string;
};

const ACTIVE_PLAN_KEY = '@AdaptixAI/activePlan';

const isPlanId = (value: string | null | undefined): value is PlanId =>
  value === 'free' || value === 'basic' || value === 'pro' || value === 'elite';

async function getStoredPlanId(): Promise<PlanId> {
  const stored = await AsyncStorage.getItem(ACTIVE_PLAN_KEY);
  return isPlanId(stored) ? stored : 'free';
}

async function getAuthenticatedUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    console.error('Failed to resolve auth user while loading plan:', error);
    return null;
  }

  return data.user?.id ?? null;
}

async function getRemotePlanId(userId: string): Promise<PlanId | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('plan')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.error('Failed to load remote plan:', error);
    return null;
  }

  return isPlanId(data?.plan) ? data.plan : null;
}

export const plans: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    priceLabel: '$0',
    headline: 'Starter access with ads',
    description: 'Low-cost entry tier designed to stay sustainable with ads and modest daily usage.',
    features: ['10-15 daily credits', 'Rewarded ads for +5 message boosts', 'Core assistants and chat tools'],
    removesAds: false,
    accent: '#64748B',
    dailyCredits: 15,
    dailyVoiceReplies: 1,
    maxVisibleAssistants: 16,
    maxCustomCharacters: 1,
  },
  {
    id: 'basic',
    name: 'Basic',
    priceLabel: '$3.99/mo',
    googleProductId: 'adaptix_basic_monthly',
    headline: 'No ads + 10x more usage',
    description: 'Best conversion tier globally. Built for users who want a smoother daily AI habit without paying too much.',
    features: ['100 messages per day', '10 voice replies per day', 'No ads except optional rewarded unlocks', 'Faster responses'],
    removesAds: true,
    accent: '#4F46E5',
    dailyCredits: 100,
    dailyVoiceReplies: 10,
    maxVisibleAssistants: 20,
    maxCustomCharacters: 3,
    badge: 'Most Popular',
  },
  {
    id: 'pro',
    name: 'Pro',
    priceLabel: '$6.99/mo',
    googleProductId: 'adaptix_pro_monthly',
    headline: 'For creators and business users',
    description: 'Best value tier for people using Adaptix seriously for content, business, scripting, or repeated daily output.',
    features: ['300 messages per day', '30 voice replies per day', 'Priority speed', 'Premium tools for business, content, and scripts'],
    removesAds: true,
    accent: '#0EA5E9',
    dailyCredits: 300,
    dailyVoiceReplies: 30,
    maxVisibleAssistants: 999,
    maxCustomCharacters: 8,
    badge: 'Best Value',
  },
  {
    id: 'elite',
    name: 'Elite',
    priceLabel: '$9.99/mo',
    googleProductId: 'adaptix_elite_monthly',
    headline: 'Fastest and highest ceiling',
    description: 'High tier for heavy users who want the fastest responses, bigger daily room, and early access to new features.',
    features: ['Up to 500 messages per day', '50 voice replies per day', 'Fastest responses', 'Early access to new features'],
    removesAds: true,
    accent: '#10B981',
    dailyCredits: 500,
    dailyVoiceReplies: 50,
    maxVisibleAssistants: 999,
    maxCustomCharacters: 20,
  },
];

export async function getActivePlanId(): Promise<PlanId> {
  const stored = await getStoredPlanId();
  const userId = await getAuthenticatedUserId();

  if (!userId) {
    return stored;
  }

  const remote = await getRemotePlanId(userId);
  if (remote) {
    if (remote !== stored) {
      await AsyncStorage.setItem(ACTIVE_PLAN_KEY, remote);
    }
    return remote;
  }

  return stored;
}

export async function setActivePlanId(planId: PlanId): Promise<void> {
  await AsyncStorage.setItem(ACTIVE_PLAN_KEY, planId);

  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return;
  }

  const { error } = await supabase.from('profiles').upsert({
    user_id: userId,
    plan: planId,
    updated_at: new Date().toISOString(),
  }, {
    onConflict: 'user_id',
  });

  if (error) {
    console.error('Failed to persist active plan:', error);
    throw error;
  }
}

export async function getActivePlan(): Promise<Plan> {
  const id = await getActivePlanId();
  return plans.find((plan) => plan.id === id) ?? plans[0];
}

export async function hasAdsRemoved(): Promise<boolean> {
  const plan = await getActivePlan();
  return plan.removesAds;
}

export function getPlanById(planId: PlanId): Plan {
  return plans.find((plan) => plan.id === planId) ?? plans[0];
}

export async function getPlanLimits() {
  const plan = await getActivePlan();
  return {
    planId: plan.id,
    dailyCredits: plan.dailyCredits,
    dailyVoiceReplies: plan.dailyVoiceReplies,
    maxVisibleAssistants: plan.maxVisibleAssistants,
    maxCustomCharacters: plan.maxCustomCharacters,
  };
}

export function getSuggestedUpgradePlan(currentPlanId: PlanId): Plan {
  if (currentPlanId === 'free') {
    return getPlanById('basic');
  }

  if (currentPlanId === 'basic') {
    return getPlanById('pro');
  }

  return getPlanById('elite');
}
