export type Day = {
  day: string; users_total: number | null; active_users: number | null; new_users: number; editors: number; sessions: number;
  compiles: number; compiles_failed: number; compile_ms_p50: number | null; compile_ms_p95: number | null;
};

export type Overview = {
  now: { connections: number; people: number; projects: number };
  today: { active: number; signups: number; compiles: number; failed: number; demo: number; users: number; blocked: number; projects: number; templates: number; template_uses: number; template_reports: number; reported_templates: number };
  days: Day[];
  active: { period: 'week' | 'month'; start: string; users: number }[];
  countries: { country: string; users: number }[];
  signupCountries: { country: string; users: number }[];
  storage: { at: number; database_bytes: number; files_bytes: number; volume_bytes: number; volume_free_bytes: number } | null;
  demo: { day: string; compiles: number; failed: number; limited: number }[];
  storageDays:{ day: string; database_bytes: number; files_bytes: number }[];
  sampleDay: string | null;
  sampledAt: number | null;
  biggestProjects: { id: string; name: string; owner: string | null; bytes: number; files: number }[];
  biggestUsers: { id: string; name: string; bytes: number; projects: number }[];
};
