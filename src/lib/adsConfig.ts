import { AppPage } from '../types/steamdrop';

/**
 * Centralized Adsterra ad configuration.
 *
 * NOTE on pasted snippet formats (verified directly from script URLs and params):
 * - 6c6c84c62a8178282aef0c40e8c2253f (bicea.org/22/..., atOptions 728x90) => Banner 728x90
 * - 717492e544ec29683660f70f47647b5c (bicea.org/21/... + container div)    => Native Banner
 * - f0d516ab4e67da4fc2a37ed8ae25912e (bicea.org/14/...)                    => Social Bar
 * - a4fd1f40ee2c777ef48909228f50db31 (afders.org/1/...)                    => Popunder
 */
export const ADSTERRA_CONFIG = {
  enableBanner728: true,
  enableNativeBanner: true,
  enableSocialBar: true,
  enablePopunder: true,

  banner728Path: '/ad-728x90.html',
  nativeBannerPath: '/ad-native.html',
  socialBarUrl: 'https://bicea.org/14/f0d516ab4e67da4fc2a37ed8ae25912e',
  popunderUrl: 'https://afders.org/1/a4fd1f40ee2c777ef48909228f50db31',

  // Minimum interval between Popunder script injections per browser session (30 min)
  popunderCooldownMs: 30 * 60 * 1000,
  popunderStorageKey: 'sd_ad_popunder_ts',
} as const;

// Content pages where in-page display ads (728x90 & Native Banner) can safely appear
export const DISPLAY_AD_PAGES: ReadonlySet<AppPage> = new Set<AppPage>([
  'home',
  'browse',
  'detail',
  'leaderboard',
  'giveaways',
  'notifications',
]);

// Pages where overlay scripts (Social Bar & Popunder) are strictly allowed
// Explicitly excludes: admin, owner-codes, premium (redeem), wheel (rewards), store (buy), submit, edit-profile
export const OVERLAY_AD_PAGES: ReadonlySet<AppPage> = new Set<AppPage>([
  'home',
  'browse',
  'detail',
  'leaderboard',
  'giveaways',
]);
