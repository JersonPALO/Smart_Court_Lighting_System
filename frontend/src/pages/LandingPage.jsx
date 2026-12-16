// ===== LANDING PAGE (loads first at http://localhost:5173/) =====
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import CourtDiagram from "../components/CourtDiagram";

export default function LandingPage() {
  // Alternates between the Covered Court (0) and Open Court (1) background photos
  const [activeSlide, setActiveSlide] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev === 0 ? 1 : 0));
    }, 6000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="landing">
      {/* ===== FULL-SCREEN HERO WITH ANIMATED TWO-COURT BACKGROUND ===== */}
      <section className="landing-hero">
        <div className="landing-bg" aria-hidden="true">
          <div className={`landing-bg-slide ${activeSlide === 0 ? "is-active" : ""}`}>
            <CourtDiagram variant="covered" busy={false} lit={true} />
          </div>
          <div className={`landing-bg-slide ${activeSlide === 1 ? "is-active" : ""}`}>
            <CourtDiagram variant="open" busy={false} lit={true} />
          </div>
          <div className="landing-bg-overlay" />
        </div>

        <div className="landing-hero-content">
          {/* Logo */}
          <div className="landing-logo">
            <span className="landing-logo-mark" aria-hidden="true">
              <svg viewBox="0 0 36 36" width="28" height="28" fill="none">
                <circle cx="18" cy="18" r="14" stroke="#08101a" strokeWidth="2.6" />
                <path d="M4 18h28M18 4v28" stroke="#08101a" strokeWidth="2.4" />
                <path
                  d="M8.5 7.5c3.5 3.2 5.5 6.8 5.5 10.5s-2 7.3-5.5 10.5M27.5 7.5c-3.5 3.2-5.5 6.8-5.5 10.5s2 7.3 5.5 10.5"
                  stroke="#08101a"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="landing-logo-text">Court Lights</span>
          </div>

          {/* Title */}
          <h1 className="landing-title">
            Reserve the Court. <span>Own the Night.</span>
          </h1>

          {/* Attractive Callout Message */}
          <p className="landing-lead">
            <strong>Sign up now!</strong> Book our Covered or Open Court in seconds, pay effortlessly via GCash, and
            step onto a bright, ready-to-play court with automated floodlights.
          </p>

          {/* Sign Up & Login Actions */}
          <div className="landing-cta">
            <Link to="/register" className="btn btn-primary landing-btn-main">
              Sign Up Now
            </Link>
            <Link to="/login" className="btn btn-secondary landing-btn-alt">
              Already have an account? Log In
            </Link>
          </div>

          {/* Court Slide Indicator */}
          <div className="landing-dots" aria-label="Featured court background">
            <button
              type="button"
              className={`landing-dot ${activeSlide === 0 ? "is-active" : ""}`}
              onClick={() => setActiveSlide(0)}
              aria-label="Show Covered Court background"
            />
            <button
              type="button"
              className={`landing-dot ${activeSlide === 1 ? "is-active" : ""}`}
              onClick={() => setActiveSlide(1)}
              aria-label="Show Open Court background"
            />
          </div>
        </div>

        {/* Smooth blend into the black About section below */}
        <div className="landing-fade-bottom" aria-hidden="true" />
      </section>

      {/* ===== BLENDED BLACK ABOUT SECTION ===== */}
      <section className="landing-about" id="about">
        <div className="landing-about-inner">
          <span className="landing-about-kicker">About Court Lights</span>
          <h2 className="landing-about-title">Smart court rentals built for hassle-free games.</h2>
          <p className="landing-about-desc">
            No more waiting on manual confirmations or dark courts. Court Lights connects real-time online reservations
            and GCash payments directly to our venue&apos;s floodlight control system—so the moment your booked hour
            starts, your court and lights are ready for tip-off.
          </p>

          <div className="landing-about-grid">
            <div className="landing-about-card">
              <h3>Covered &amp; Open Courts</h3>
              <p>
                Choose between our weather-proof indoor hardwood Covered Court or our breezy outdoor fenced Open
                Court—or reserve both for tournaments and group runs.
              </p>
            </div>

            <div className="landing-about-card">
              <h3>Automated Floodlights</h3>
              <p>
                Add optional floodlights to any session. Once your booking is confirmed, the lights power on
                automatically for your exact scheduled duration.
              </p>
            </div>

            <div className="landing-about-card">
              <h3>Live Status &amp; Easy GCash</h3>
              <p>
                See which court is open right now, lock in your slot with fast GCash checkout, and track all your
                active and past bookings in one account.
              </p>
            </div>
          </div>

          <div className="landing-about-footer">
            <Link to="/register" className="btn btn-primary landing-btn-main">
              Create Your Free Account
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}