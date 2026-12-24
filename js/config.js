// =====================================================================
//  מניקות – site settings. This is the ONLY place to change settings.
// =====================================================================
window.MENIKOT_CONFIG = {
  // Full public address of the site, used only where a full URL is
  // required (social sharing tags). After changing it, run:
  //   python scripts/apply_site_url.py
  // which copies it into the <meta> tags of the HTML pages.
  SITE_URL: "https://menikot.netlify.app/",

  // Supabase (filled in at stage 2). Only the PUBLIC "anon"/"publishable"
  // key may ever go here. NEVER put the service_role/secret key here.
  SUPABASE_URL: "https://adrqzqvgvuhossvahlqi.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_gFNlrVPCs9VXaay5smTBEQ_3fcJqVPU",

  // Fallback copy of approved places, used when the database is unavailable.
  FALLBACK_DATA: "data/places.json"
};
