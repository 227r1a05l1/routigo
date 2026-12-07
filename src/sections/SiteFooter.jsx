import { MapPin } from 'lucide-react'
import Brand from '../components/Brand.jsx'

const currentYear = new Date().getFullYear()

function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-inner page-container">
        <Brand />
        <span className="footer-copy">© {currentYear} CommuteMate. Better commutes, together.</span>
        <span className="footer-location"><MapPin aria-hidden="true" size={14} /> Hyderabad, India</span>
      </div>
    </footer>
  )
}

export default SiteFooter
