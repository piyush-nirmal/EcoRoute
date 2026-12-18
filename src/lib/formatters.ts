export function formatStatusLabel(status: string): string {
  const map: Record<string, string> = {
    pending: 'Pending',
    eligible_pool: 'Ready to share',
    proposed: 'Waiting approval',
    awaiting_approvals: 'Waiting for shops',
    approved: 'Approved',
    rejected: 'Rejected',
    optimised: 'Route ready',
    dispatched: 'On the road',
    planned: 'Planned',
    assigned: 'Driver assigned',
    in_progress: 'On the road',
    picked_up: 'Picked up',
    in_transit: 'On the way',
    delivered: 'Delivered',
    completed: 'Finished',
    failed: 'Failed',
    cancelled: 'Cancelled',
    available: 'Available',
    on_route: 'Driving route',
    offline: 'Offline',
    verified: 'Verified',
    actual_completed: 'Finished trip',
    estimated: 'Estimate',
  };
  return map[status] || status.replace(/_/g, ' ');
}

export function formatCategoryLabel(category: string): string {
  const map: Record<string, string> = {
    fresh_bakery: 'Fresh bakery',
    groceries: 'Groceries',
    household: 'Household items',
    pharmacy: 'Pharmacy',
    stationery: 'Stationery',
    fragile: 'Fragile items',
  };
  return map[category] || category.replace(/_/g, ' ');
}

export function formatRoleLabel(role: string): string {
  const map: Record<string, string> = {
    business_owner: 'Shop Owner',
    delivery_manager: 'Trip Manager',
    delivery_rider: 'Driver',
    admin: 'Admin',
  };
  return map[role] || role.replace(/_/g, ' ');
}
