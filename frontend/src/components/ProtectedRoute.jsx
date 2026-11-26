// ===== Only lets a logged-in admin see the page inside =====
import { Navigate } from "react-router-dom";
import { isLoggedIn } from "../api";

export default function ProtectedRoute({ children }) {
  return isLoggedIn() ? children : <Navigate to="/admin" replace />;
}
