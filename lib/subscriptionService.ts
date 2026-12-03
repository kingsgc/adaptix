import { Platform } from 'react-native';
import { getPlanById, plans, PlanId, setActivePlanId } from './planService';

type IapModule = {
  initConnection: () => Promise<boolean>;
  endConnection: () => Promise<void>;
  fetchProducts: (params: { skus: string[]; type: 'subs' | 'inapp' }) => Promise<any[]>;
  requestPurchase: (params: {
    request: {
      ios?: { sku: string; appAccountToken?: string };
      android?: {
        skus: string[];
        subscriptionOffers?: Array<{ sku: string; offerToken: string }>;
        obfuscatedAccountIdAndroid?: string;
      };
    };
    type: 'subs' | 'inapp';
  }) => Promise<void>;
  finishTransaction: (params: { purchase: any; isConsumable: boolean }) => Promise<void>;
  getAvailablePurchases: () => Promise<any[]>;
  deepLinkToSubscriptions: () => Promise<void>;
  purchaseUpdatedListener: (listener: (purchase: any) => void) => { remove: () => void };
  purchaseErrorListener: (listener: (error: any) => void) => { remove: () => void };
};

let iapModulePromise: Promise<IapModule | null> | null = null;
let connectionReady = false;
let purchaseUpdateSubscription: { remove: () => void } | null = null;
let purchaseErrorSubscription: { remove: () => void } | null = null;
let latestSubscriptionProducts: any[] = [];
let purchaseResolver: ((value: { success: boolean; message: string }) => void) | null = null;

function getSubscriptionSkus() {
  return plans
    .filter((plan) => plan.id !== 'free' && !!plan.googleProductId)
    .map((plan) => plan.googleProductId!) ;
}

async function loadIapModule(): Promise<IapModule | null> {
  // Bypassing IAP module for standard Expo Go compatibility.
  // This ensures the JS bundler does not crash trying to resolve native IAP packages.
  return null;
}

async function ensureConnection() {
  const iap = await loadIapModule();
  if (!iap) {
    throw new Error('Google Play Billing is unavailable in this build.');
  }

  if (!connectionReady) {
    await iap.initConnection();
    connectionReady = true;
  }

  if (!purchaseUpdateSubscription) {
    purchaseUpdateSubscription = iap.purchaseUpdatedListener(async (purchase) => {
      try {
        const productId = purchase.productId || purchase.id;
        const nextPlan = plans.find((plan) => plan.googleProductId === productId);

        if (!nextPlan) {
          purchaseResolver?.({ success: false, message: 'Purchased subscription was not recognized.' });
          purchaseResolver = null;
          return;
        }

        await setActivePlanId(nextPlan.id);
        await iap.finishTransaction({ purchase, isConsumable: false });
        purchaseResolver?.({ success: true, message: `${nextPlan.name} subscription activated.` });
        purchaseResolver = null;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Subscription processing failed.';
        purchaseResolver?.({ success: false, message });
        purchaseResolver = null;
      }
    });
  }

  if (!purchaseErrorSubscription) {
    purchaseErrorSubscription = iap.purchaseErrorListener((error) => {
      const message = error?.message || 'Subscription purchase failed.';
      purchaseResolver?.({ success: false, message });
      purchaseResolver = null;
    });
  }

  return iap;
}

export async function warmSubscriptionStore() {
  const iap = await ensureConnection();
  latestSubscriptionProducts = await iap.fetchProducts({
    skus: getSubscriptionSkus(),
    type: 'subs',
  });
  return latestSubscriptionProducts;
}

export async function purchasePlanSubscription(planId: PlanId, userId?: string | null): Promise<{ success: boolean; message: string }> {
  const plan = getPlanById(planId);
  if (!plan.googleProductId) {
    return { success: false, message: 'This plan is not billed through Google Play.' };
  }

  const iap = await ensureConnection();
  const subscriptions = latestSubscriptionProducts.length ? latestSubscriptionProducts : await warmSubscriptionStore();
  const subscription = subscriptions.find((item) => item.id === plan.googleProductId || item.productId === plan.googleProductId);

  if (!subscription) {
    return { success: false, message: 'Subscription product is not available in Google Play yet.' };
  }

  return new Promise(async (resolve) => {
    purchaseResolver = resolve;

    try {
      const androidOffers = subscription.subscriptionOfferDetails?.map((offer: any) => ({
        sku: plan.googleProductId!,
        offerToken: offer.offerToken,
      })) ?? [];

      await iap.requestPurchase({
        request: {
          ios: {
            sku: plan.googleProductId!,
            appAccountToken: userId ?? undefined,
          },
          android: {
            skus: [plan.googleProductId!],
            subscriptionOffers: androidOffers,
            obfuscatedAccountIdAndroid: userId ?? undefined,
          },
        },
        type: 'subs',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not start the Google Play subscription flow.';
      purchaseResolver = null;
      resolve({ success: false, message });
    }
  });
}

export async function restoreSubscriptions(): Promise<{ success: boolean; message: string }> {
  const iap = await ensureConnection();
  const purchases = await iap.getAvailablePurchases();
  const subscriptionPurchase = purchases.find((purchase) =>
    plans.some((plan) => plan.googleProductId && (purchase.productId === plan.googleProductId || purchase.id === plan.googleProductId)),
  );

  if (!subscriptionPurchase) {
    return { success: false, message: 'No active Google Play subscription was found.' };
  }

  const matchedPlan = plans.find((plan) => plan.googleProductId === (subscriptionPurchase.productId || subscriptionPurchase.id));
  if (!matchedPlan) {
    return { success: false, message: 'A subscription was found, but it does not match the current plan catalog.' };
  }

  await setActivePlanId(matchedPlan.id);
  return { success: true, message: `${matchedPlan.name} restored successfully.` };
}

export async function openManageSubscriptions() {
  const iap = await ensureConnection();
  await iap.deepLinkToSubscriptions();
}

export async function closeSubscriptionBilling() {
  const iap = await loadIapModule();
  purchaseUpdateSubscription?.remove();
  purchaseUpdateSubscription = null;
  purchaseErrorSubscription?.remove();
  purchaseErrorSubscription = null;
  purchaseResolver = null;
  latestSubscriptionProducts = [];
  if (iap && connectionReady) {
    await iap.endConnection();
  }
  connectionReady = false;
}
