// ===== APP: all the pages and their addresses =====
import { BrowserRouter, Routes, Route } from "react-router-dom";
import AppShell from "./components/AppShell";
import ProtectedRoute from "./components/ProtectedRoute";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import ProfilePage from "./pages/ProfilePage";
import AdminLoginPage from "./pages/AdminLoginPage";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import SuccessPage from "./pages/SuccessPage";
import CancelPage from "./pages/CancelPage";
import NotFoundPage from "./pages/NotFoundPage";
import "./GlobalStyle.css";

export default function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          {/* Booking page: only after logging in */}
          <Route
            path="/"
            element={
              <ProtectedRoute area="user">
                <HomePage />
              </ProtectedRoute>
            }
          />
          {/* Customer account */}
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute area="user">
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          {/* Admin */}
          <Route path="/admin" element={<AdminLoginPage />} />
          {/* The dashboard is only visible to a logged-in admin */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="/success" element={<SuccessPage />} />
          <Route path="/cancel" element={<CancelPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}