import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const COINS_KEY = '@AdaptixAI/credits';
const LAST_REFRESH_KEY = '@AdaptixAI/lastCreditRefresh';
const DAILY_LIMIT_KEY = '@AdaptixAI/dailyLimit';
const AD_REWARDS_KEY = '@AdaptixAI/adRewards';
const AD_REWARDS_DATE_KEY = '@AdaptixAI/adRewardsDate';

export const INITIAL_DAILY_COINS = 15;
export const MAX_DAILY_AD_REWARDS = 3;
export const AD_REWARD_COINS = 5;

// Simple in-memory lock to prevent race conditions on the AsyncStorage
// (unauthenticated) deduction path under rapid concurrent calls.
let _deductLock = false;

async function getCurrentUserId(): Promise<string | null> {
    const { data, error } = await supabase.auth.getUser();
    if (error) {
        console.error('Error loading current user for credits:', error);
        return null;
    }
    return data.user?.id ?? null;
}

async function getRemoteWallet(userId: string): Promise<{ balance: number; daily_limit: number }> {
    const { data, error } = await supabase.rpc('refresh_user_credits', { target_user_id: userId });
    if (error) {
        throw error;
    }
    const wallet = Array.isArray(data) ? data[0] : data;
    return {
        balance: wallet?.balance ?? INITIAL_DAILY_COINS,
        daily_limit: wallet?.daily_limit ?? INITIAL_DAILY_COINS,
    };
}

/**
 * Get the current coin balance, refreshing if it's a new day
 */
export async function getCredits(): Promise<number> {
    const userId = await getCurrentUserId();
    if (userId) {
        try {
            const wallet = await getRemoteWallet(userId);
            return wallet.balance;
        } catch (error) {
            console.error('Error getting remote coins:', error);
            return INITIAL_DAILY_COINS;
        }
    }
    try {
        const data = await AsyncStorage.getItem(COINS_KEY);
        const lastRefresh = await AsyncStorage.getItem(LAST_REFRESH_KEY);
        const storedLimit = await AsyncStorage.getItem(DAILY_LIMIT_KEY);

        const parsedLimit = storedLimit ? parseInt(storedLimit, 10) : INITIAL_DAILY_COINS;
        const dailyLimit = Number.isFinite(parsedLimit) ? Math.max(parsedLimit, INITIAL_DAILY_COINS) : INITIAL_DAILY_COINS;
        const today = new Date().toDateString();

        if (!storedLimit || dailyLimit !== parsedLimit) {
            await AsyncStorage.setItem(DAILY_LIMIT_KEY, dailyLimit.toString());
        }

        // If it's a new day, refresh coins based on daily limit
        if (lastRefresh !== today) {
            await AsyncStorage.setItem(COINS_KEY, dailyLimit.toString());
            await AsyncStorage.setItem(LAST_REFRESH_KEY, today);
            return dailyLimit;
        }

        // Return existing coins
        return data ? parseInt(data, 10) : dailyLimit;
    } catch (error) {
        console.error('Error getting coins:', error);
        return INITIAL_DAILY_COINS;
    }
}

/**
 * Deduct coins
 * Returns true if successful, false if insufficient coins
 */
export async function deductCredit(amount: number = 1): Promise<boolean> {
    const userId = await getCurrentUserId();
    if (userId) {
        try {
            const { error } = await supabase.rpc('consume_credit', {
                target_user_id: userId,
                amount,
            });
            return !error;
        } catch (error) {
            console.error('Error deducting remote coins:', error);
            return false;
        }
    }
    // Guard against concurrent AsyncStorage reads/writes (race condition)
    if (_deductLock) {
        return false;
    }
    _deductLock = true;
    try {
        const currentCoins = await getCredits();

        if (currentCoins < amount) {
            return false;
        }

        const newCoins = currentCoins - amount;
        await AsyncStorage.setItem(COINS_KEY, newCoins.toString());
        return true;
    } catch (error) {
        console.error('Error deducting coins:', error);
        return false;
    } finally {
        _deductLock = false;
    }
}

/**
 * Check if user has enough coins
 */
export async function hasCredits(amount: number = 1): Promise<boolean> {
    const coins = await getCredits();
    return coins >= amount;
}

/**
 * Read the latest balance and evaluate whether a new chat send can proceed.
 * Message-generation credits are only consumed by the server after a successful AI response.
 */
export async function getCreditEligibility(amount: number = 1): Promise<{ balance: number; hasEnough: boolean }> {
    const balance = await getCredits();
    return {
        balance,
        hasEnough: balance >= amount,
    };
}

/**
 * Add coins to the current balance
 */
export async function addCredits(amount: number): Promise<void> {
    const userId = await getCurrentUserId();
    if (userId) {
        console.warn('addCredits should be awarded via server RPC, not direct client mutation.');
        return;
    }
    try {
        const currentCoins = await getCredits();
        const newCoins = currentCoins + amount;
        await AsyncStorage.setItem(COINS_KEY, newCoins.toString());
    } catch (error) {
        console.error('Error adding coins:', error);
    }
}

/**
 * Update the daily limit
 */
export async function setDailyLimit(limit: number): Promise<void> {
    const userId = await getCurrentUserId();
    if (userId) {
        console.warn(`setDailyLimit is not enabled for client-side callers. Ignored requested limit: ${limit}`);
        return;
    }
    try {
        await AsyncStorage.setItem(DAILY_LIMIT_KEY, limit.toString());
        // Also immediately update the current balance to the new limit if it's an upgrade
        const current = await getCredits();
        if (current < limit) {
            await AsyncStorage.setItem(COINS_KEY, limit.toString());
        }
    } catch (error) {
        console.error('Error setting daily limit:', error);
    }
}

/**
 * Get the number of ad rewards earned today
 */
export async function getAdRewardsToday(): Promise<number> {
    const userId = await getCurrentUserId();
    if (userId) {
        try {
            const { data, error } = await supabase
                .from('ad_reward_events')
                .select('reward_count')
                .eq('user_id', userId)
                .eq('reward_date', new Date().toISOString().slice(0, 10))
                .maybeSingle();

            if (error) {
                throw error;
            }

            return data?.reward_count ?? 0;
        } catch (error) {
            console.error('Error getting remote ad rewards:', error);
            return 0;
        }
    }
    try {
        const date = await AsyncStorage.getItem(AD_REWARDS_DATE_KEY);
        const today = new Date().toDateString();

        // Reset if it's a new day
        if (date !== today) {
            await AsyncStorage.setItem(AD_REWARDS_KEY, '0');
            await AsyncStorage.setItem(AD_REWARDS_DATE_KEY, today);
            return 0;
        }

        const rewards = await AsyncStorage.getItem(AD_REWARDS_KEY);
        return rewards ? parseInt(rewards, 10) : 0;
    } catch (error) {
        console.error('Error getting ad rewards:', error);
        return 0;
    }
}

/**
 * Check if user can earn from ads today
 */
export async function canEarnAdReward(): Promise<boolean> {
    const rewardsToday = await getAdRewardsToday();
    return rewardsToday < MAX_DAILY_AD_REWARDS;
}

export async function refundCredit(amount: number = 1, reason: string = 'message_failure'): Promise<boolean> {
    const userId = await getCurrentUserId();
    if (userId) {
        try {
            const { error } = await supabase.rpc('refund_credit', {
                target_user_id: userId,
                amount,
                reason,
            });
            return !error;
        } catch (error) {
            console.error('Error refunding remote coins:', error);
            return false;
        }
    }

    try {
        const currentCoins = await getCredits();
        await AsyncStorage.setItem(COINS_KEY, (currentCoins + amount).toString());
        return true;
    } catch (error) {
        console.error('Error refunding coins:', error);
        return false;
    }
}

export async function getRemainingAdRewardsToday(): Promise<number> {
    const rewardsToday = await getAdRewardsToday();
    return Math.max(0, MAX_DAILY_AD_REWARDS - rewardsToday);
}

/**
 * Reward coins from watching an ad
 */
export async function rewardAdCoins(): Promise<{ success: boolean; coinsEarned: number; message: string }> {
    const userId = await getCurrentUserId();
    if (userId) {
        try {
            const { data, error } = await supabase.rpc('award_ad_reward', {
                target_user_id: userId,
                reward_amount: AD_REWARD_COINS,
                max_rewards_per_day: MAX_DAILY_AD_REWARDS,
            });

            if (error) {
                throw error;
            }

            return {
                success: !!data?.success,
                coinsEarned: data?.coinsEarned ?? 0,
                message: data?.message ?? 'Ad reward processed.',
            };
        } catch (error) {
            console.error('Error rewarding remote ad coins:', error);
            return {
                success: false,
                coinsEarned: 0,
                message: 'Failed to add reward coins'
            };
        }
    }
    try {
        const canEarn = await canEarnAdReward();

        if (!canEarn) {
            return {
                success: false,
                coinsEarned: 0,
                message: 'Daily ad reward limit reached. Try again tomorrow!'
            };
}

        // Add coins
        await addCredits(AD_REWARD_COINS);

        // Increment ad reward counter
        const currentRewards = await getAdRewardsToday();
        await AsyncStorage.setItem(AD_REWARDS_KEY, (currentRewards + 1).toString());

        const remainingRewards = MAX_DAILY_AD_REWARDS - (currentRewards + 1);

        return {
            success: true,
            coinsEarned: AD_REWARD_COINS,
            message: remainingRewards > 0
                ? `You earned ${AD_REWARD_COINS} coins! ${remainingRewards} ad rewards remaining today.`
                : `You earned ${AD_REWARD_COINS} coins! That\'s your last ad reward for today.`
        };
    } catch (error) {
        console.error('Error rewarding ad coins:', error);
        return {
            success: false,
            coinsEarned: 0,
            message: 'Failed to add reward coins'
        };
    }
}
