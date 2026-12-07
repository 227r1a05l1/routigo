import { useEffect, useId, useRef, useState } from 'react'
import { Map as MapLibreMap, Marker } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

const HYDERABAD_LOCATION = {
  latitude: 17.385,
  longitude: 78.4867,
}

const OSM_ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'

function isValidLocation(location) {
  return (
    location !== null &&
    typeof location === 'object' &&
    Number.isFinite(location.latitude) &&
    location.latitude >= -90 &&
    location.latitude <= 90 &&
    Number.isFinite(location.longitude) &&
    location.longitude >= -180 &&
    location.longitude <= 180
  )
}

function getPhotonSuggestion(feature, index) {
  const coordinates = feature?.geometry?.coordinates
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null

  const [longitude, latitude] = coordinates
  const location = { latitude, longitude }
  if (!isValidLocation(location)) return null

  const properties = feature.properties ?? {}
  const street = [properties.housenumber, properties.street]
    .filter(Boolean)
    .join(' ')
  const addressParts = [
    properties.name,
    street,
    properties.suburb,
    properties.locality,
    properties.district,
    properties.city,
    properties.county,
    properties.state,
    properties.country,
    properties.postcode,
  ]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .filter(
      (part, partIndex, parts) =>
        parts.findIndex(
          (candidate) => candidate.toLowerCase() === part.toLowerCase(),
        ) === partIndex,
    )

  const title =
    String(
      properties.name ||
        street ||
        properties.suburb ||
        properties.locality ||
        properties.city ||
        properties.state ||
        properties.country ||
        'Unnamed location',
    ).trim()
  const label = addressParts.join(', ') || title
  const details = addressParts.filter((part) => part !== title).join(', ')
  const id =
    properties.osm_type && properties.osm_id
      ? `${properties.osm_type}-${properties.osm_id}`
      : `${latitude}-${longitude}-${index}`

  return { details, id, label, location, title }
}

function placeMarker(map, markerRef, location) {
  if (!map) return

  if (markerRef.current) {
    markerRef.current.setLngLat([location.longitude, location.latitude])
  } else {
    markerRef.current = new Marker({ color: '#0b9b8a' })
      .setLngLat([location.longitude, location.latitude])
      .addTo(map)
  }
}

function MapLocationPicker({ initialLocation, onSelect }) {
  const mapContainerRef = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const onSelectRef = useRef(onSelect)
  const initialLocationRef = useRef(initialLocation)
  const skipSearchQueryRef = useRef('')
  const searchInputId = useId()
  const suggestionsId = useId()
  const [selectedLocation, setSelectedLocation] = useState(() =>
    isValidLocation(initialLocation) ? initialLocation : null,
  )
  const [mapError, setMapError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchNoResults, setSearchNoResults] = useState(false)
  const [searchError, setSearchError] = useState('')
  const hasInvalidInitialLocation =
    initialLocation != null && !isValidLocation(initialLocation)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    initialLocationRef.current = initialLocation
  }, [initialLocation])

  useEffect(() => {
    const query = searchQuery.trim()
    if (query.length < 3) return undefined
    if (skipSearchQueryRef.current === query) {
      skipSearchQueryRef.current = ''
      return undefined
    }
    skipSearchQueryRef.current = ''

    const controller = new AbortController()
    const timeoutId = window.setTimeout(async () => {
      try {
        const url = new URL('https://photon.komoot.io/api/')
        url.searchParams.set('q', query)
        url.searchParams.set('limit', '5')
        const response = await fetch(url, { signal: controller.signal })

        if (!response.ok) {
          throw new Error('Location search is temporarily unavailable.')
        }

        const result = await response.json()
        const nextSuggestions = Array.isArray(result?.features)
          ? result.features
              .slice(0, 5)
              .map(getPhotonSuggestion)
              .filter(Boolean)
          : []

        if (!controller.signal.aborted) {
          setSuggestions(nextSuggestions)
          setSearchNoResults(nextSuggestions.length === 0)
        }
      } catch (error) {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setSuggestions([])
        setSearchError(
          error instanceof Error &&
            error.message === 'Location search is temporarily unavailable.'
            ? 'Location search is temporarily unavailable. Please try again.'
            : 'Location search failed. Check your connection and try again.',
        )
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false)
      }
    }, 350)

    return () => {
      window.clearTimeout(timeoutId)
      controller.abort()
    }
  }, [searchQuery])

  function handleSuggestionSelect(suggestion) {
    const { label, location } = suggestion
    const map = mapRef.current

    if (map) {
      map.flyTo({
        center: [location.longitude, location.latitude],
        zoom: Math.max(map.getZoom(), 14),
      })
      placeMarker(map, markerRef, location)
    }

    setSelectedLocation(location)
    onSelectRef.current?.(location, label)
    skipSearchQueryRef.current = label.trim()
    setSearchQuery(label)
    setSuggestions([])
    setSearchNoResults(false)
    setSearchError('')
  }

  function handleClearSearch() {
    skipSearchQueryRef.current = ''
    setSearchQuery('')
    setSuggestions([])
    setSearchLoading(false)
    setSearchNoResults(false)
    setSearchError('')
  }

  useEffect(() => {
    const container = mapContainerRef.current
    if (!container || mapRef.current) return undefined

    const startingLocation = isValidLocation(initialLocationRef.current)
      ? initialLocationRef.current
      : HYDERABAD_LOCATION
    let map
    let disposed = false

    try {
      map = new MapLibreMap({
        container,
        style: {
          version: 8,
          sources: {
            openstreetmap: {
              type: 'raster',
              tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
              tileSize: 256,
              attribution: OSM_ATTRIBUTION,
            },
          },
          layers: [
            {
              id: 'openstreetmap-raster',
              type: 'raster',
              source: 'openstreetmap',
            },
          ],
        },
        center: [startingLocation.longitude, startingLocation.latitude],
        zoom: isValidLocation(initialLocationRef.current) ? 14 : 11,
        attributionControl: false,
      })
    } catch (error) {
      const initializationError =
        error instanceof Error
          ? `The map could not be initialized: ${error.message}`
          : 'The map could not be initialized. Use a browser with WebGL support.'
      queueMicrotask(() => {
        if (!disposed) setMapError(initializationError)
      })
      return () => {
        disposed = true
      }
    }

    mapRef.current = map

    if (isValidLocation(initialLocationRef.current)) {
      markerRef.current = new Marker({ color: '#0b9b8a' })
        .setLngLat([
          initialLocationRef.current.longitude,
          initialLocationRef.current.latitude,
        ])
        .addTo(map)
    }

    function handleMapClick(event) {
      const location = {
        latitude: event.lngLat.lat,
        longitude: event.lngLat.lng,
      }

      placeMarker(map, markerRef, location)
      setSelectedLocation(location)
      onSelectRef.current?.(location)
    }

    map.on('click', handleMapClick)

    return () => {
      disposed = true
      map.off('click', handleMapClick)
      markerRef.current?.remove()
      markerRef.current = null
      map.remove()
      mapRef.current = null
    }
  }, [])

  return (
    <section aria-label="Choose a map location" className="w-full">
      <p className="mb-2 text-sm text-slate-600">
        Click the map to select a location. Drag the map to explore.
      </p>
      <div className="relative z-20 mb-3 space-y-2">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <label
              className="mb-1.5 block text-sm font-medium text-slate-700"
              htmlFor={searchInputId}
            >
              Search for a place or address
            </label>
            <input
              aria-autocomplete="list"
              aria-controls={suggestionsId}
              aria-expanded={suggestions.length > 0}
              autoComplete="off"
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100"
              id={searchInputId}
              maxLength={150}
              onChange={(event) => {
                const nextQuery = event.target.value
                setSearchQuery(nextQuery)
                setSuggestions([])
                setSearchLoading(nextQuery.trim().length >= 3)
                setSearchNoResults(false)
                setSearchError('')
              }}
              placeholder="Search a street, suburb, or city"
              type="search"
              value={searchQuery}
            />
          </div>
          {searchQuery && (
            <button
              aria-label="Clear location search"
              className="min-h-11 shrink-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-teal-100"
              onClick={handleClearSearch}
              type="button"
            >
              Clear
            </button>
          )}
        </div>
        {searchQuery.trim().length > 0 && searchQuery.trim().length < 3 && (
          <p className="text-sm text-slate-600">Type at least 3 characters to search.</p>
        )}
        {searchLoading && (
          <p aria-live="polite" className="text-sm text-slate-600" role="status">
            Searching locations…
          </p>
        )}
        {searchNoResults && (
          <p aria-live="polite" className="text-sm text-slate-600" role="status">
            No locations found. Try a nearby suburb or city.
          </p>
        )}
        {searchError && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
            {searchError}
          </p>
        )}
        {suggestions.length > 0 && (
          <ul
            aria-label="Location suggestions"
            aria-live="polite"
            className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm"
            id={suggestionsId}
          >
            {suggestions.map((suggestion) => (
              <li className="border-b border-slate-100 last:border-b-0" key={suggestion.id}>
                <button
                  className="flex min-h-12 w-full flex-col items-start px-3.5 py-2.5 text-left transition hover:bg-teal-50 focus:bg-teal-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-teal-600"
                  onClick={() => handleSuggestionSelect(suggestion)}
                  type="button"
                >
                  <span className="text-sm font-semibold text-slate-900">
                    {suggestion.title}
                  </span>
                  {suggestion.details && (
                    <span className="mt-0.5 text-xs leading-5 text-slate-600">
                      {suggestion.details}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {hasInvalidInitialLocation && (
        <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
          The initial location is invalid. The map is centered on Hyderabad instead.
        </p>
      )}
      {mapError ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {mapError}
        </p>
      ) : (
        <div className="relative isolate overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
          <div
            aria-label="Interactive OpenStreetMap. Click to select coordinates."
            className="h-80 w-full sm:h-[420px]"
            ref={mapContainerRef}
          />
          <p className="pointer-events-none absolute bottom-2 right-2 z-10 rounded bg-white/95 px-2 py-1 text-[11px] leading-4 text-slate-800 shadow">
            ©{' '}
            <a
              className="pointer-events-auto underline underline-offset-2"
              href="https://www.openstreetmap.org/copyright"
              rel="noreferrer"
              target="_blank"
            >
              OpenStreetMap contributors
            </a>
          </p>
        </div>
      )}
      <div aria-live="polite" className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700" role="status">
        {selectedLocation ? (
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <span>
              <span className="font-semibold text-slate-900">Latitude:</span>{' '}
              {selectedLocation.latitude.toFixed(6)}
            </span>
            <span>
              <span className="font-semibold text-slate-900">Longitude:</span>{' '}
              {selectedLocation.longitude.toFixed(6)}
            </span>
          </p>
        ) : (
          <p>No location selected yet.</p>
        )}
      </div>
    </section>
  )
}

export default MapLocationPicker
