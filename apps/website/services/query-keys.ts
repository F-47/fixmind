export const queryKeys = {
  session: ["session"] as const,
  entitlementAll: ["entitlement"] as const,
  lessonCountAll: ["lesson-count"] as const,
  entitlement: (userId: string) => ["entitlement", userId] as const,
  lessonCount: (userId: string) => ["lesson-count", userId] as const,
};
