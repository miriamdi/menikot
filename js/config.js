// =====================================================================
//  מניקות – site settings. This is the ONLY place to change settings.
// =====================================================================
window.MENIKOT_CONFIG = {
  // Full public address of the site, used only where a full URL is
  // required (social sharing tags). After changing it, run:
  //   python scripts/apply_site_url.py
  // which copies it into the <meta> tags of the HTML pages.
  SITE_URL: "https://miriamdi.github.io/menikot/",

  // Supabase (filled in at stage 2). Only the PUBLIC "anon"/"publishable"
  // key may ever go here. NEVER put the service_role/secret key here.
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",

  // Fallback copy of approved places, used when the database is unavailable.
  FALLBACK_DATA: "data/places.json"
};
