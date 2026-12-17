// ===== SUCCESS PAGE: PayMongo sends the customer back here after paying =====
// The payment is confirmed by the webhook, which can take a few seconds,
// so this page keeps asking the server until the booking is marked paid.
// Once it is paid, the page turns into a receipt with a live countdown.
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../api";
import { formatClock, useCountdown } from "../utils/countdown";

const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

// "Covered court, Open court" (or "None")
function listCourts(covered, open) {
  const names = [covered && "Covered court", open && "Open court"].filter(Boolean);
  return names.length ? names.join(", ") : "None";
}

// ===== THE RECEIPT =====
function Receipt({ bookingRef, booking }) {
  const secondsLeft = useCountdown(booking.remainingSeconds);
  const timeIsUp = secondsLeft === 0;

  return (
    <div className="receipt">
      <div className="scoreboard" role="timer" aria-live="off">
        <span className="scoreboard-label">{timeIsUp ? "Your time is up" : "Time left"}</span>
        <span className="scoreboard-time">{formatClock(secondsLeft)}</span>
      </div>

      <dl className="receipt-rows">
        <div>
          <dt>Reference</dt>
          <dd>{bookingRef}</dd>
        </div>
        <div>
          <dt>Courts</dt>
          <dd>{listCourts(booking.bookCovered, booking.bookOpen)}</dd>
        </div>
        <div>
          <dt>Floodlights</dt>
          <dd>{listCourts(booking.lightCovered, booking.lightOpen)}</dd>
        </div>
        <div>
          <dt>Duration</dt>
          <dd>
            {booking.durationHours} hour{booking.durationHours > 1 ? "s" : ""}
          </dd>
        </div>
        <div>
          <dt>Ends at</dt>
          <dd>
            {booking.endsAt
              ? new Date(booking.endsAt).toLocaleTimeString("en-PH", { timeStyle: "short" })
              : "-"}
          </dd>
        </div>
        <div className="receipt-total">
          <dt>Total paid</dt>
          <dd>{money.format(booking.amount / 100)}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function SuccessPage() {
  const [params] = useSearchParams();
  const bookingRef = params.get("bookingRef");
  const [booking, setBooking] = useState(null);
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    if (!bookingRef) return;

    let stopped = false;
    let tries = 0;
    let timer;

    const check = async () => {
      try {
        const res = await api.get(`/bookings/${encodeURIComponent(bookingRef)}/status`);
        if (stopped) return;
        setBooking(res.data);
        if (res.data.status !== "pending_payment") return; // final answer, stop asking
      } catch {
        // keep trying, the server may be busy
      }
      tries += 1;
      if (tries >= 20) return setGaveUp(true); // about 1 minute
      timer = setTimeout(check, 3000);
    };

    timer = setTimeout(check, 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [bookingRef]);

  const status = booking?.status;
  const isPaid = status === "paid" || status === "completed";

  let heading = "Confirming your payment...";
  let text = "This usually takes a few seconds. You can keep this page open.";

  if (!bookingRef) {
    heading = "Payment received";
    text = "Thank you. Your court will be ready shortly.";
  } else if (isPaid) {
    heading = "Payment successful";
    text = "Your court is ready. Enjoy your game!";
  } else if (status === "refund_needed" || status === "reset_refund_needed") {
    heading = "Payment received, court not available";
    text = `Someone else took the court first. Show reference ${bookingRef} to the staff to get your money back.`;
  } else if (status === "cancelled" || status === "expired") {
    heading = "Booking not completed";
    text = "We did not receive a payment for this booking. If you were charged, contact the staff.";
  } else if (gaveUp) {
    heading = "Still waiting for confirmation";
    text = `We have not received the payment yet. If you were charged, show reference ${bookingRef} to the staff.`;
  }

  return (
    <div className="narrow auth-page">
      <h1 className="title">{heading}</h1>
      <p className="subtitle">{text}</p>

      {isPaid ? (
        <Receipt bookingRef={bookingRef} booking={booking} />
      ) : (
        bookingRef && <p className="ref">Reference {bookingRef}</p>
      )}

      <div className="auth-back">
        <Link className="btn btn-primary" to="/book">
          {isPaid ? "Book again" : "Back to booking"}
        </Link>
      </div>
    </div>
  );
}