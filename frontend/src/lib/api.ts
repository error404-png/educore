import { supabase } from "@/lib/supabase";
import type { UserRole } from "@/types/educore";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || "/api/v1";

export const DEV_ROLE_STORAGE_KEY = "educore_dev_role";
export const TARGET_SCHOOL_STORAGE_KEY = "educore_target_school_id";
export const IS_DEMO_SWITCH_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_SWITCH === "true";

export function getTargetSchoolId(): string | null {
  return localStorage.getItem(TARGET_SCHOOL_STORAGE_KEY);
}

export function setTargetSchoolId(schoolId: string | null): void {
  if (schoolId) {
    localStorage.setItem(TARGET_SCHOOL_STORAGE_KEY, schoolId);
  } else {
    localStorage.removeItem(TARGET_SCHOOL_STORAGE_KEY);
  }
}

export function getStoredDevRole(): UserRole | null {
  if (!IS_DEMO_SWITCH_ENABLED) return null;
  const val = localStorage.getItem(DEV_ROLE_STORAGE_KEY);
  if (
    val === "administrator" ||
    val === "school_admin" ||
    val === "admin" ||
    val === "teacher" ||
    val === "parent" ||
    val === "student"
  ) {
    return val;
  }
  return null;
}

export function setStoredDevRole(role: UserRole | null): void {
  if (!IS_DEMO_SWITCH_ENABLED) return;
  if (role) {
    localStorage.setItem(DEV_ROLE_STORAGE_KEY, role);
  } else {
    localStorage.removeItem(DEV_ROLE_STORAGE_KEY);
  }
}

async function buildAuthHeaders(
  initialHeaders?: HeadersInit,
  hasJsonBody?: boolean,
  devRoleOverride?: UserRole | null,
): Promise<Headers> {
  const headers = new Headers(initialHeaders);
  if (!headers.has("Content-Type") && hasJsonBody) {
    headers.set("Content-Type", "application/json");
  }

  let hasBearer = false;
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
      hasBearer = true;
    }
  }

  if (!hasBearer && IS_DEMO_SWITCH_ENABLED) {
    const devRole = devRoleOverride !== undefined ? devRoleOverride : getStoredDevRole();
    if (devRole) {
      headers.set("X-Dev-Role", devRole);
    }
  }

  const targetSchoolId = getTargetSchoolId();
  if (targetSchoolId) {
    headers.set("X-Target-School-Id", targetSchoolId);
  }

  return headers;
}

async function parseErrorMessage(response: Response): Promise<string> {
  let message = `Request failed with status ${response.status}`;
  try {
    const payload = (await response.json()) as { detail?: string };
    if (payload.detail) message = payload.detail;
  } catch {
    // Ignore JSON parse failures on non-JSON error responses
  }
  return message;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  devRoleOverride?: UserRole | null,
): Promise<T> {
  const headers = await buildAuthHeaders(options.headers, Boolean(options.body), devRoleOverride);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as T;
}

async function triggerBlobDownload(response: Response, fallbackFilename: string): Promise<void> {
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fallbackFilename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function downloadPdf(path: string, fallbackFilename: string): Promise<void> {
  const headers = await buildAuthHeaders(undefined, false);
  const response = await fetch(`${API_BASE_URL}${path}`, { headers });
  await triggerBlobDownload(response, fallbackFilename);
}

export async function downloadPostPdf(
  path: string,
  body: unknown,
  fallbackFilename: string,
): Promise<void> {
  const headers = await buildAuthHeaders(undefined, true);
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  await triggerBlobDownload(response, fallbackFilename);
}

export async function uploadFormData<T>(path: string, formData: FormData): Promise<T> {
  const headers = await buildAuthHeaders(undefined, false);
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers,
    body: formData,
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  return (await response.json()) as T;
}
