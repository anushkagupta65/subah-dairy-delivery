export interface RouteStat { routeId: string | null; code: string; name: string; riderName: string | null; total: number; delivered: number; pending: number; notDelivered: number; skipped: number }
export interface DemandRow { productId: string; name: string; unitLabel: string; subscriptionQuantity: number; addonQuantity: number; totalQuantity: number; byRoute: Record<string, number> }
export interface Demand { date: string; locked: boolean; lockedAt: string | null; cutoffAt: string; cutoffLabel: string; stops: number; skippedStops: number; totalUnits: number; products: DemandRow[]; routes: string[] }
export interface Dashboard {
  today: string; tomorrow: string; onTimeDeliveryRate: number;
  today_counts: { total: number; delivered: number; pending: number; notDelivered: number; skipped: number };
  routes: RouteStat[];
  tomorrowDemand: { locked: boolean; totalUnits: number; stops: number; products: DemandRow[] };
  alerts: { level: 'danger' | 'warning' | 'info'; message: string }[];
  settings: { orderCutoff: string; riderLockout: string };
}
export interface DeliveryRow { id: string; status: string; failureReason: string | null; routeCode: string | null; riderName: string | null; sequence: number | null; customerName: string; address: string; items: string; amount: number; completedAt: string | null; proof: { id: string; type: string; latitude: number | null; longitude: number | null; capturedAt: string } | null }
export interface DeliveryStatus { date: string; counts: Dashboard['today_counts']; routes: RouteStat[]; deliveries: DeliveryRow[] }
export interface Product { id: string; sku: string; name: string; description: string | null; category: string; unitLabel: string; unitPrice: number; imageUrl: string | null; isActive: boolean; isSubscribable: boolean; isAddonAvailable: boolean; sortOrder: number }
export interface CustomerRow { id: string; name: string | null; phone: string; status: string; walletBalance: number; lowBalance: boolean; activeSubscriptions: number; subscriptionSummary: string; streak: number; address: string | null; addressId: string | null; route: string | null; routeSequence: number | null }
export interface CustomerDetail {
  id: string; name: string | null; phone: string; email: string | null; status: string; walletBalance: number; streak: number;
  addresses: { id: string; line1: string; line2: string | null; city: string; pincode: string; deliveryInstructions: string | null; route: string | null }[];
  subscriptions: { id: string; product: string; unitLabel: string; quantity: number; frequency: string; weekdays: string[]; status: string; startDate: string; endDate: string | null; pauses: { startDate: string; endDate: string | null }[] }[];
  transactions: { id: string; type: 'CREDIT' | 'DEBIT'; category: string; amount: number; balanceAfter: number; description: string | null; reference: string; createdAt: string }[];
  deliveries: { id: string; date: string; status: string; failureReason: string | null; amount: number; items: string }[];
  adjustments: { id: string; type: string; amount: number; reason: string; admin: string | null; createdAt: string }[];
}
export interface Rider { id: string; name: string | null; phone: string; status: string; vehicleNumber: string | null; routes: string[]; todayStops: number }
export interface RouteInfo {
  id: string; code: string; name: string; description: string | null; isActive: boolean; defaultRiderId: string | null; defaultRiderName: string | null;
  assignments: { id: string; date: string; riderId: string; riderName: string | null }[];
  stops: { id: string; sequence: number; addressId: string; customerId: string; customerName: string | null; phone: string; address: string }[];
}
export interface Offer {
  id: string; code: string; title: string; description: string | null; type: 'RECHARGE_BONUS' | 'WALLET_CASHBACK' | 'INTRO_PRICE' | 'PERCENT_DISCOUNT' | 'FLAT_DISCOUNT';
  value: number; maxDiscountAmount: number | null; minTransactionAmount: number | null; validFrom: string; validUntil: string; perCustomerLimit: number; totalRedemptionLimit: number | null;
  isActive: boolean; eligibility: 'ALL_CUSTOMERS' | 'NEW_CUSTOMERS'; productCategory: string | null; redemptions: number; customersUsed: number; totalBenefit: number;
}
export interface Settings { orderCutoff: string; riderLockout: string; cutoffMinutes: number; lockoutMinutes: number; lowBalanceThreshold: number; timezone: string }
