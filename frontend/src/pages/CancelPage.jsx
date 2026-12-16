// ===== CANCEL PAGE: the customer left the PayMongo page without paying =====
import { useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import api from "../api";

export default function CancelPage() {
  const [params] = useSearchParams();
  const bookingRef = params.get("bookingRef");
  const [failed, setFailed] = useState(false);

  // Release the court that was being held for this booking
  useEffect(() => {
    if (!bookingRef) return;
    api.post("/bookings/cancel", { bookingRef }).catch(() => setFailed(true));
  }, [bookingRef]);

  return (
    <div className="narrow">
      <h1 className="title">Payment cancelled</h1>
      <p className="subtitle">
        {failed
          ? "Nothing was charged. The court will be released automatically in a few minutes."
          : "Nothing was charged and the court is free again."}
      </p>
      <Link className="btn btn-primary" to="/book">
        Back to booking
      </Link>
    </div>
  );
}
