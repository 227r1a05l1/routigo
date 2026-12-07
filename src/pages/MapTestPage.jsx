import { useState } from 'react'
import MapLocationPicker from '../components/MapLocationPicker.jsx'

const initialLocation = {
  latitude: 17.385,
  longitude: 78.4867,
}

function MapTestPage() {
  const [selectedLocation, setSelectedLocation] = useState(initialLocation)

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
            CommuteMate map tools
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            CommuteMate – Location Picker Test
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Click the map to select a location. The selected coordinates will update below.
          </p>
        </header>

        <section
          aria-label="Location picker test"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
        >
          <MapLocationPicker
            initialLocation={initialLocation}
            onSelect={setSelectedLocation}
          />

          <div
            aria-live="polite"
            className="mt-5 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2"
            role="status"
          >
            <p className="text-sm text-slate-700">
              <span className="font-semibold text-slate-900">Selected latitude:</span>{' '}
              {selectedLocation.latitude.toFixed(6)}
            </p>
            <p className="text-sm text-slate-700">
              <span className="font-semibold text-slate-900">Selected longitude:</span>{' '}
              {selectedLocation.longitude.toFixed(6)}
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}

export default MapTestPage
