'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelSubscription,
  fetchInvoiceDetail,
  fetchInvoices,
  fetchPlans,
  fetchSubscription,
  fetchUsageHistory,
  fetchUsageOverview,
  initDevSubscription,
  reactivateSubscription,
  requestPlanDowngrade,
  requestPlanUpgrade,
  updateBillingProfile,
} from '@/services/api/billingService';

export const BILLING_QUERY_KEYS = {
  plans: ['billing', 'plans'],
  subscription: ['billing', 'subscription'],
  usage: ['billing', 'usage'],
  usageHistory: (params) => ['billing', 'usage-history', params],
  invoices: (params) => ['billing', 'invoices', params],
  invoiceDetail: (id) => ['billing', 'invoice', id],
};

export function usePlans() {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.plans,
    queryFn: fetchPlans,
  });
}

export function useSubscription() {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.subscription,
    queryFn: fetchSubscription,
  });
}

export function useUsageOverview() {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.usage,
    queryFn: fetchUsageOverview,
  });
}

export function useUsageHistory(params) {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.usageHistory(params),
    queryFn: () => fetchUsageHistory(params),
  });
}

export function useInvoices(params) {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.invoices(params),
    queryFn: () => fetchInvoices(params),
  });
}

export function useInvoiceDetail(invoiceId) {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.invoiceDetail(invoiceId),
    queryFn: () => fetchInvoiceDetail(invoiceId),
    enabled: Boolean(invoiceId),
  });
}

export function useBillingMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['billing'] });
  };

  return {
    updateProfile: useMutation({ mutationFn: updateBillingProfile, onSuccess: invalidate }),
    initDev: useMutation({ mutationFn: initDevSubscription, onSuccess: invalidate }),
    upgrade: useMutation({ mutationFn: requestPlanUpgrade, onSuccess: invalidate }),
    downgrade: useMutation({ mutationFn: requestPlanDowngrade, onSuccess: invalidate }),
    cancel: useMutation({ mutationFn: cancelSubscription, onSuccess: invalidate }),
    reactivate: useMutation({ mutationFn: reactivateSubscription, onSuccess: invalidate }),
  };
}
