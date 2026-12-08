import { CarFront } from 'lucide-react'
import { Link } from 'react-router-dom'

function Brand() {
  return (
    <Link aria-label="Routigo home" className="brand" to="/">
      <span className="brand-mark">
        <CarFront aria-hidden="true" size={21} />
      </span>
      <span>Routigo</span>
    </Link>
  )
}

export default Brand
