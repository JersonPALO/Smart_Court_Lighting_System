// ===== API CLIENT =====
// One axios instance used by every page. It adds the right login token to each request
// and sends the person back to the right login page when the token expires.
//
// There are two separate logins, so there are two separate tokens:
//   admin token -> used for the admin dashboard  (login page: /admin)
//   user token  -> used for the customer account (login page: /login)
import axios from "axios";

const ADMIN_KEY = "adminToken";
const USER_KEY = "userToken";

// Remove the old insecure copy from earlier versions of the app
localStorage.removeItem(ADMIN_KEY);

// Tokens live in sessionStorage: they are erased when the tab is closed.
export const getToken = () => sessionStorage.getItem(ADMIN_KEY);
export const setToken = (token) => sessionStorage.setItem(ADMIN_KEY, token);
export const clearToken = () => sessionStorage.removeItem(ADMIN_KEY);

export const getUserToken = () => sessionStorage.getItem(USER_KEY);
export const setUserToken = (token) => sessionStorage.setItem(USER_KEY, token);
export const clearUserToken = () => sessionStorage.removeItem(USER_KEY);

// True if the stored token exists and has not expired yet.
// (The server still checks every request, this only avoids showing a page that will fail.)
function tokenIsValid(getter, clearer) {
  const token = getter();
  if (!token) return false;

  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.exp && payload.exp * 1000 < Date.now()) {
      clearer();
      return false;
    }
    return true;
  } catch {
    clearer();
    return false;
  }
}

export const isLoggedIn = () => tokenIsValid(getToken, clearToken); // admin
export const isUserLoggedIn = () => tokenIsValid(getUserToken, clearUserToken); // customer

// Requests that belong to the customer account use the user token.
// (Creating a booking also sends it, so the booking is saved to the profile.)
const usesUserToken = (url = "") =>
  url.startsWith("/me") || url.startsWith("/account") ||
  url.startsWith("/bookings/create") || url.startsWith("/bookings/cancel");

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  timeout: 15000, // give up after 15 seconds instead of loading forever
});

// Attach the right token to every request
api.interceptors.request.use((config) => {
  const token = usesUserToken(config.url) ? getUserToken() : getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// If the server says "401 Unauthorized" while we hold a token, it has expired
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const url = error.config?.url;
      if (usesUserToken(url) && getUserToken()) {
        clearUserToken();
        window.location.assign("/login?expired=1");
      } else if (!usesUserToken(url) && getToken()) {
        clearToken();
        window.location.assign("/admin?expired=1");
      }
    }
    return Promise.reject(error);
  }
);

export default api;