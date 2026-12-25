/* Copy to provider-config.js only in a private candidate checkout.
 * Browser uses only a publishable key. Do not put secrets in this file.
 * Keep disabled until the approved production project and account are confirmed.
 */
window.PARTY_POINTS_SUPABASE_CONFIG = Object.freeze({
  enabled: false,
  url: '',
  publishableKey: '',
  adminUid: '',
  allowRestore: false,
  allowAI: false
});
