/**
 * Task Orchard configuration
 *
 * Once you create a Google Cloud OAuth 2.0 Web Client ID, you can either:
 *   1. Paste it into the in-app "Connect Google Tasks" dialog (saved in your browser), OR
 *   2. Set DEFAULT_GOOGLE_CLIENT_ID below and push to GitHub so every device connects automatically.
 */
export const CONFIG = {
  APP_NAME: 'Task Orchard',
  ALLOWED_DOMAIN: 'tabanag.com',
  DEFAULT_GOOGLE_CLIENT_ID:
    '25084813637-hr7ijrbr5jehn5fb9p54e49997ksf8vn.apps.googleusercontent.com',
  GOOGLE_TASKS_SCOPES: [
    'https://www.googleapis.com/auth/tasks',
    'https://www.googleapis.com/auth/userinfo.email',
  ].join(' '),
  STORAGE_KEYS: {
    CLIENT_ID: 'orchard_google_client_id',
    TOKEN: 'orchard_google_access_token',
    TOKEN_EXPIRY: 'orchard_google_token_expiry',
    USER_EMAIL: 'orchard_google_user_email',
    CONNECTED_MODE: 'orchard_google_connected',
    CACHED_GOOGLE_DATA: 'orchard_google_cache_v1',
    DEMO_DATA: 'orchard_demo_data_v2',
    SELECTED_LIST: 'orchard_selected_list',
    SHOW_HARVESTED: 'orchard_show_harvested',
    SORT_BY: 'orchard_sort_by',
  },
};
