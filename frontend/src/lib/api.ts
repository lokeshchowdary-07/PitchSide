import axios from "axios";

const normalizeBaseUrl = (url?: string): string => (url ? url.trim().replace(/\/+$/, "") : "");

export const API_URL = normalizeBaseUrl(import.meta.env.VITE_API_URL);
export const SOCKET_URL = normalizeBaseUrl(import.meta.env.VITE_SOCKET_URL) || API_URL;

if (!API_URL) {
  console.error("VITE_API_URL is not configured. Set VITE_API_URL in your environment variables.");
}

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("pitchside_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getApiError(error: unknown, fallback = "Something went wrong"): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string; details?: Record<string, string[]> } | undefined;
    if (data?.details) {
      const firstField = Object.values(data.details).flat()[0];
      if (firstField) return `${data.message ?? "Validation error"}: ${firstField}`;
    }
    if (data?.message) return data.message;
    if (error.message) return error.message;
  }
  if (error instanceof Error) return error.message;
  return fallback;
}
