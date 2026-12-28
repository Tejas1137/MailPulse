import { Injectable } from '@nestjs/common';

/**
 * Provider-neutral billing adapter contract.
 *
 * Future phases can plug in Stripe, Razorpay, Paddle, or PayPal implementations
 * without changing subscription, entitlement, usage, or invoice business logic.
 *
 * In Phase 10I, NO payment gateway is integrated — checkout is explicitly disabled
 * and no real charges or fake payment receipts are ever created.
 */
@Injectable()
export class UnconfiguredBillingProvider {
  getProviderName() {
    return 'none';
  }

  getStatus() {
    return {
      configured: false,
      provider: 'none',
      checkoutSupported: false,
      message:
        'Payment gateway checkout is not configured in this environment. Plan changes are recorded as requests only.',
    };
  }

  async createCheckoutSession() {
    return {
      supported: false,
      code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      message: 'No payment gateway is configured. Real charges cannot be executed.',
    };
  }

  async cancelRemoteSubscription() {
    return { supported: false, canceled: false };
  }
}
