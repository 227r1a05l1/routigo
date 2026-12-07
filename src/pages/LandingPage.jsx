import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { useAuth } from '../auth/useAuth.js'
import '../App.css'
import Brand from '../components/Brand.jsx'
import BenefitsSection from '../sections/BenefitsSection.jsx'
import HeroSection from '../sections/HeroSection.jsx'
import HowItWorksSection from '../sections/HowItWorksSection.jsx'
import SiteFooter from '../sections/SiteFooter.jsx'

const navigationLinks = [
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Why CommuteMate', href: '#benefits' },
]

function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { loading, user } = useAuth()
  const closeMenu = () => setMenuOpen(false)

  return (
    <>
      <header className="site-header">
        <div className="header-inner page-container">
          <Brand />
          <button
            aria-controls="primary-navigation"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="menu-toggle"
            onClick={() => setMenuOpen((isOpen) => !isOpen)}
            type="button"
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
          <nav
            aria-label="Main navigation"
            className={`primary-navigation${menuOpen ? ' is-open' : ''}`}
            id="primary-navigation"
          >
            {navigationLinks.map((link) => (
              <a href={link.href} key={link.href} onClick={closeMenu}>
                {link.label}
              </a>
            ))}
            {!loading && (
              user ? (
                <Link className="nav-cta" onClick={closeMenu} to="/dashboard">
                  Dashboard
                </Link>
              ) : (
                <>
                  <Link onClick={closeMenu} to="/login">Log in</Link>
                  <Link className="nav-cta" onClick={closeMenu} to="/register">
                    Get started
                  </Link>
                </>
              )
            )}
          </nav>
        </div>
      </header>

      <main>
        <HeroSection />
        <HowItWorksSection />
        <BenefitsSection />
      </main>
      <SiteFooter />
    </>
  )
}

export default LandingPage
