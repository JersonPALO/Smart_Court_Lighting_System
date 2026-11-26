// ===== 404: shown for any address that does not exist =====
import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <div className="narrow">
      <h1 className="title">Page not found</h1>
      <p className="subtitle">This address does not exist.</p>
      <Link className="btn btn-primary" to="/">
        Back to booking
      </Link>
    </div>
  );
}
