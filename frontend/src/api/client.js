import axios from 'axios';

function normalizeApiBaseUrl(rawUrl) {
  const cleaned = String(rawUrl || 'http://localhost:5000/api')
    .trim()
    .replace(/\/+$/, '');
  const withoutApiSuffix = cleaned.replace(/(?:\/api)+$/i, '');
  return `${withoutApiSuffix}/api`;
}

const configuredApiUrl = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL;
const API_BASE_URL = normalizeApiBaseUrl(
  configuredApiUrl ||
    (import.meta.env.DEV ? '/api' : 'https://pharmacy-module-qwk1.onrender.com/api')
);

let accessTokenMemory = localStorage.getItem('pharmacy_access_token') || '';

export function setAccessToken(token) {
  accessTokenMemory = token || '';
  if (token) {
    localStorage.setItem('pharmacy_access_token', token);
  } else {
    localStorage.removeItem('pharmacy_access_token');
  }
}

export function getAccessToken() {
  return accessTokenMemory;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token && !config.url?.includes('/auth/login')) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise = null;

function isAuthenticationRequest(url = '') {
  return /\/auth\/(login|refresh)(?:[/?#]|$)/.test(url);
}

function clearSession() {
  setAccessToken('');
  localStorage.removeItem('pharmacy_refresh_token');
  window.dispatchEvent(new Event('pharmacy:unauthorized'));
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (
      error.response?.status === 401 &&
      !originalRequest?._retry &&
      !isAuthenticationRequest(originalRequest?.url)
    ) {
      originalRequest._retry = true;
      if (!refreshPromise) {
        const storedRefresh = localStorage.getItem('pharmacy_refresh_token') || '';
        if (!storedRefresh) {
          clearSession();
          return Promise.reject(error);
        }

        refreshPromise = axios
          .post(
            `${API_BASE_URL}/auth/refresh`,
            { refreshToken: storedRefresh },
            { withCredentials: true, timeout: apiClient.defaults.timeout }
          )
          .then((res) => {
            const { accessToken, refreshToken } = res.data.data || {};
            if (!accessToken || !refreshToken) {
              throw new Error('The server returned an invalid refresh response');
            }
            setAccessToken(accessToken);
            localStorage.setItem('pharmacy_refresh_token', refreshToken);
            return accessToken;
          })
          .catch((refreshError) => {
            const status = refreshError.response?.status;
            if (status === 401 || status === 403) {
              clearSession();
            }
            throw refreshError;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      const token = await refreshPromise;
      originalRequest.headers.Authorization = `Bearer ${token}`;
      return apiClient(originalRequest);
    }
    return Promise.reject(error);
  }
);

export function getApiErrorMessage(err, fallback = 'Something went wrong') {
  const details = err?.response?.data?.error?.details;
  if (Array.isArray(details) && details.length > 0) {
    return details.map((d) => d.message).filter(Boolean).join('; ');
  }
  const status = err?.response?.status;
  const code = err?.response?.data?.error?.code;
  if (code === 'DATABASE_UNAVAILABLE') {
    return 'The pharmacy database is temporarily unavailable. Please try again shortly.';
  }
  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
    return 'The request timed out. Check your connection and try again.';
  }
  if (!err?.response && err?.request) {
    return 'Cannot reach the pharmacy server. Check the API URL, allowed frontend origin (CORS), and your network connection.';
  }
  if (status >= 500) {
    return 'The pharmacy server encountered an error. Please try again shortly.';
  }

  return err?.response?.data?.error?.message ||
    err?.response?.data?.message ||
    err?.message ||
    fallback;
}

export function getApiFieldErrors(err) {
  const details = err?.response?.data?.error?.details;
  if (!Array.isArray(details)) return {};
  const map = {};
  for (const item of details) {
    if (item?.field && item?.message && !map[item.field]) {
      map[item.field] = item.message;
    }
  }
  return map;
}
