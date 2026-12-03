import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import { canEarnAdReward, getCredits, rewardAdCoins } from './creditService';
import { hasAdsRemoved } from './planService';

const REQUEST_OPTIONS = {};
const INTERSTITIAL_COOLDOWN_MS = 90 * 1000;
const APP_OPEN_COOLDOWN_MS = 4 * 60 * 60 * 1000;
const REWARDED_RETRY_DELAY_MS = 2500;
const REWARDED_LOAD_TIMEOUT_MS = 12000;
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export const adUnits = {
  appId: 'ca-app-pub-6687316362787087~8276864436',
  appOpen: 'ca-app-pub-6687316362787087/1275424384',
  rewarded: 'ca-app-pub-6687316362787087/3181566602',
  interstitial: 'ca-app-pub-6687316362787087/7381173247',
  banner: 'ca-app-pub-6687316362787087/7312383307',
} as const;

let adsInitialized = false;
let lastInterstitialAt = 0;
let lastAppOpenAt = 0;
let rewardedAd: any = null;
let rewardedLoaded = false;
let rewardedLoading = false;

function resetRewardedState() {
  rewardedLoaded = false;
  rewardedLoading = false;
  rewardedAd = null;
}

export const isAdMobSupported = !isExpoGo && (Platform.OS === 'android' || Platform.OS === 'ios');

type GoogleMobileAdsModule = {
  default: () => {
    setRequestConfiguration: (config: Record<string, unknown>) => Promise<void>;
    initialize: () => Promise<void>;
  };
  AdEventType: {
    ERROR: string;
    CLOSED: string;
    LOADED: string;
  };
  InterstitialAd: {
    createForAdRequest: (unitId: string, options: Record<string, unknown>) => any;
  };
  AppOpenAd: {
    createForAdRequest: (unitId: string, options: Record<string, unknown>) => any;
  };
  MaxAdContentRating: {
    T: string;
  };
  RewardedAd: {
    createForAdRequest: (unitId: string, options: Record<string, unknown>) => any;
  };
  RewardedAdEventType: {
    LOADED: string;
    EARNED_REWARD: string;
  };
};

let googleMobileAdsModulePromise: Promise<GoogleMobileAdsModule | null> | null = null;

async function loadGoogleMobileAds(): Promise<GoogleMobileAdsModule | null> {
  if (!isAdMobSupported) {
    return null;
  }

  if (!googleMobileAdsModulePromise) {
    // Use an indirect require so Metro bundler cannot statically resolve
    // 'react-native-google-mobile-ads' in Expo Go (where it doesn't exist).
    googleMobileAdsModulePromise = new Promise((resolve) => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const mod = require('react-native-google-mobile-ads');
        resolve(mod as unknown as GoogleMobileAdsModule);
      } catch (error) {
        console.warn('AdMob native module is unavailable in this runtime:', error);
        resolve(null);
      }
    });
  }

  return googleMobileAdsModulePromise;
}

export async function initializeAds(): Promise<void> {
  if (!isAdMobSupported || adsInitialized) {
    return;
  }

  const adsModule = await loadGoogleMobileAds();
  if (!adsModule) {
    return;
  }

  await adsModule.default().setRequestConfiguration({
    maxAdContentRating: adsModule.MaxAdContentRating.T,
    tagForChildDirectedTreatment: false,
    tagForUnderAgeOfConsent: false,
  });
  await adsModule.default().initialize();
  adsInitialized = true;
  void primeRewardedAd();
}

async function createRewardedAd() {
  const adsModule = await loadGoogleMobileAds();
  if (!adsModule) {
    return null;
  }

  const nextAd = adsModule.RewardedAd.createForAdRequest(adUnits.rewarded, REQUEST_OPTIONS);

  nextAd.addAdEventListener(adsModule.RewardedAdEventType.LOADED, () => {
    rewardedLoaded = true;
    rewardedLoading = false;
  });

  nextAd.addAdEventListener(adsModule.AdEventType.ERROR, () => {
    resetRewardedState();
    setTimeout(() => {
      void primeRewardedAd();
    }, REWARDED_RETRY_DELAY_MS);
  });

  nextAd.addAdEventListener(adsModule.AdEventType.CLOSED, () => {
    resetRewardedState();
    void primeRewardedAd();
  });

  return nextAd;
}

export async function primeRewardedAd(forceFresh = false): Promise<void> {
  if (forceFresh) {
    resetRewardedState();
  }

  if (!isAdMobSupported || rewardedLoading || rewardedLoaded) {
    return;
  }

  rewardedLoading = true;
  rewardedAd = await createRewardedAd();
  rewardedAd?.load();
}

async function waitForRewardedAdReady(timeoutMs = REWARDED_LOAD_TIMEOUT_MS, forceFresh = false): Promise<boolean> {
  const adsModule = await loadGoogleMobileAds();
  if (!adsModule) {
    return false;
  }

  await primeRewardedAd(forceFresh);

  if (rewardedLoaded && rewardedAd) {
    return true;
  }

  const candidateAd = rewardedAd;
  if (!candidateAd) {
    return false;
  }

  return new Promise((resolve) => {
    let settled = false;

    const finish = (result: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeoutId);
      unsubscribeLoaded();
      unsubscribeError();
      resolve(result);
    };

    const unsubscribeLoaded = candidateAd.addAdEventListener(adsModule.RewardedAdEventType.LOADED, () => {
      rewardedLoaded = true;
      rewardedLoading = false;
      finish(true);
    });

    const unsubscribeError = candidateAd.addAdEventListener(adsModule.AdEventType.ERROR, () => {
      finish(false);
    });

    const timeoutId = setTimeout(() => {
      finish(false);
    }, timeoutMs);
  });
}

export async function maybeShowInterstitialAd(force = false): Promise<void> {
  if (!isAdMobSupported) {
    return;
  }

  if (await hasAdsRemoved()) {
    return;
  }

  const now = Date.now();
  if (!force && now - lastInterstitialAt < INTERSTITIAL_COOLDOWN_MS) {
    return;
  }

  await initializeAds();
  const adsModule = await loadGoogleMobileAds();
  if (!adsModule) {
    return;
  }

  await new Promise<void>((resolve) => {
    const interstitial = adsModule.InterstitialAd.createForAdRequest(adUnits.interstitial, REQUEST_OPTIONS);

    const unsubscribeLoaded = interstitial.addAdEventListener(adsModule.AdEventType.LOADED, () => {
      interstitial.show().catch(() => resolve());
    });

    const unsubscribeClosed = interstitial.addAdEventListener(adsModule.AdEventType.CLOSED, () => {
      lastInterstitialAt = Date.now();
      unsubscribeLoaded();
      unsubscribeClosed();
      unsubscribeError();
      resolve();
    });

    const unsubscribeError = interstitial.addAdEventListener(adsModule.AdEventType.ERROR, () => {
      unsubscribeLoaded();
      unsubscribeClosed();
      unsubscribeError();
      resolve();
    });

    interstitial.load();
  });
}

export async function maybeShowAppOpenAd(force = false): Promise<void> {
  if (!isAdMobSupported) {
    return;
  }

  if (await hasAdsRemoved()) {
    return;
  }

  const now = Date.now();
  if (!force && now - lastAppOpenAt < APP_OPEN_COOLDOWN_MS) {
    return;
  }

  await initializeAds();
  const adsModule = await loadGoogleMobileAds();
  if (!adsModule) {
    return;
  }

  await new Promise<void>((resolve) => {
    const appOpenAd = adsModule.AppOpenAd.createForAdRequest(adUnits.appOpen, REQUEST_OPTIONS);

    const unsubscribeLoaded = appOpenAd.addAdEventListener(adsModule.AdEventType.LOADED, () => {
      appOpenAd.show().catch(() => resolve());
    });

    const unsubscribeClosed = appOpenAd.addAdEventListener(adsModule.AdEventType.CLOSED, () => {
      lastAppOpenAt = Date.now();
      unsubscribeLoaded();
      unsubscribeClosed();
      unsubscribeError();
      resolve();
    });

    const unsubscribeError = appOpenAd.addAdEventListener(adsModule.AdEventType.ERROR, () => {
      unsubscribeLoaded();
      unsubscribeClosed();
      unsubscribeError();
      resolve();
    });

    appOpenAd.load();
  });
}

export async function showRewardedAdForCredits(): Promise<{ success: boolean; message: string; coinsEarned: number; balanceAfterReward: number | null }> {
  if (!isAdMobSupported) {
    return {
      success: false,
      message: isExpoGo ? 'Ads are disabled in Expo Go. Test rewarded ads in the APK.' : 'Ads are only available in the Android build.',
      coinsEarned: 0,
      balanceAfterReward: null,
    };
  }

  if (await hasAdsRemoved()) {
    return {
      success: false,
      message: 'Your active plan already removes ads from the app.',
      coinsEarned: 0,
      balanceAfterReward: null,
    };
  }

  const canEarn = await canEarnAdReward();
  if (!canEarn) {
    return {
      success: false,
      message: 'Daily ad reward limit reached. Try again tomorrow!',
      coinsEarned: 0,
      balanceAfterReward: null,
    };
  }

  await initializeAds();
  const adsModule = await loadGoogleMobileAds();
  if (!adsModule) {
    return {
      success: false,
      message: 'AdMob is unavailable in this runtime.',
      coinsEarned: 0,
      balanceAfterReward: null,
    };
  }

  let rewardedReady = await waitForRewardedAdReady();
  if (!rewardedReady) {
    rewardedReady = await waitForRewardedAdReady(REWARDED_LOAD_TIMEOUT_MS, true);
  }

  if (!rewardedReady) {
    return {
      success: false,
      message: 'Reward ad is still loading. Please try again in a moment.',
      coinsEarned: 0,
      balanceAfterReward: null,
    };
  }

  return new Promise((resolve) => {
    const rewarded = rewardedAd ?? adsModule.RewardedAd.createForAdRequest(adUnits.rewarded, REQUEST_OPTIONS);
    let rewardEarned = false;
    let settled = false;

    const finish = (result: { success: boolean; message: string; coinsEarned: number; balanceAfterReward: number | null }) => {
      if (settled) {
        return;
      }
      settled = true;
      resetRewardedState();
      unsubscribeLoaded();
      unsubscribeReward();
      unsubscribeClosed();
      unsubscribeError();
      void primeRewardedAd();
      resolve(result);
    };

    const unsubscribeLoaded = rewarded.addAdEventListener(adsModule.RewardedAdEventType.LOADED, () => {
      rewarded.show().catch(() => {
        finish({
          success: false,
          message: 'The rewarded ad could not be shown right now.',
          coinsEarned: 0,
          balanceAfterReward: null,
        });
      });
    });

    const unsubscribeReward = rewarded.addAdEventListener(adsModule.RewardedAdEventType.EARNED_REWARD, async () => {
      rewardEarned = true;
      const reward = await rewardAdCoins();
      finish({
        ...reward,
        balanceAfterReward: reward.success ? await getCredits() : null,
      });
    });

    const unsubscribeClosed = rewarded.addAdEventListener(adsModule.AdEventType.CLOSED, () => {
      if (!rewardEarned) {
        finish({
          success: false,
          message: 'Reward cancelled before completion.',
          coinsEarned: 0,
          balanceAfterReward: null,
        });
      }
    });

    const unsubscribeError = rewarded.addAdEventListener(adsModule.AdEventType.ERROR, () => {
      finish({
        success: false,
        message: 'Reward ad is not ready yet. Try again in a few seconds.',
        coinsEarned: 0,
        balanceAfterReward: null,
      });
    });

    if (rewardedLoaded) {
      rewarded.show().catch(() => {
        finish({
          success: false,
          message: 'The rewarded ad could not be shown right now.',
          coinsEarned: 0,
          balanceAfterReward: null,
        });
      });
      return;
    }

    rewarded.load();
  });
}

export async function showRewardedAdForUnlock(copy?: {
  unavailableMessage?: string;
  loadingMessage?: string;
  cancelledMessage?: string;
  shownMessage?: string;
}): Promise<{ success: boolean; message: string }> {
  if (!isAdMobSupported) {
    return {
      success: false,
      message: copy?.unavailableMessage ?? (isExpoGo ? 'Ads are disabled in Expo Go. Test rewarded ads in the APK.' : 'Ads are only available in the Android build.'),
    };
  }

  if (await hasAdsRemoved()) {
    return {
      success: true,
      message: copy?.shownMessage ?? 'Unlock granted.',
    };
  }

  await initializeAds();
  const adsModule = await loadGoogleMobileAds();
  if (!adsModule) {
    return {
      success: false,
      message: copy?.unavailableMessage ?? 'AdMob is unavailable in this runtime.',
    };
  }

  let rewardedReady = await waitForRewardedAdReady();
  if (!rewardedReady) {
    rewardedReady = await waitForRewardedAdReady(REWARDED_LOAD_TIMEOUT_MS, true);
  }

  if (!rewardedReady) {
    return {
      success: false,
      message: copy?.loadingMessage ?? 'Reward ad is still loading. Please try again in a moment.',
    };
  }

  return new Promise((resolve) => {
    const rewarded = rewardedAd ?? adsModule.RewardedAd.createForAdRequest(adUnits.rewarded, REQUEST_OPTIONS);
    let rewardEarned = false;
    let settled = false;

    const finish = (result: { success: boolean; message: string }) => {
      if (settled) {
        return;
      }
      settled = true;
      resetRewardedState();
      unsubscribeLoaded();
      unsubscribeReward();
      unsubscribeClosed();
      unsubscribeError();
      void primeRewardedAd();
      resolve(result);
    };

    const unsubscribeLoaded = rewarded.addAdEventListener(adsModule.RewardedAdEventType.LOADED, () => {
      rewarded.show().catch(() => {
        finish({
          success: false,
          message: copy?.unavailableMessage ?? 'The rewarded ad could not be shown right now.',
        });
      });
    });

    const unsubscribeReward = rewarded.addAdEventListener(adsModule.RewardedAdEventType.EARNED_REWARD, async () => {
      rewardEarned = true;
      finish({
        success: true,
        message: copy?.shownMessage ?? 'Unlock granted.',
      });
    });

    const unsubscribeClosed = rewarded.addAdEventListener(adsModule.AdEventType.CLOSED, () => {
      if (!rewardEarned) {
        finish({
          success: false,
          message: copy?.cancelledMessage ?? 'Reward cancelled before completion.',
        });
      }
    });

    const unsubscribeError = rewarded.addAdEventListener(adsModule.AdEventType.ERROR, () => {
      finish({
        success: false,
        message: copy?.loadingMessage ?? 'Reward ad is not ready yet. Try again in a few seconds.',
      });
    });

    if (rewardedLoaded) {
      rewarded.show().catch(() => {
        finish({
          success: false,
          message: copy?.unavailableMessage ?? 'The rewarded ad could not be shown right now.',
        });
      });
      return;
    }

    rewarded.load();
  });
}
