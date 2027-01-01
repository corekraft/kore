export const COCKPIT_SCREEN_FLAG = 'undercurrent.cockpit-screen';
export const COCKPIT_LANES_FLAG = 'undercurrent.cockpit-lanes';
export const COCKPIT_FACTORY_FLAG = 'undercurrent.cockpit-factory';
export const COCKPIT_UPTIME_STRIP_FLAG = 'undercurrent.cockpit-uptime-strip';
export const COCKPIT_GLANCE_STAGES_FLAG = 'undercurrent.cockpit-glance-stages';
export const COCKPIT_PRODUCT_CARD_FLAG = 'undercurrent.cockpit-product-card';
export const COCKPIT_PLATFORM_CARDS_FLAG = 'undercurrent.cockpit-platform-cards';
export const FLAGS_KEY = ['flags'] as const;
export const SESSION_END_FLAG = 'undercurrent.session-end';
export const FLAGS_RETRY_FLAG = 'undercurrent.flags-retry';

export function platformCardsOn(onFlags: readonly string[]): boolean {
  return onFlags.includes(COCKPIT_PLATFORM_CARDS_FLAG);
}

export function productCardsOn(onFlags: readonly string[]): boolean {
  return onFlags.includes('undercurrent.cockpit-product-card');
}
