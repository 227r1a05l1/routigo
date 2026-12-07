import { ArrowRight, CarFront, Clock3, Leaf, Search, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'

function CommutePreview() {
  return (
    <div aria-label="Example Hyderabad carpool journey" className="commute-visual">
      <div aria-hidden="true" className="visual-orbit" />
      <div className="floating-badge badge-top">
        <Clock3 aria-hidden="true" size={18} />
        <div>
          <strong>On your way</strong>
          <span>Less time in traffic</span>
        </div>
      </div>
      <article className="commute-card">
        <div className="commute-card-top">
          <p className="commute-card-label">Your morning commute</p>
          <span className="live-pill"><span /> Sample ride</span>
        </div>
        <div className="route">
          <div aria-hidden="true" className="route-points">
            <span className="route-point" />
            <span className="route-line" />
            <span className="route-point destination" />
          </div>
          <div className="route-location">
            <strong>Jubilee Hills</strong>
            <span>Pickup · Road No. 36</span>
          </div>
          <span className="route-time">8:15 AM</span>
          <div aria-hidden="true" />
          <div className="route-location">
            <strong>HITEC City</strong>
            <span>Drop-off · Cyber Towers</span>
          </div>
          <span className="route-time">8:45 AM</span>
        </div>
        <div className="card-divider" />
        <div className="ride-match">
          <div className="rider">
            <span aria-hidden="true" className="rider-avatar">AK</span>
            <div className="rider-details">
              <strong>Meet your carpool</strong>
              <span>Verified office commuter</span>
            </div>
          </div>
          <span className="match-seats">2 seats</span>
        </div>
      </article>
      <div className="floating-badge badge-bottom">
        <Leaf aria-hidden="true" size={18} />
        <div>
          <strong>One less car</strong>
          <span>A lighter daily commute</span>
        </div>
      </div>
    </div>
  )
}

function HeroSection() {
  const { loading, user } = useAuth()
  const actionPath = user ? '/dashboard' : '/register'

  return (
    <section className="hero-section">
      <div className="hero-inner page-container">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> For everyday trips to work in Hyderabad</p>
          <h1>Get to work, <span>together.</span></h1>
          <p className="hero-description">
            Find a ride going your way, or share your car with people heading to work.
          </p>
          <div className="hero-actions">
            {!loading && (
              <>
                <Link className="button button-primary" to={actionPath}>
                  <Search aria-hidden="true" size={19} />
                  Find a Ride
                  <ArrowRight aria-hidden="true" size={17} />
                </Link>
                <Link className="button button-secondary" to={actionPath}>
                  <CarFront aria-hidden="true" size={19} />
                  Offer a Ride
                </Link>
              </>
            )}
          </div>
          <p className="hero-note">
            <ShieldCheck aria-hidden="true" size={16} />
            Built for everyday office commutes in Hyderabad
          </p>
        </div>
        <CommutePreview />
      </div>
    </section>
  )
}

export default HeroSection
