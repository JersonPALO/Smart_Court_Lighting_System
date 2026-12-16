// ===== APP: all the pages and their addresses =====
import { BrowserRouter, Routes, Route } from "react-router-dom";
import AppShell from "./components/AppShell";
import ProtectedRoute from "./components/ProtectedRoute";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import ProfilePage from "./pages/ProfilePage";
import ChangePasswordPage from "./pages/ChangePasswordPage";
import EditProfilePage from "./pages/EditProfilePage";
import AdminProfilePage from "./pages/AdminProfilePage";
import AdminEditProfilePage from "./pages/AdminEditProfilePage";
import RegisterPage from "./pages/RegisterPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import AdminLoginPage from "./pages/AdminLoginPage";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import SuccessPage from "./pages/SuccessPage";
import CancelPage from "./pages/CancelPage";
import NotFoundPage from "./pages/NotFoundPage";
import LandingPage from "./pages/LandingPage";
import "./GlobalStyle.css";

export default function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          {/* Booking page: only after logging in */}
          <Route
            path="/book"
            element={
              <ProtectedRoute area="user">
                <HomePage />
              </ProtectedRoute>
            }
          />
          {/* Customer account */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/admin/forgot-password" element={<ForgotPasswordPage area="admin" />} />
          <Route path="/admin/reset-password" element={<ResetPasswordPage area="admin" />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute area="user">
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/edit-profile"
            element={
              <ProtectedRoute area="user">
                <EditProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/change-password"
            element={
              <ProtectedRoute area="user">
                <ChangePasswordPage />
              </ProtectedRoute>
            }
          />
          {/* Admin */}
          <Route path="/admin" element={<AdminLoginPage />} />
          <Route
            path="/admin/profile"
            element={
              <ProtectedRoute>
                <AdminProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/edit-profile"
            element={
              <ProtectedRoute>
                <AdminEditProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/change-password"
            element={
              <ProtectedRoute>
                <ChangePasswordPage area="admin" />
              </ProtectedRoute>
            }
          />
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