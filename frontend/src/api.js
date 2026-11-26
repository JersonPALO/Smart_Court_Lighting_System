// ===== API CLIENT =====
// One axios instance used by every page. It adds the admin token to requests
// and sends the admin back to the login page when the token expires.
import axios from "axios";

const TOKEN_KEY = "adminToken";

// Remove the old insecure copy from earlier versions of the app
localStorage.removeItem(TOKEN_KEY);

// The token lives in sessionStorage: it is erased when the tab is closed.
export const getToken = () => sessionStorage.getItem(TOKEN_KEY);
export const setToken = (token) => sessionStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => sessionStorage.removeItem(TOKEN_KEY);

// True if there is a token that has not expired yet.
// (The server still checks every request, this only avoids showing a page that will fail.)
export function isLoggedIn() {
  const token = getToken();
  if (!token) return false;

  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.exp && payload.exp * 1000 < Date.now()) {
      clearToken();
      return false;
    }
    return true;
  } catch {
    clearToken();
    return false;
  }
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  timeout: 15000, // give up after 15 seconds instead of loading forever
});

// Attach the admin token to every request
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// If the server says "401 Unauthorized" while we hold a token, it has expired
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && getToken()) {
      clearToken();
      window.location.assign("/admin?expired=1");
    }
    return Promise.reject(error);
  }
);

export default api;
