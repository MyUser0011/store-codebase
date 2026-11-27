// lib/budget.ts - capacity facts from the incident brief. Read-only inputs.
export const DB_MAX_CONNECTIONS = 140; // plan maximum
export const DB_RESERVED = 20; // superuser / admin headroom
export const DB_OTHER_SERVICES = 30; // other services on the same database
export const APP_BUDGET = DB_MAX_CONNECTIONS - DB_RESERVED - DB_OTHER_SERVICES; // 90

export const FORECAST_INSTANCES = 36; // function instances at the 14:00 peak
export const FORECAST_RPM = 1500; // checkout requests per minute at the peak
export const DB_REGION = "fra1"; // where the database lives

export const LIMITS = { maxErrorPct: 0.5, maxP95Ms: 800 };
