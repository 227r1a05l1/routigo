import { CarFront } from 'lucide-react'
import { Link } from 'react-router-dom'

function Brand() {
  return (
    <Link aria-label="CommuteMate home" className="brand" to="/">
      <span className="brand-mark">
        <CarFront aria-hidden="true" size={21} />
      </span>
      <span>CommuteMate</span>
    </Link>
  )
}

export default Brand
