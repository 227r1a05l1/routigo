import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowRightFromLine,
  CalendarDays,
  CarFront,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  CircleUserRound,
  CircleHelp,
  LoaderCircle,
  MapPin,
  Pause,
  Phone,
  Plus,
  Play,
  Route,
  Search,
  Trash2,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import Brand from '../components/Brand.jsx'
import { supabase } from '../lib/supabase.js'

const MapLocationPicker = lazy(() => import('../components/MapLocationPicker.jsx'))

const emptyVehicleForm = {
  model: '',
  registrationNumber: '',
  color: '',
  totalSeats: '',
}

const weekdays = [
  { label: 'Monday', value: 'mon' },
  { label: 'Tuesday', value: 'tue' },
  { label: 'Wednesday', value: 'wed' },
  { label: 'Thursday', value: 'thu' },
  { label: 'Friday', value: 'fri' },
  { label: 'Saturday', value: 'sat' },
  { label: 'Sunday', value: 'sun' },
]

const emptyRouteForm = {
  vehicleId: '',
  startLocation: '',
  destination: '',
  departureTime: '',
  commuteDays: [],
  availableSeats: '',
  contributionPerPassenger: '',
}

const roleLabels = {
  driver: 'Driver',
  passenger: 'Passenger',
  both: 'Driver and Passenger',
}

const earthRadiusMeters = 6371008.8
const maxCorridorDistanceMeters = 2000

function toCoordinatePair(location) {
  if (
    !location ||
    location.latitude == null ||
    location.longitude == null ||
    (typeof location.latitude === 'string' && !location.latitude.trim()) ||
    (typeof location.longitude === 'string' && !location.longitude.trim())
  ) {
    return null
  }

  const latitude = Number(location.latitude)
  const longitude = Number(location.longitude)
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null
  }

  return { latitude, longitude }
}

function getRouteCoordinates(route) {
  const start = toCoordinatePair({
    latitude: route.start_latitude,
    longitude: route.start_longitude,
  })
  const destination = toCoordinatePair({
    latitude: route.destination_latitude,
    longitude: route.destination_longitude,
  })

  return start && destination ? { start, destination } : null
}

function toRadians(degrees) {
  return (degrees * Math.PI) / 180
}

function getDistanceMeters(firstPoint, secondPoint) {
  const firstLatitude = toRadians(firstPoint.latitude)
  const secondLatitude = toRadians(secondPoint.latitude)
  const latitudeDelta = secondLatitude - firstLatitude
  const longitudeDelta = toRadians(secondPoint.longitude - firstPoint.longitude)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDelta / 2) ** 2
  const normalizedHaversine = Math.max(0, Math.min(1, haversine))

  return (
    2 *
    earthRadiusMeters *
    Math.atan2(
      Math.sqrt(normalizedHaversine),
      Math.sqrt(1 - normalizedHaversine),
    )
  )
}

function getInitialBearingRadians(start, end) {
  const startLatitude = toRadians(start.latitude)
  const endLatitude = toRadians(end.latitude)
  const longitudeDelta = toRadians(end.longitude - start.longitude)
  const y = Math.sin(longitudeDelta) * Math.cos(endLatitude)
  const x =
    Math.cos(startLatitude) * Math.sin(endLatitude) -
    Math.sin(startLatitude) * Math.cos(endLatitude) * Math.cos(longitudeDelta)

  return Math.atan2(y, x)
}

function getPointOnSegmentMatch(start, end, point) {
  const segmentLengthMeters = getDistanceMeters(start, end)
  if (segmentLengthMeters < 1) return null

  const startToPointMeters = getDistanceMeters(start, point)
  const bearingDifference =
    getInitialBearingRadians(start, point) -
    getInitialBearingRadians(start, end)
  const startToPointRadians = startToPointMeters / earthRadiusMeters
  const alongTrackMeters =
    Math.atan2(
      Math.sin(startToPointRadians) * Math.cos(bearingDifference),
      Math.cos(startToPointRadians),
    ) * earthRadiusMeters
  const progress = Math.max(
    0,
    Math.min(1, alongTrackMeters / segmentLengthMeters),
  )

  let distanceFromSegmentMeters
  if (alongTrackMeters < 0) {
    distanceFromSegmentMeters = startToPointMeters
  } else if (alongTrackMeters > segmentLengthMeters) {
    distanceFromSegmentMeters = getDistanceMeters(end, point)
  } else {
    const crossTrackSine =
      Math.sin(startToPointRadians) * Math.sin(bearingDifference)
    const crossTrackRadians = Math.asin(
      Math.max(-1, Math.min(1, crossTrackSine)),
    )
    distanceFromSegmentMeters = Math.abs(crossTrackRadians * earthRadiusMeters)
  }

  return { distanceFromSegmentMeters, progress }
}

function getGeographicRouteMatch(route, pickup, dropoff) {
  const routeCoordinates = getRouteCoordinates(route)
  if (!routeCoordinates) return null

  const pickupPosition = getPointOnSegmentMatch(
    routeCoordinates.start,
    routeCoordinates.destination,
    pickup,
  )
  const dropoffPosition = getPointOnSegmentMatch(
    routeCoordinates.start,
    routeCoordinates.destination,
    dropoff,
  )
  if (
    !pickupPosition ||
    !dropoffPosition ||
    pickupPosition.distanceFromSegmentMeters > maxCorridorDistanceMeters ||
    dropoffPosition.distanceFromSegmentMeters > maxCorridorDistanceMeters ||
    pickupPosition.progress >= dropoffPosition.progress
  ) {
    return null
  }

  return {
    ...route,
    matchType: 'geographic',
    pickupCorridorDistanceMeters: pickupPosition.distanceFromSegmentMeters,
    dropoffCorridorDistanceMeters: dropoffPosition.distanceFromSegmentMeters,
  }
}

function formatCorridorDistance(distanceMeters) {
  return distanceMeters < 1000
    ? `${Math.round(distanceMeters)} m`
    : `${(distanceMeters / 1000).toFixed(1)} km`
}

function formatContributionPerPassenger(amount) {
  if (amount === null || amount === undefined || amount === '') {
    return 'Contribution not set'
  }

  const numericAmount = Number(amount)
  if (!Number.isFinite(numericAmount) || numericAmount < 0) {
    return 'Contribution unavailable'
  }

  const formattedAmount = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(numericAmount)
  return numericAmount === 0 ? `${formattedAmount} (free ride)` : formattedAmount
}

function formatContributionTotal(amount, seats) {
  if (amount === null || amount === undefined || amount === '') {
    return 'Not recorded'
  }

  const numericAmount = Number(amount)
  const seatCount = Number(seats)
  if (
    !Number.isFinite(numericAmount) ||
    numericAmount < 0 ||
    !Number.isSafeInteger(seatCount) ||
    seatCount < 1
  ) {
    return 'Unavailable'
  }

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(numericAmount * seatCount)
}

function contributionValuesEqual(firstAmount, secondAmount) {
  if (firstAmount === null || firstAmount === undefined) {
    return secondAmount === null || secondAmount === undefined
  }
  if (secondAmount === null || secondAmount === undefined) return false

  const firstNumeric = Number(firstAmount)
  const secondNumeric = Number(secondAmount)
  return Number.isFinite(firstNumeric) && firstNumeric === secondNumeric
}

async function fetchVehicles(userId) {
  const { data, error } = await supabase
    .from('vehicles')
    .select('id, vehicle_model, vehicle_color, total_seats')
    .eq('owner_id', userId)

  if (error) throw error
  return data ?? []
}

async function fetchDriverRoutes(userId) {
  const { data, error } = await supabase
    .from('commute_routes')
    .select(
      'id, vehicle_id, start_location, destination, departure_time, commute_days, available_seats, is_active, created_at, contribution_per_passenger',
    )
    .eq('driver_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

async function fetchPassengerRouteMatches(search, searchCoordinates) {
  const selectFields =
    'id, start_location, destination, departure_time, commute_days, available_seats, is_active, vehicle_id, start_latitude, start_longitude, destination_latitude, destination_longitude, contribution_per_passenger'
  const pickupText = search.pickup.trim()
  const destinationText = search.destination.trim()
  const pickup = toCoordinatePair(searchCoordinates?.pickup)
  const dropoff = toCoordinatePair(searchCoordinates?.destination)
  const buildActiveRouteQuery = () =>
    supabase
      .from('commute_routes')
      .select(selectFields)
      .eq('is_active', true)
      .gte('departure_time', search.preferredTime)
      .order('departure_time', { ascending: true })

  let routes
  if (pickup && dropoff) {
    const geographicQuery = buildActiveRouteQuery()
      .not('start_latitude', 'is', null)
      .not('start_longitude', 'is', null)
      .not('destination_latitude', 'is', null)
      .not('destination_longitude', 'is', null)
    const textFallbackQuery =
      pickupText && destinationText
        ? buildActiveRouteQuery()
            .ilike('start_location', `%${pickupText}%`)
            .ilike('destination', `%${destinationText}%`)
            .or(
              'start_latitude.is.null,start_longitude.is.null,destination_latitude.is.null,destination_longitude.is.null',
            )
        : Promise.resolve({ data: [], error: null })
    const [geographicResult, textFallbackResult] = await Promise.all([
      geographicQuery,
      textFallbackQuery,
    ])

    if (geographicResult.error) throw geographicResult.error
    if (textFallbackResult.error) throw textFallbackResult.error

    const matchesById = new Map()
    for (const route of geographicResult.data ?? []) {
      const match = getGeographicRouteMatch(route, pickup, dropoff)
      if (match) matchesById.set(route.id, match)
    }
    for (const route of textFallbackResult.data ?? []) {
      if (!matchesById.has(route.id)) {
        matchesById.set(route.id, {
          ...route,
          matchType: 'text',
          matchReason: 'Driver commute coordinates are unavailable',
        })
      }
    }

    routes = [...matchesById.values()].sort((first, second) =>
      first.departure_time.localeCompare(second.departure_time),
    )
  } else {
    const { data, error } = await buildActiveRouteQuery()
      .ilike('start_location', `%${pickupText}%`)
      .ilike('destination', `%${destinationText}%`)

    if (error) throw error

    routes = (data ?? []).map((route) => ({
      ...route,
      matchType: 'text',
      matchReason: pickup || dropoff
        ? 'Select both map locations for geographic matching'
        : 'Map locations were not selected',
    }))
  }

  const vehicleIds = [...new Set(routes.map((route) => route.vehicle_id).filter(Boolean))]
  if (vehicleIds.length === 0) {
    return { routes: routes.map((route) => ({ ...route, vehicle: null })), vehicleError: null }
  }

  const { data: vehicles, error: vehicleError } = await supabase
    .from('vehicles')
    .select('id, vehicle_model, vehicle_color')
    .in('id', vehicleIds)

  if (vehicleError) {
    return {
      routes: routes.map((route) => ({ ...route, vehicle: null })),
      vehicleError,
    }
  }

  const vehicleById = new Map((vehicles ?? []).map((vehicle) => [vehicle.id, vehicle]))
  return {
    routes: routes.map((route) => ({
      ...route,
      vehicle: vehicleById.get(route.vehicle_id) ?? null,
    })),
    vehicleError: null,
  }
}

async function fetchPassengerRideRequests(passengerId) {
  const { data, error } = await supabase
    .from('ride_requests')
    .select('id, route_id, pickup_location, drop_location, requested_seats, status, created_at, quoted_contribution_per_passenger, accepted_contribution_per_passenger')
    .eq('passenger_id', passengerId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

async function fetchIncomingRideRequests(routeIds) {
  if (routeIds.length === 0) return []

  const { data, error } = await supabase
    .from('ride_requests')
    .select('id, route_id, pickup_location, drop_location, requested_seats, status, created_at, quoted_contribution_per_passenger, accepted_contribution_per_passenger')
    .in('route_id', routeIds)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

async function fetchDismissedRideRequestIds(userId) {
  const { data, error } = await supabase
    .from('ride_request_dismissals')
    .select('ride_request_id')
    .eq('user_id', userId)

  if (error) throw error
  return (data ?? []).map((dismissal) => dismissal.ride_request_id)
}

function normalizePhoneNumber(phone) {
  return phone.trim().replace(/[\s().-]/g, '')
}

function isValidMobileNumber(phone) {
  if (/^\+91/.test(phone)) return /^\+91[6-9]\d{9}$/.test(phone)
  return /^(?:[6-9]\d{9}|\+[1-9]\d{7,14})$/.test(phone)
}

async function fetchAcceptedRideRequestContact(requestId) {
  const { data, error } = await supabase.rpc(
    'get_accepted_ride_request_contact',
    { p_request_id: requestId },
  )

  if (error) throw error
  const contactRow = Array.isArray(data) ? data[0] : data
  return contactRow
    ? { phone: contactRow.contact_phone ?? null }
    : null
}

function formatRequestStatus(status) {
  return status
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function getRequestStatusClassName(status) {
  if (status === 'accepted') return 'border border-emerald-200 bg-emerald-100 text-emerald-950'
  if (status === 'pending') return 'border border-amber-200 bg-amber-100 text-amber-950'
  if (status === 'rejected') return 'border border-rose-200 bg-rose-100 text-rose-950'
  if (status === 'cancelled') return 'border border-slate-300 bg-slate-200 text-slate-900'
  return 'border border-slate-300 bg-slate-100 text-slate-800'
}

function getCreatedAtTime(record) {
  const timestamp = Date.parse(record.created_at ?? '')
  return Number.isFinite(timestamp) ? timestamp : 0
}

function compareNewestFirst(first, second) {
  return getCreatedAtTime(second) - getCreatedAtTime(first)
}

function sortRequestsByPriority(requests, priorities) {
  return [...requests].sort((first, second) => {
    const firstPriority = priorities[first.status] ?? 2
    const secondPriority = priorities[second.status] ?? 2
    return firstPriority - secondPriority || compareNewestFirst(first, second)
  })
}

function ViewAllButton({ controls, expanded, label, onClick, total }) {
  return (
    <button
      aria-controls={controls}
      aria-expanded={expanded}
      className="view-all-button mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900"
      onClick={onClick}
      type="button"
    >
      {expanded ? (
        <>
          Show less
          <ChevronUp aria-hidden="true" size={17} />
        </>
      ) : (
        <>
          View all {label}
          <span className="font-normal text-slate-600">({total})</span>
          <ChevronDown aria-hidden="true" size={17} />
        </>
      )}
    </button>
  )
}

function getSupabaseErrorMessage(error) {
  if (!error || typeof error !== 'object') return 'Unknown Supabase error'

  const message =
    'message' in error && typeof error.message === 'string'
      ? error.message
      : 'Unknown Supabase error'
  const code = 'code' in error && typeof error.code === 'string' ? error.code : ''

  return code ? `${message} (code: ${code})` : message
}

function LoadingSkeletonCards({ label, count = 2 }) {
  return (
    <div aria-label={label} className="dashboard-skeleton-grid" role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, index) => (
        <div aria-hidden="true" className="dashboard-skeleton-card" key={index}>
          <span className="dashboard-skeleton-line w-2/5" />
          <span className="dashboard-skeleton-line mt-4 w-4/5" />
          <span className="dashboard-skeleton-line mt-3 w-3/5" />
        </div>
      ))}
    </div>
  )
}

function MapExpansion({ children, isOpen }) {
  const [isMounted, setIsMounted] = useState(isOpen)

  useEffect(() => {
    let animationFrame
    let closeTimer

    if (isOpen) {
      animationFrame = window.requestAnimationFrame(() => setIsMounted(true))
    } else if (isMounted) {
      closeTimer = window.setTimeout(() => setIsMounted(false), 240)
    }

    return () => {
      if (animationFrame !== undefined) window.cancelAnimationFrame(animationFrame)
      if (closeTimer !== undefined) window.clearTimeout(closeTimer)
    }
  }, [isOpen, isMounted])

  if (!isMounted) return null

  return (
    <div aria-hidden={!isOpen} className={`map-disclosure${isOpen ? ' is-open' : ''}`} inert={!isOpen}>
      <div className="map-disclosure-inner">{children}</div>
    </div>
  )
}

function CollapsibleRecordList({
  controls,
  expanded,
  initialCount,
  items,
  label,
  onToggle,
  renderItem,
}) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.slice(0, initialCount).map(renderItem)}
      </div>
      {items.length > initialCount && (
        <>
          <div
            aria-hidden={!expanded}
            className={`dashboard-extra-list${expanded ? ' is-open' : ''}`}
            id={controls}
            inert={!expanded}
          >
            <div className="dashboard-extra-list-inner grid gap-3 sm:grid-cols-2">
              {items.slice(initialCount).map(renderItem)}
            </div>
          </div>
          <ViewAllButton
            controls={controls}
            expanded={expanded}
            label={label}
            onClick={onToggle}
            total={items.length}
          />
        </>
      )}
    </>
  )
}

function DashboardPage() {
  const navigate = useNavigate()
  const { signOut, user } = useAuth()
  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileError, setProfileError] = useState('')
  const [profileName, setProfileName] = useState('')
  const [profilePhone, setProfilePhone] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileSaveError, setProfileSaveError] = useState('')
  const [profileSaveSuccess, setProfileSaveSuccess] = useState('')
  const [vehicles, setVehicles] = useState([])
  const [vehiclesLoading, setVehiclesLoading] = useState(false)
  const [vehiclesError, setVehiclesError] = useState('')
  const [showAllVehicles, setShowAllVehicles] = useState(false)
  const [vehicleForm, setVehicleForm] = useState(emptyVehicleForm)
  const [vehicleSubmitting, setVehicleSubmitting] = useState(false)
  const [vehicleFormError, setVehicleFormError] = useState('')
  const [vehicleSuccess, setVehicleSuccess] = useState('')
  const [routes, setRoutes] = useState([])
  const [routesLoading, setRoutesLoading] = useState(false)
  const [routesError, setRoutesError] = useState('')
  const [showAllCommutes, setShowAllCommutes] = useState(false)
  const [routeForm, setRouteForm] = useState(emptyRouteForm)
  const [routeCoordinates, setRouteCoordinates] = useState({
    start: null,
    destination: null,
  })
  const [activeRouteMap, setActiveRouteMap] = useState('')
  const [routeSubmitting, setRouteSubmitting] = useState(false)
  const [routeFormError, setRouteFormError] = useState('')
  const [routeSuccess, setRouteSuccess] = useState('')
  const [routeActionError, setRouteActionError] = useState('')
  const [updatingRouteId, setUpdatingRouteId] = useState('')
  const [deletingRouteId, setDeletingRouteId] = useState('')
  const [passengerSearch, setPassengerSearch] = useState({
    pickup: '',
    destination: '',
    preferredTime: '',
  })
  const [passengerSearchCoordinates, setPassengerSearchCoordinates] = useState({
    pickup: null,
    destination: null,
  })
  const [activePassengerSearchMap, setActivePassengerSearchMap] = useState('')
  const [passengerRoutes, setPassengerRoutes] = useState([])
  const [passengerSearchLoading, setPassengerSearchLoading] = useState(false)
  const [passengerSearchError, setPassengerSearchError] = useState('')
  const [passengerVehicleNotice, setPassengerVehicleNotice] = useState('')
  const [passengerSearchAttempted, setPassengerSearchAttempted] = useState(false)
  const [myRequests, setMyRequests] = useState([])
  const [myRequestsLoading, setMyRequestsLoading] = useState(false)
  const [myRequestsError, setMyRequestsError] = useState('')
  const [myRequestsNotice, setMyRequestsNotice] = useState('')
  const [acceptedRequestContacts, setAcceptedRequestContacts] = useState({})
  const [requestUpdateNotice, setRequestUpdateNotice] = useState('')
  const [automaticRequestRefreshError, setAutomaticRequestRefreshError] = useState('')
  const [showAllMyRequests, setShowAllMyRequests] = useState(false)
  const [dismissedRequestIds, setDismissedRequestIds] = useState([])
  const [dismissedRequestsLoading, setDismissedRequestsLoading] = useState(false)
  const [dismissedRequestsError, setDismissedRequestsError] = useState('')
  const [dismissingRequestId, setDismissingRequestId] = useState('')
  const [passengerRequestRouteId, setPassengerRequestRouteId] = useState('')
  const [passengerRequestForm, setPassengerRequestForm] = useState({
    pickupLocation: '',
    dropLocation: '',
    requestedSeats: '1',
  })
  const [passengerRequestCoordinates, setPassengerRequestCoordinates] = useState({
    pickup: null,
    drop: null,
  })
  const [activePassengerRequestMap, setActivePassengerRequestMap] = useState('')
  const [passengerRequestSubmitting, setPassengerRequestSubmitting] = useState(false)
  const [passengerRequestError, setPassengerRequestError] = useState('')
  const [passengerRequestSuccess, setPassengerRequestSuccess] = useState('')
  const [cancellingRequestId, setCancellingRequestId] = useState('')
  const [incomingRequests, setIncomingRequests] = useState([])
  const [incomingRequestsLoading, setIncomingRequestsLoading] = useState(false)
  const [incomingRequestsError, setIncomingRequestsError] = useState('')
  const [showAllIncomingRequests, setShowAllIncomingRequests] = useState(false)
  const [driverRequestActionId, setDriverRequestActionId] = useState('')
  const [driverRequestActionError, setDriverRequestActionError] = useState('')
  const [driverRequestActionSuccess, setDriverRequestActionSuccess] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')
  const requestPollingSnapshotRef = useRef({
    passengerStatuses: new Map(),
    passengerInitialized: false,
    incomingRequestIds: new Set(),
    incomingInitialized: false,
  })
  const requestPollInFlightRef = useRef(false)
  const requestMutationStateRef = useRef({ activeCount: 0, version: 0 })
  const acceptedRequestContactCacheRef = useRef(new Map())
  const contactLookupMountedRef = useRef(false)

  function beginRequestMutation() {
    requestMutationStateRef.current.activeCount += 1
    requestMutationStateRef.current.version += 1
  }

  function finishRequestMutation() {
    requestMutationStateRef.current.activeCount -= 1
  }

  useEffect(() => {
    contactLookupMountedRef.current = true
    return () => {
      contactLookupMountedRef.current = false
    }
  }, [])

  useEffect(() => {
    let active = true

    async function loadProfile() {
      if (!user?.id) {
        setProfileError('Unable to identify the signed-in user.')
        setProfileLoading(false)
        return
      }

      setProfileLoading(true)
      setProfileError('')

      try {
        const { data, error: queryError } = await supabase
          .from('profiles')
          .select('full_name, role, phone')
          .eq('id', user.id)
          .maybeSingle()

        if (queryError) throw queryError
        if (active) {
          setProfile(data)
          setProfileName(data?.full_name ?? '')
          setProfilePhone(data?.phone ?? '')
        }
      } catch (profileLoadError) {
        if (active) {
          setProfile(null)
          setProfileName('')
          setProfilePhone('')
          setProfileError(
            profileLoadError instanceof Error
              ? profileLoadError.message
              : 'Unable to load your profile. Please try again.',
          )
        }
      } finally {
        if (active) setProfileLoading(false)
      }
    }

    void loadProfile()

    return () => {
      active = false
    }
  }, [user?.id])

  const canRegisterVehicle = profile?.role === 'driver' || profile?.role === 'both'
  const canSendRideRequests = profile?.role === 'passenger' || profile?.role === 'both'
  const driverRouteIds = routes.map((route) => route.id)
  const driverRouteIdsKey = driverRouteIds.join(',')

  useEffect(() => {
    let active = true

    async function loadVehicles() {
      if (!canRegisterVehicle) {
        setVehicles([])
        setVehiclesLoading(false)
        setVehiclesError('')
        return
      }

      if (!user?.id) {
        setVehicles([])
        setVehiclesLoading(false)
        setVehiclesError('Your sign-in session is unavailable. Please log in again.')
        return
      }

      setVehiclesLoading(true)
      setVehiclesError('')
      try {
        const savedVehicles = await fetchVehicles(user.id)
        if (active) setVehicles(savedVehicles)
      } catch (vehicleLoadError) {
        if (active) {
          setVehicles([])
          setVehiclesError(
            import.meta.env.DEV
              ? `We couldn’t load your vehicles: ${getSupabaseErrorMessage(vehicleLoadError)}`
              : 'We couldn’t load your vehicles. Please refresh and try again.',
          )
        }
      } finally {
        if (active) setVehiclesLoading(false)
      }
    }

    void loadVehicles()

    return () => {
      active = false
    }
  }, [canRegisterVehicle, user?.id])

  useEffect(() => {
    let active = true

    async function loadRoutes() {
      if (!canRegisterVehicle) {
        setRoutes([])
        setRoutesLoading(false)
        setRoutesError('')
        return
      }

      if (!user?.id) {
        setRoutes([])
        setRoutesLoading(false)
        setRoutesError('Your sign-in session is unavailable. Please log in again.')
        return
      }

      setRoutesLoading(true)
      setRoutesError('')
      try {
        const savedRoutes = await fetchDriverRoutes(user.id)
        if (active) setRoutes(savedRoutes)
      } catch (routeLoadError) {
        if (active) {
          setRoutes([])
          setRoutesError(
            import.meta.env.DEV
              ? `We couldn’t load your routes: ${getSupabaseErrorMessage(routeLoadError)}`
              : 'We couldn’t load your routes. Please refresh and try again.',
          )
        }
      } finally {
        if (active) setRoutesLoading(false)
      }
    }

    void loadRoutes()

    return () => {
      active = false
    }
  }, [canRegisterVehicle, user?.id])

  useEffect(() => {
    let active = true

    async function loadMyRequests() {
      if (!canSendRideRequests) {
        setMyRequests([])
        setMyRequestsLoading(false)
        setMyRequestsError('')
        return
      }

      if (!user?.id) {
        setMyRequests([])
        setMyRequestsLoading(false)
        setMyRequestsError('Your sign-in session is unavailable. Please log in again.')
        return
      }

      setMyRequestsLoading(true)
      setMyRequestsError('')
      try {
        const savedRequests = await fetchPassengerRideRequests(user.id)
        if (active) {
          setMyRequests(savedRequests)
          requestPollingSnapshotRef.current.passengerStatuses = new Map(
            savedRequests.map((request) => [request.id, request.status]),
          )
          requestPollingSnapshotRef.current.passengerInitialized = true
        }
      } catch (requestLoadError) {
        if (active) {
          setMyRequests([])
          setMyRequestsError(
            import.meta.env.DEV
              ? `We couldn’t load your ride requests: ${getSupabaseErrorMessage(requestLoadError)}`
              : 'We couldn’t load your ride requests. Please try again.',
          )
        }
      } finally {
        if (active) setMyRequestsLoading(false)
      }
    }

    void loadMyRequests()

    return () => {
      active = false
    }
  }, [canSendRideRequests, user?.id])

  useEffect(() => {
    let active = true

    async function loadIncomingRequests() {
      if (!canRegisterVehicle) {
        setIncomingRequests([])
        setIncomingRequestsLoading(false)
        setIncomingRequestsError('')
        return
      }

      if (!user?.id) {
        setIncomingRequests([])
        setIncomingRequestsLoading(false)
        setIncomingRequestsError('Your sign-in session is unavailable. Please log in again.')
        return
      }

      const routeIds = routes.map((route) => route.id)
      if (routeIds.length === 0) {
        setIncomingRequests([])
        setIncomingRequestsLoading(false)
        setIncomingRequestsError('')
        return
      }

      setIncomingRequestsLoading(true)
      setIncomingRequestsError('')
      try {
        const savedRequests = await fetchIncomingRideRequests(routeIds)
        if (active) {
          setIncomingRequests(savedRequests)
          if (!requestPollingSnapshotRef.current.incomingInitialized) {
            requestPollingSnapshotRef.current.incomingRequestIds = new Set(
              savedRequests.map((request) => request.id),
            )
            requestPollingSnapshotRef.current.incomingInitialized = true
          }
        }
      } catch (requestLoadError) {
        if (active) {
          setIncomingRequests([])
          setIncomingRequestsError(
            import.meta.env.DEV
              ? `We couldn’t load incoming requests: ${getSupabaseErrorMessage(requestLoadError)}`
              : 'We couldn’t load incoming requests. Please try again.',
          )
        }
      } finally {
        if (active) setIncomingRequestsLoading(false)
      }
    }

    void loadIncomingRequests()

    return () => {
      active = false
    }
  }, [canRegisterVehicle, routes, user?.id])

  useEffect(() => {
    const acceptedRequests = [...myRequests, ...incomingRequests].filter(
      (request) => request.status === 'accepted',
    )

    for (const request of acceptedRequests) {
      if (acceptedRequestContactCacheRef.current.has(request.id)) continue

      acceptedRequestContactCacheRef.current.set(request.id, {
        status: 'loading',
      })
      setAcceptedRequestContacts((currentContacts) => ({
        ...currentContacts,
        [request.id]: { status: 'loading' },
      }))

      void fetchAcceptedRideRequestContact(request.id)
        .then((contact) => {
          const result = contact
            ? { status: 'ready', phone: contact.phone }
            : { status: 'unavailable' }
          acceptedRequestContactCacheRef.current.set(request.id, result)
          if (contactLookupMountedRef.current) {
            setAcceptedRequestContacts((currentContacts) => ({
              ...currentContacts,
              [request.id]: result,
            }))
          }
        })
        .catch((contactError) => {
          const result = {
            status: 'error',
            message: import.meta.env.DEV
              ? `Contact number could not be loaded: ${getSupabaseErrorMessage(contactError)}`
              : 'Contact number could not be loaded. Please try again later.',
          }
          acceptedRequestContactCacheRef.current.set(request.id, result)
          if (contactLookupMountedRef.current) {
            setAcceptedRequestContacts((currentContacts) => ({
              ...currentContacts,
              [request.id]: result,
            }))
          }
        })
    }
  }, [incomingRequests, myRequests])

  useEffect(() => {
    if (
      !user?.id ||
      (!canRegisterVehicle && !canSendRideRequests)
    ) {
      return undefined
    }

    let active = true
    let intervalId = null
    const routeIds = driverRouteIdsKey.split(',').filter(Boolean)

    async function refreshRequests() {
      if (
        !active ||
        document.visibilityState === 'hidden' ||
        requestPollInFlightRef.current ||
        myRequestsLoading ||
        incomingRequestsLoading ||
        (canRegisterVehicle && routesLoading) ||
        requestMutationStateRef.current.activeCount > 0
      ) {
        return
      }

      const tasks = []
      if (canSendRideRequests) {
        tasks.push({
          kind: 'passenger',
          promise: fetchPassengerRideRequests(user.id),
        })
      }
      if (canRegisterVehicle && routeIds.length > 0) {
        tasks.push({
          kind: 'driver',
          promise: fetchIncomingRideRequests(routeIds),
        })
      }
      if (tasks.length === 0) {
        setAutomaticRequestRefreshError('')
        return
      }

      requestPollInFlightRef.current = true
      const mutationVersion = requestMutationStateRef.current.version
      try {
        const results = await Promise.allSettled(
          tasks.map((task) => task.promise),
        )
        if (
          !active ||
          document.visibilityState === 'hidden' ||
          requestMutationStateRef.current.activeCount > 0 ||
          requestMutationStateRef.current.version !== mutationVersion
        ) {
          return
        }

        let refreshFailed = false
        const updateMessages = []
        results.forEach((result, index) => {
          if (result.status === 'rejected') {
            refreshFailed = true
            return
          }

          const requests = result.value
          if (tasks[index].kind === 'passenger') {
            const snapshot = requestPollingSnapshotRef.current
            const changedRequests = snapshot.passengerInitialized
              ? requests.filter(
                  (request) =>
                    snapshot.passengerStatuses.has(request.id) &&
                    snapshot.passengerStatuses.get(request.id) !== request.status,
                )
              : []

            snapshot.passengerStatuses = new Map(
              requests.map((request) => [request.id, request.status]),
            )
            snapshot.passengerInitialized = true
            setMyRequests(requests)

            if (changedRequests.length === 1) {
              updateMessages.push(
                `Your ride request is now ${formatRequestStatus(changedRequests[0].status)}.`,
              )
            } else if (changedRequests.length > 1) {
              const changedStatuses = [
                ...new Set(
                  changedRequests.map((request) =>
                    formatRequestStatus(request.status),
                  ),
                ),
              ]
              updateMessages.push(
                `Statuses changed for ${changedRequests.length} of your ride requests: ${changedStatuses.join(', ')}.`,
              )
            }
            return
          }

          const snapshot = requestPollingSnapshotRef.current
          const newPendingRequests = snapshot.incomingInitialized
            ? requests.filter(
                (request) =>
                  request.status === 'pending' &&
                  !snapshot.incomingRequestIds.has(request.id),
              )
            : []

          snapshot.incomingRequestIds = new Set(
            requests.map((request) => request.id),
          )
          snapshot.incomingInitialized = true
          setIncomingRequests(requests)

          if (newPendingRequests.length > 0) {
            updateMessages.push(
              `${newPendingRequests.length} new ride request${newPendingRequests.length === 1 ? '' : 's'} received.`,
            )
          }
        })

        setAutomaticRequestRefreshError(
          refreshFailed
            ? 'Automatic request updates failed. We’ll retry in 30 seconds.'
            : '',
        )
        if (updateMessages.length > 0) {
          setRequestUpdateNotice(updateMessages.join(' '))
        }
      } finally {
        requestPollInFlightRef.current = false
      }
    }

    function stopPolling() {
      if (intervalId !== null) {
        window.clearInterval(intervalId)
        intervalId = null
      }
    }

    function startPolling() {
      if (intervalId === null && document.visibilityState !== 'hidden') {
        intervalId = window.setInterval(() => {
          void refreshRequests()
        }, 30000)
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        stopPolling()
        return
      }

      startPolling()
      void refreshRequests()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    startPolling()

    return () => {
      active = false
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [
    canRegisterVehicle,
    canSendRideRequests,
    driverRouteIdsKey,
    incomingRequestsLoading,
    myRequestsLoading,
    routesLoading,
    user?.id,
  ])

  useEffect(() => {
    let active = true

    async function loadDismissedRideRequests() {
      if (!user?.id || (!canSendRideRequests && !canRegisterVehicle)) {
        setDismissedRequestIds([])
        setDismissedRequestsLoading(false)
        setDismissedRequestsError('')
        return
      }

      setDismissedRequestsLoading(true)
      setDismissedRequestsError('')
      try {
        const requestIds = await fetchDismissedRideRequestIds(user.id)
        if (active) setDismissedRequestIds(requestIds)
      } catch (dismissalLoadError) {
        if (active) {
          setDismissedRequestsError(
            import.meta.env.DEV
              ? `Request list controls are unavailable: ${getSupabaseErrorMessage(dismissalLoadError)}`
              : 'Request list controls are unavailable. Please try again later.',
          )
        }
      } finally {
        if (active) setDismissedRequestsLoading(false)
      }
    }

    void loadDismissedRideRequests()

    return () => {
      active = false
    }
  }, [canRegisterVehicle, canSendRideRequests, user?.id])

  async function handleProfileSave(event) {
    event.preventDefault()
    setProfileSaveError('')
    setProfileSaveSuccess('')

    const fullName = profileName.trim()
    const phone = normalizePhoneNumber(profilePhone)
    if (fullName.length < 2 || fullName.length > 100) {
      setProfileSaveError('Enter your full name (2 to 100 characters).')
      return
    }
    if (phone && !isValidMobileNumber(phone)) {
      setProfileSaveError(
        'Enter a valid mobile number: a 10-digit Indian number or an international number beginning with +.',
      )
      return
    }
    if (!user?.id) {
      setProfileSaveError('Your account could not be identified. Please log in again.')
      return
    }

    setProfileSaving(true)
    try {
      const { data: updatedProfile, error: updateError } = await supabase
        .from('profiles')
        .update({ full_name: fullName, phone: phone || null })
        .eq('id', user.id)
        .select('full_name, role, phone')
        .maybeSingle()

      if (updateError) throw updateError
      if (!updatedProfile) {
        setProfileSaveError('Your profile could not be updated. Refresh and try again.')
        return
      }

      setProfile(updatedProfile)
      setProfileName(updatedProfile.full_name ?? fullName)
      setProfilePhone(updatedProfile.phone ?? '')
      setProfileSaveSuccess('Your profile was updated.')
    } catch (updateError) {
      setProfileSaveError(
        import.meta.env.DEV
          ? `We couldn’t update your profile: ${getSupabaseErrorMessage(updateError)}`
          : 'We couldn’t update your profile. Please try again.',
      )
    } finally {
      setProfileSaving(false)
    }
  }

  function renderAcceptedRequestContact(request, contactRole) {
    if (request.status !== 'accepted') return null

    const contact = acceptedRequestContacts[request.id]
    const phone = contact?.phone?.trim()

    return (
      <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-teal-950">
          <Phone aria-hidden="true" size={17} />
          Contact — {contactRole}
        </p>
        {!contact || contact.status === 'loading' ? (
          <p aria-live="polite" className="mt-2 text-sm text-slate-700" role="status">
            Loading contact number…
          </p>
        ) : contact.status === 'error' ? (
          <p className="mt-2 text-sm text-rose-800" role="alert">
            {contact.message}
          </p>
        ) : contact.status === 'unavailable' ? (
          <p className="mt-2 text-sm text-slate-700">
            Contact information is unavailable for this request.
          </p>
        ) : phone ? (
          <a
            className="mt-2 inline-block break-all text-base font-semibold tracking-wide text-teal-950 underline decoration-teal-500 underline-offset-2"
            href={`tel:${normalizePhoneNumber(phone)}`}
          >
            {phone}
          </a>
        ) : (
          <p className="mt-2 text-sm text-slate-700">
            The {contactRole.toLowerCase()} hasn’t added a phone number.
          </p>
        )}
      </div>
    )
  }

  function handlePassengerSearchChange(event) {
    const { name, value } = event.target
    setPassengerSearch((currentSearch) => ({ ...currentSearch, [name]: value }))
    if (name === 'pickup' || name === 'destination') {
      setPassengerSearchCoordinates((currentCoordinates) => ({
        ...currentCoordinates,
        [name]: null,
      }))
      setActivePassengerSearchMap((currentMap) =>
        currentMap === name ? '' : currentMap,
      )
    }
    setPassengerRoutes([])
    setPassengerSearchError('')
    setPassengerVehicleNotice('')
    setPassengerSearchAttempted(false)
  }

  function clearPassengerSearchLocation(locationKey) {
    setPassengerSearchCoordinates((currentCoordinates) => ({
      ...currentCoordinates,
      [locationKey]: null,
    }))
    setActivePassengerSearchMap((currentMap) =>
      currentMap === locationKey ? '' : currentMap,
    )
    setPassengerRoutes([])
    setPassengerSearchError('')
    setPassengerVehicleNotice('')
    setPassengerSearchAttempted(false)
  }

  function handlePassengerSearchMapSelection(locationKey, location, address) {
    setPassengerSearchCoordinates((currentCoordinates) => ({
      ...currentCoordinates,
      [locationKey]: location,
    }))
    if (address) {
      setPassengerSearch((currentSearch) => ({
        ...currentSearch,
        [locationKey]: address.slice(0, 150),
      }))
    }
    setActivePassengerSearchMap('')
    setPassengerRoutes([])
    setPassengerSearchError('')
    setPassengerVehicleNotice('')
    setPassengerSearchAttempted(false)
  }

  async function handlePassengerSearchSubmit(event) {
    event.preventDefault()
    setPassengerSearchError('')
    setPassengerVehicleNotice('')
    setPassengerRoutes([])
    setPassengerSearchAttempted(true)

    const pickup = passengerSearch.pickup.trim()
    const destination = passengerSearch.destination.trim()
    const preferredTime = passengerSearch.preferredTime
    const hasPickupCoordinates = Boolean(
      toCoordinatePair(passengerSearchCoordinates.pickup),
    )
    const hasDestinationCoordinates = Boolean(
      toCoordinatePair(passengerSearchCoordinates.destination),
    )
    const hasGeographicSearch = hasPickupCoordinates && hasDestinationCoordinates

    if (hasPickupCoordinates !== hasDestinationCoordinates) {
      setPassengerSearchError('Select both map locations for geographic matching, or clear the selected point to use text search.')
      setActivePassengerSearchMap(
        !hasPickupCoordinates ? 'pickup' : 'destination',
      )
      return
    }
    if (
      (!hasGeographicSearch && (pickup.length < 2 || pickup.length > 150)) ||
      (hasGeographicSearch && pickup.length > 0 && (pickup.length < 2 || pickup.length > 150))
    ) {
      setPassengerSearchError('Enter a pickup location between 2 and 150 characters.')
      return
    }
    if (
      (!hasGeographicSearch && (destination.length < 2 || destination.length > 150)) ||
      (hasGeographicSearch &&
        destination.length > 0 &&
        (destination.length < 2 || destination.length > 150))
    ) {
      setPassengerSearchError('Enter a destination between 2 and 150 characters.')
      return
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(preferredTime)) {
      setPassengerSearchError('Choose a valid preferred departure time.')
      return
    }

    setPassengerSearchLoading(true)
    try {
      const { routes: routesToDisplay, vehicleError } =
        await fetchPassengerRouteMatches(
          passengerSearch,
          passengerSearchCoordinates,
        )
      if (vehicleError) {
        setPassengerVehicleNotice(
          import.meta.env.DEV
            ? `Vehicle details are unavailable: ${getSupabaseErrorMessage(vehicleError)}`
            : 'Vehicle details are unavailable for these routes.',
        )
      }
      setPassengerRoutes(routesToDisplay)
    } catch (searchError) {
      setPassengerSearchError(
        import.meta.env.DEV
          ? `We couldn’t search commutes: ${getSupabaseErrorMessage(searchError)}`
          : 'We couldn’t search commutes. Please try again.',
      )
    } finally {
      setPassengerSearchLoading(false)
    }
  }

  function openPassengerRequestForm(route) {
    setPassengerRequestError('')
    setPassengerRequestSuccess('')
    setPassengerRequestCoordinates({ pickup: null, drop: null })
    setActivePassengerRequestMap('')
    setPassengerRequestRouteId((currentRouteId) =>
      currentRouteId === route.id ? '' : route.id,
    )
    setPassengerRequestForm({
      pickupLocation: route.start_location,
      dropLocation: route.destination,
      requestedSeats: '1',
    })
  }

  function handlePassengerRequestFieldChange(event) {
    const { name, value } = event.target
    setPassengerRequestForm((currentForm) => ({ ...currentForm, [name]: value }))
    if (name === 'pickupLocation' || name === 'dropLocation') {
      const coordinateKey = name === 'pickupLocation' ? 'pickup' : 'drop'
      setPassengerRequestCoordinates((currentCoordinates) => ({
        ...currentCoordinates,
        [coordinateKey]: null,
      }))
      setActivePassengerRequestMap((currentMap) =>
        currentMap === coordinateKey ? '' : currentMap,
      )
    }
    setPassengerRequestError('')
  }

  function handlePassengerRequestMapSelection(locationKey, location, address) {
    setPassengerRequestCoordinates((currentCoordinates) => ({
      ...currentCoordinates,
      [locationKey]: location,
    }))
    if (address) {
      const fieldName = locationKey === 'pickup' ? 'pickupLocation' : 'dropLocation'
      setPassengerRequestForm((currentForm) => ({
        ...currentForm,
        [fieldName]: address.slice(0, 150),
      }))
    }
    setActivePassengerRequestMap('')
    setPassengerRequestError('')
  }

  async function handlePassengerRequestSubmit(event, route) {
    event.preventDefault()
    setPassengerRequestError('')
    setPassengerRequestSuccess('')

    const pickupLocation = passengerRequestForm.pickupLocation.trim()
    const dropLocation = passengerRequestForm.dropLocation.trim()
    const requestedSeats = Number(passengerRequestForm.requestedSeats)

    if (pickupLocation.length < 2 || pickupLocation.length > 150) {
      setPassengerRequestError('Enter a pickup location between 2 and 150 characters.')
      return
    }
    if (dropLocation.length < 2 || dropLocation.length > 150) {
      setPassengerRequestError('Enter a drop location between 2 and 150 characters.')
      return
    }
    if (!Number.isSafeInteger(requestedSeats) || requestedSeats < 1) {
      setPassengerRequestError('Request at least one whole passenger seat.')
      return
    }
    if (!user?.id) {
      setPassengerRequestError('Your account could not be identified. Please log in again.')
      return
    }
    if (!passengerRequestCoordinates.pickup || !passengerRequestCoordinates.drop) {
      setPassengerRequestError('Select both pickup and drop-off locations on the map.')
      setActivePassengerRequestMap(
        !passengerRequestCoordinates.pickup ? 'pickup' : 'drop',
      )
      return
    }

    beginRequestMutation()
    setPassengerRequestSubmitting(true)
    try {
      const { data: currentRoute, error: routeError } = await supabase
        .from('commute_routes')
        .select('id, available_seats, is_active, contribution_per_passenger')
        .eq('id', route.id)
        .maybeSingle()

      if (routeError) throw routeError
      if (!currentRoute || !currentRoute.is_active) {
        setPassengerRequestError('This commute is no longer active.')
        return
      }
      if (
        !contributionValuesEqual(
          currentRoute.contribution_per_passenger,
          route.contribution_per_passenger,
        )
      ) {
        setPassengerRoutes((currentRoutes) =>
          currentRoutes.map((currentRouteMatch) =>
            currentRouteMatch.id === route.id
              ? {
                  ...currentRouteMatch,
                  contribution_per_passenger: currentRoute.contribution_per_passenger,
                }
              : currentRouteMatch,
          ),
        )
        setPassengerRequestError(
          'The driver updated the contribution. Review the new amount and confirm your request again.',
        )
        return
      }
      if (
        currentRoute.contribution_per_passenger === null ||
        currentRoute.contribution_per_passenger === undefined
      ) {
        setPassengerRequestError(
          'This commute has no contribution set, so a ride request cannot be sent.',
        )
        return
      }

      const availableSeats = Number(currentRoute.available_seats)
      if (!Number.isSafeInteger(availableSeats) || availableSeats < 1) {
        setPassengerRequestError('This commute has no available passenger seats.')
        return
      }
      if (requestedSeats > availableSeats) {
        setPassengerRequestError(
          `Only ${availableSeats} passenger seat${availableSeats === 1 ? '' : 's'} currently available.`,
        )
        return
      }

      const { data: existingRequest, error: duplicateCheckError } = await supabase
        .from('ride_requests')
        .select('id')
        .eq('route_id', route.id)
        .eq('passenger_id', user.id)
        .eq('status', 'pending')
        .limit(1)
        .maybeSingle()

      if (duplicateCheckError) throw duplicateCheckError
      if (existingRequest) {
        setPassengerRequestError('You already have a pending request for this commute.')
        return
      }

      const { data: savedRequest, error: insertError } = await supabase
        .from('ride_requests')
        .insert({
          route_id: route.id,
          passenger_id: user.id,
          pickup_location: pickupLocation,
          pickup_latitude: passengerRequestCoordinates.pickup.latitude,
          pickup_longitude: passengerRequestCoordinates.pickup.longitude,
          drop_location: dropLocation,
          drop_latitude: passengerRequestCoordinates.drop.latitude,
          drop_longitude: passengerRequestCoordinates.drop.longitude,
          requested_seats: requestedSeats,
          status: 'pending',
          quoted_contribution_per_passenger: currentRoute.contribution_per_passenger,
        })
        .select('quoted_contribution_per_passenger')
        .single()

      if (insertError?.code === '23505') {
        setPassengerRequestError('You already have a pending request for this commute.')
        return
      }
      if (insertError) throw insertError

      setPassengerRequestRouteId('')
      setPassengerRequestCoordinates({ pickup: null, drop: null })
      setActivePassengerRequestMap('')
      setPassengerRequestSuccess(
        savedRequest?.quoted_contribution_per_passenger === null ||
          savedRequest?.quoted_contribution_per_passenger === undefined
          ? 'Your request was sent, but its saved contribution could not be confirmed. Check your request list.'
          : `Your request was sent. Estimated contribution: ${formatContributionPerPassenger(savedRequest.quoted_contribution_per_passenger)} per passenger; ${formatContributionTotal(savedRequest.quoted_contribution_per_passenger, requestedSeats)} total for ${requestedSeats} ${requestedSeats === 1 ? 'seat' : 'seats'}.`,
      )
      try {
        setMyRequests(await fetchPassengerRideRequests(user.id))
        setMyRequestsError('')
      } catch (refreshError) {
        setMyRequestsError(
          import.meta.env.DEV
            ? `Your request was sent, but the list couldn’t be refreshed: ${getSupabaseErrorMessage(refreshError)}`
            : 'Your request was sent, but the list couldn’t be refreshed. Please reload the dashboard.',
        )
      }
    } catch (requestError) {
      setPassengerRequestError(
        requestError?.code === '42501'
          ? 'The commute details changed or are no longer available. Search again and review the contribution.'
          : import.meta.env.DEV
          ? `We couldn’t send your ride request: ${getSupabaseErrorMessage(requestError)}`
          : 'We couldn’t send your ride request. Please try again.',
      )
    } finally {
      finishRequestMutation()
      setPassengerRequestSubmitting(false)
    }
  }

  async function handleCancelRideRequest(request) {
    if (!user?.id) {
      setMyRequestsError('Your account could not be identified. Please log in again.')
      return
    }
    if (!window.confirm('Cancel this ride request? You can send a new one later.')) return

    beginRequestMutation()
    setCancellingRequestId(request.id)
    setMyRequestsError('')
    setMyRequestsNotice('')
    try {
      const { error: cancelError } = await supabase.rpc('cancel_ride_request', {
        p_request_id: request.id,
      })

      if (cancelError) throw cancelError

      requestPollingSnapshotRef.current.passengerStatuses.set(
        request.id,
        'cancelled',
      )
      setMyRequestsNotice('Your ride request was cancelled.')
      try {
        setMyRequests(await fetchPassengerRideRequests(user.id))
      } catch (refreshError) {
        setMyRequestsError(
          import.meta.env.DEV
            ? `Your request was cancelled, but the request list couldn’t be refreshed: ${getSupabaseErrorMessage(refreshError)}`
            : 'Your request was cancelled, but the request list couldn’t be refreshed. Please reload the dashboard.',
        )
      }

      if (passengerSearchAttempted) {
        try {
          const { routes: refreshedRoutes, vehicleError } =
            await fetchPassengerRouteMatches(
              passengerSearch,
              passengerSearchCoordinates,
            )
          setPassengerRoutes(refreshedRoutes)
          setPassengerVehicleNotice(
            vehicleError
              ? import.meta.env.DEV
                ? `Vehicle details are unavailable: ${getSupabaseErrorMessage(vehicleError)}`
                : 'Vehicle details are unavailable for these routes.'
              : '',
          )
        } catch (refreshError) {
          setPassengerSearchError(
            import.meta.env.DEV
              ? `Your request was cancelled, but commute results couldn’t be refreshed: ${getSupabaseErrorMessage(refreshError)}`
              : 'Your request was cancelled, but commute results couldn’t be refreshed.',
          )
        }
      }
    } catch (cancelError) {
      setMyRequestsError(
        import.meta.env.DEV
          ? `We couldn’t cancel your request: ${getSupabaseErrorMessage(cancelError)}`
          : 'We couldn’t cancel your request. Please try again.',
      )
    } finally {
      finishRequestMutation()
      setCancellingRequestId('')
    }
  }

  async function handleDriverRequestAction(request, action) {
    if (!user?.id) {
      setDriverRequestActionError('Your account could not be identified. Please log in again.')
      return
    }

    beginRequestMutation()
    setDriverRequestActionId(request.id)
    setDriverRequestActionError('')
    setDriverRequestActionSuccess('')
    try {
      const rpcName =
        action === 'accept' ? 'accept_ride_request' : 'reject_ride_request'
      const { error: actionError } = await supabase.rpc(rpcName, {
        p_request_id: request.id,
      })

      if (actionError) throw actionError

      setDriverRequestActionSuccess(
        action === 'accept' ? 'Ride request accepted.' : 'Ride request rejected.',
      )
      try {
        const refreshedRoutes = await fetchDriverRoutes(user.id)
        const refreshedRequests = await fetchIncomingRideRequests(
          refreshedRoutes.map((route) => route.id),
        )
        setRoutes(refreshedRoutes)
        setIncomingRequests(refreshedRequests)
        setIncomingRequestsError('')
      } catch (refreshError) {
        setIncomingRequestsError(
          import.meta.env.DEV
            ? `The request action succeeded, but incoming data couldn’t be refreshed: ${getSupabaseErrorMessage(refreshError)}`
            : 'The request action succeeded, but incoming data couldn’t be refreshed. Please reload the dashboard.',
        )
      }
    } catch (actionError) {
      setDriverRequestActionError(
        import.meta.env.DEV
          ? `We couldn’t ${action} this request: ${getSupabaseErrorMessage(actionError)}`
          : `We couldn’t ${action} this request. Please try again.`,
      )
    } finally {
      finishRequestMutation()
      setDriverRequestActionId('')
    }
  }

  async function handleDismissRideRequest(request, listOwner) {
    if (!user?.id) {
      const message = 'Your account could not be identified. Please log in again.'
      if (listOwner === 'passenger') setMyRequestsError(message)
      else setDriverRequestActionError(message)
      return
    }
    if (!['rejected', 'cancelled'].includes(request.status)) {
      const message = 'Only rejected or cancelled requests can be removed from this list.'
      if (listOwner === 'passenger') setMyRequestsError(message)
      else setDriverRequestActionError(message)
      return
    }

    beginRequestMutation()
    setDismissingRequestId(request.id)
    if (listOwner === 'passenger') {
      setMyRequestsError('')
      setMyRequestsNotice('')
    } else {
      setDriverRequestActionError('')
      setDriverRequestActionSuccess('')
    }

    try {
      const { error: dismissalError } = await supabase.rpc('dismiss_ride_request', {
        p_request_id: request.id,
      })
      if (dismissalError) throw dismissalError

      setDismissedRequestIds((currentIds) =>
        currentIds.includes(request.id) ? currentIds : [...currentIds, request.id],
      )
      const successMessage = 'Removed from your list. Your ride history is still saved.'
      if (listOwner === 'passenger') setMyRequestsNotice(successMessage)
      else setDriverRequestActionSuccess(successMessage)

      try {
        if (listOwner === 'passenger') {
          setMyRequests(await fetchPassengerRideRequests(user.id))
        } else {
          setIncomingRequests(
            await fetchIncomingRideRequests(routes.map((route) => route.id)),
          )
        }
      } catch (refreshError) {
        const message = import.meta.env.DEV
          ? `The request was removed, but the list couldn’t be refreshed: ${getSupabaseErrorMessage(refreshError)}`
          : 'The request was removed, but the list couldn’t be refreshed. Reload the dashboard.'
        if (listOwner === 'passenger') setMyRequestsError(message)
        else setIncomingRequestsError(message)
      }
    } catch (dismissalError) {
      const message = import.meta.env.DEV
        ? `We couldn’t remove this request from your list: ${getSupabaseErrorMessage(dismissalError)}`
        : 'We couldn’t remove this request from your list. Please try again.'
      if (listOwner === 'passenger') setMyRequestsError(message)
      else setDriverRequestActionError(message)
    } finally {
      finishRequestMutation()
      setDismissingRequestId('')
    }
  }

  function handleVehicleFieldChange(event) {
    const { name, value } = event.target
    setVehicleForm((currentForm) => ({ ...currentForm, [name]: value }))
    setVehicleFormError('')
    setVehicleSuccess('')
  }

  async function handleVehicleSubmit(event) {
    event.preventDefault()
    setVehicleFormError('')
    setVehicleSuccess('')

    const model = vehicleForm.model.trim()
    const enteredRegistrationNumber = vehicleForm.registrationNumber.trim().toUpperCase()
    const color = vehicleForm.color.trim()
    const totalSeats = Number(vehicleForm.totalSeats)

    if (model.length < 2 || model.length > 100) {
      setVehicleFormError('Enter a vehicle model between 2 and 100 characters.')
      return
    }
    if (!/^[A-Z0-9\s-]+$/.test(enteredRegistrationNumber)) {
      setVehicleFormError('Use only letters, numbers, spaces, or hyphens in the registration number.')
      return
    }
    const registrationNumber = enteredRegistrationNumber.replace(/[\s-]+/g, '')
    if (registrationNumber.length < 4 || registrationNumber.length > 20) {
      setVehicleFormError('Enter a valid registration number (4 to 20 characters).')
      return
    }
    if (color.length < 2 || color.length > 40) {
      setVehicleFormError('Enter a vehicle colour between 2 and 40 characters.')
      return
    }
    if (!Number.isSafeInteger(totalSeats) || totalSeats < 1) {
      setVehicleFormError('Enter a whole number of seats greater than zero.')
      return
    }
    if (!user?.id) {
      setVehicleFormError('Your account could not be identified. Please log in again.')
      return
    }

    setVehicleSubmitting(true)
    try {
      const { error: insertError } = await supabase.from('vehicles').insert({
        owner_id: user.id,
        vehicle_model: model,
        registration_number: registrationNumber,
        vehicle_color: color,
        total_seats: totalSeats,
      })

      if (insertError) {
        if (insertError.code === '23505') {
          setVehicleFormError('A vehicle with this registration number is already registered.')
        } else if (insertError.code === '42501') {
          setVehicleFormError('You don’t have permission to register a vehicle for this account.')
        } else {
          setVehicleFormError(
            import.meta.env.DEV
              ? `We couldn’t save your vehicle: ${getSupabaseErrorMessage(insertError)}`
              : 'We couldn’t save your vehicle. Please try again.',
          )
        }
        return
      }

      setVehicleForm(emptyVehicleForm)
      setVehicleSuccess('Your vehicle has been registered.')
      setShowAllVehicles(true)
      setVehiclesLoading(true)
      setVehiclesError('')
      try {
        const savedVehicles = await fetchVehicles(user.id)
        setVehicles(savedVehicles)
      } catch (vehicleLoadError) {
        setVehiclesError(
          import.meta.env.DEV
            ? `Your vehicle was saved, but the list couldn’t be refreshed: ${getSupabaseErrorMessage(vehicleLoadError)}`
            : 'Your vehicle was saved, but we couldn’t refresh the vehicle list. Please reload the dashboard.',
        )
      } finally {
        setVehiclesLoading(false)
      }
    } catch {
      setVehicleFormError('We couldn’t save your vehicle. Please try again.')
    } finally {
      setVehicleSubmitting(false)
    }
  }

  function handleRouteFieldChange(event) {
    const { name, value } = event.target
    setRouteForm((currentForm) => ({ ...currentForm, [name]: value }))
    if (name === 'startLocation' || name === 'destination') {
      const coordinateKey = name === 'startLocation' ? 'start' : 'destination'
      setRouteCoordinates((currentCoordinates) => ({
        ...currentCoordinates,
        [coordinateKey]: null,
      }))
      setActiveRouteMap((currentMap) =>
        currentMap === coordinateKey ? '' : currentMap,
      )
    }
    setRouteFormError('')
    setRouteSuccess('')
  }

  function handleRouteMapSelection(locationKey, location, address) {
    setRouteCoordinates((currentCoordinates) => ({
      ...currentCoordinates,
      [locationKey]: location,
    }))
    if (address) {
      const fieldName = locationKey === 'start' ? 'startLocation' : 'destination'
      setRouteForm((currentForm) => ({
        ...currentForm,
        [fieldName]: address.slice(0, 150),
      }))
    }
    setActiveRouteMap('')
    setRouteFormError('')
    setRouteSuccess('')
  }

  function handleCommuteDayChange(day, checked) {
    setRouteForm((currentForm) => ({
      ...currentForm,
      commuteDays: checked
        ? [...new Set([...currentForm.commuteDays, day])]
        : currentForm.commuteDays.filter((selectedDay) => selectedDay !== day),
    }))
    setRouteFormError('')
    setRouteSuccess('')
  }

  function getRouteSaveError(error) {
    if (error?.code === '42501') {
      return 'Supabase denied this route. Check that you are a driver and own the selected vehicle.'
    }
    if (error?.code === '23514') {
      return 'The route does not meet the database constraints. Check the selected days and available seats.'
    }
    if (error?.code === '23503') {
      return 'The selected vehicle is no longer available. Reload your vehicles and try again.'
    }
    return import.meta.env.DEV
      ? `We couldn’t publish your route: ${getSupabaseErrorMessage(error)}`
      : 'We couldn’t publish your route. Please check the details and try again.'
  }

  async function handleRouteSubmit(event) {
    event.preventDefault()
    setRouteFormError('')
    setRouteSuccess('')

    const startLocation = routeForm.startLocation.trim()
    const destination = routeForm.destination.trim()
    const availableSeats = Number(routeForm.availableSeats)
    const contributionPerPassenger = Number(routeForm.contributionPerPassenger)
    const selectedVehicle = vehicles.find((vehicle) => vehicle.id === routeForm.vehicleId)
    const passengerCapacity = selectedVehicle
      ? Math.max(selectedVehicle.total_seats - 1, 0)
      : 0

    if (!selectedVehicle) {
      setRouteFormError('Choose one of your registered vehicles.')
      return
    }
    if (startLocation.length < 2 || startLocation.length > 150) {
      setRouteFormError('Enter a starting location between 2 and 150 characters.')
      return
    }
    if (destination.length < 2 || destination.length > 150) {
      setRouteFormError('Enter a destination between 2 and 150 characters.')
      return
    }
    if (
      routeForm.contributionPerPassenger.trim() === '' ||
      !Number.isFinite(contributionPerPassenger) ||
      contributionPerPassenger < 0 ||
      contributionPerPassenger > 9999999999.99 ||
      Math.abs(contributionPerPassenger * 100 - Math.round(contributionPerPassenger * 100)) > 1e-8
    ) {
      setRouteFormError('Enter a contribution of ₹0 or more, with up to 2 decimal places.')
      return
    }
    if (startLocation.toLocaleLowerCase() === destination.toLocaleLowerCase()) {
      setRouteFormError('Starting location and destination must be different.')
      return
    }
    if (!routeCoordinates.start || !routeCoordinates.destination) {
      setRouteFormError('Select both the starting location and destination on the map.')
      setActiveRouteMap(!routeCoordinates.start ? 'start' : 'destination')
      return
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(routeForm.departureTime)) {
      setRouteFormError('Choose a valid departure time.')
      return
    }
    const selectedDays = weekdays
      .filter(({ value }) => routeForm.commuteDays.includes(value))
      .map(({ value }) => value)
    if (selectedDays.length === 0) {
      setRouteFormError('Select at least one day for your daily commute.')
      return
    }
    if (!Number.isSafeInteger(availableSeats) || availableSeats < 1) {
      setRouteFormError('Enter a whole number of available passenger seats greater than zero.')
      return
    }
    if (availableSeats > passengerCapacity) {
      setRouteFormError(
        `This vehicle has room for up to ${passengerCapacity} passenger${passengerCapacity === 1 ? '' : 's'}.`,
      )
      return
    }
    if (!user?.id) {
      setRouteFormError('Your account could not be identified. Please log in again.')
      return
    }

    setRouteSubmitting(true)
    try {
      const { error: insertError } = await supabase.from('commute_routes').insert({
        driver_id: user.id,
        vehicle_id: selectedVehicle.id,
        start_location: startLocation,
        start_latitude: routeCoordinates.start.latitude,
        start_longitude: routeCoordinates.start.longitude,
        destination,
        destination_latitude: routeCoordinates.destination.latitude,
        destination_longitude: routeCoordinates.destination.longitude,
        departure_time: routeForm.departureTime,
        commute_days: selectedDays,
        available_seats: availableSeats,
        contribution_per_passenger: contributionPerPassenger,
      })

      if (insertError) {
        setRouteFormError(getRouteSaveError(insertError))
        return
      }

      setRouteForm({ ...emptyRouteForm, vehicleId: selectedVehicle.id })
      setRouteCoordinates({ start: null, destination: null })
      setActiveRouteMap('')
      setRouteSuccess('Your daily commute has been published.')
      setRoutesLoading(true)
      setRoutesError('')
      try {
        const savedRoutes = await fetchDriverRoutes(user.id)
        setRoutes(savedRoutes)
      } catch (routeLoadError) {
        setRoutesError(
          import.meta.env.DEV
            ? `Your route was published, but the route list couldn’t be refreshed: ${getSupabaseErrorMessage(routeLoadError)}`
            : 'Your route was published, but the route list couldn’t be refreshed. Reload the dashboard.',
        )
      } finally {
        setRoutesLoading(false)
      }
    } catch (routeSubmitError) {
      setRouteFormError(getRouteSaveError(routeSubmitError))
    } finally {
      setRouteSubmitting(false)
    }
  }

  async function handleRouteStatusChange(route) {
    if (!user?.id) {
      setRouteActionError('Your account could not be identified. Please log in again.')
      return
    }

    const nextIsActive = !route.is_active
    setUpdatingRouteId(route.id)
    setRouteActionError('')
    setRouteSuccess('')
    try {
      const { data, error: updateError } = await supabase
        .from('commute_routes')
        .update({ is_active: nextIsActive })
        .eq('id', route.id)
        .eq('driver_id', user.id)
        .eq('is_active', route.is_active)
        .select('id')
        .maybeSingle()

      if (updateError) throw updateError
      if (!data) {
        setRouteActionError('This commute has changed or is no longer available to update. Refresh the dashboard and try again.')
        return
      }

      try {
        const refreshedRoutes = await fetchDriverRoutes(user.id)
        setRoutes(refreshedRoutes)
        setRoutesError('')
        setRouteSuccess(`Your commute is now ${nextIsActive ? 'active' : 'paused'}.`)
      } catch (refreshError) {
        setRoutes((currentRoutes) =>
          currentRoutes.map((currentRoute) =>
            currentRoute.id === route.id
              ? { ...currentRoute, is_active: nextIsActive }
              : currentRoute,
          ),
        )
        setRouteActionError(
          import.meta.env.DEV
            ? `Your commute was ${nextIsActive ? 'reactivated' : 'paused'}, but the list couldn’t be refreshed: ${getSupabaseErrorMessage(refreshError)}`
            : `Your commute was ${nextIsActive ? 'reactivated' : 'paused'}, but the list couldn’t be refreshed. Reload the dashboard.`,
        )
      }
    } catch (statusError) {
      setRouteActionError(
        import.meta.env.DEV
          ? `We couldn’t ${nextIsActive ? 'reactivate' : 'pause'} this commute: ${getSupabaseErrorMessage(statusError)}`
          : `We couldn’t ${nextIsActive ? 'reactivate' : 'pause'} this commute. Please try again.`,
      )
    } finally {
      setUpdatingRouteId('')
    }
  }

  async function handleDeletePausedRoute(route) {
    if (!user?.id) {
      setRouteActionError('Your account could not be identified. Please log in again.')
      return
    }
    if (route.is_active) {
      setRouteActionError('Only paused commutes can be deleted.')
      return
    }
    if (!window.confirm('Delete this paused commute? This cannot be undone.')) return

    setDeletingRouteId(route.id)
    setRouteActionError('')
    setRouteSuccess('')
    try {
      const { data, error: deleteError } = await supabase
        .from('commute_routes')
        .delete()
        .eq('id', route.id)
        .eq('driver_id', user.id)
        .eq('is_active', false)
        .select('id')
        .maybeSingle()

      if (deleteError) throw deleteError
      if (!data) {
        setRouteActionError('This commute could not be deleted. It may have ride requests or may no longer be paused.')
        return
      }

      setRoutes((currentRoutes) => currentRoutes.filter((currentRoute) => currentRoute.id !== route.id))
      setRouteSuccess('Paused commute deleted.')
      try {
        const refreshedRoutes = await fetchDriverRoutes(user.id)
        setRoutes(refreshedRoutes)
        setRoutesError('')
      } catch (refreshError) {
        setRouteActionError(
          import.meta.env.DEV
            ? `The commute was deleted, but the list couldn’t be refreshed: ${getSupabaseErrorMessage(refreshError)}`
            : 'The commute was deleted, but the list couldn’t be refreshed. Reload the dashboard.',
        )
      }
    } catch (deleteError) {
      setRouteActionError(
        import.meta.env.DEV
          ? `We couldn’t delete this commute. It may have linked ride requests: ${getSupabaseErrorMessage(deleteError)}`
          : 'We couldn’t delete this commute. It may have linked ride requests or may no longer be paused.',
      )
    } finally {
      setDeletingRouteId('')
    }
  }

  async function handleSignOut() {
    setSigningOut(true)
    setError('')
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (signOutError) {
      setError(
        signOutError instanceof Error
          ? signOutError.message
          : 'We could not log you out. Please try again.',
      )
    } finally {
      setSigningOut(false)
    }
  }

  const heading = profileLoading
    ? 'Loading your profile…'
    : profileError
      ? 'Profile unavailable'
      : profile
        ? `Welcome, ${profile.full_name}`
        : 'Profile not found'
  const hasBothPassengerSearchCoordinates = Boolean(
    toCoordinatePair(passengerSearchCoordinates.pickup) &&
      toCoordinatePair(passengerSearchCoordinates.destination),
  )
  const orderedCommutes = [...routes].sort(
    (first, second) =>
      Number(second.is_active) - Number(first.is_active) ||
      compareNewestFirst(first, second),
  )
  const dismissedRequestIdSet = new Set(dismissedRequestIds)
  const visibleMyRequests = myRequests.filter(
    (request) => !dismissedRequestIdSet.has(request.id),
  )
  const visibleIncomingRequests = incomingRequests.filter(
    (request) => !dismissedRequestIdSet.has(request.id),
  )
  const orderedMyRequests = sortRequestsByPriority(visibleMyRequests, {
    pending: 0,
    accepted: 1,
    rejected: 2,
    cancelled: 3,
  })
  const orderedIncomingRequests = sortRequestsByPriority(visibleIncomingRequests, {
    pending: 0,
  })
  const pendingMyRequestCount = myRequests.filter(
    (request) => request.status === 'pending',
  ).length
  const acceptedMyRequestCount = myRequests.filter(
    (request) => request.status === 'accepted',
  ).length
  const pendingIncomingRequestCount = incomingRequests.filter(
    (request) => request.status === 'pending',
  ).length
  const activeCommuteCount = routes.filter((route) => route.is_active).length

  return (
    <div className="dashboard-page min-h-screen bg-slate-50">
      <header className="dashboard-header border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-3 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Brand />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <label className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700" htmlFor="dashboard-language">
                <span>Language</span>
                <select
                  className="min-h-9 rounded-md border-0 bg-transparent py-1 text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-teal-600"
                  defaultValue="en"
                  id="dashboard-language"
                >
                  <option value="en">English</option>
                  <option disabled value="te">Telugu (coming soon)</option>
                  <option disabled value="hi">Hindi (coming soon)</option>
                </select>
              </label>
              <button
                className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60"
                disabled={signingOut}
                onClick={handleSignOut}
                type="button"
              >
                <ArrowRightFromLine aria-hidden="true" size={18} />
                {signingOut ? 'Logging out…' : 'Log out'}
              </button>
            </div>
          </div>
          <nav aria-label="Dashboard sections" className="dashboard-navigation mt-3">
            {canSendRideRequests && <a href="#passenger-search-title">Find a ride</a>}
            {canRegisterVehicle && <a href="#offer-commute-title">Offer a ride</a>}
            {canRegisterVehicle && <a href="#my-commutes-title">My commutes</a>}
            {canSendRideRequests && <a href="#my-requests-title">My requests</a>}
            {canRegisterVehicle && <a href="#incoming-requests-title">Incoming requests</a>}
            <a href="#dashboard-profile">Profile</a>
            <a href="#dashboard-help">Help</a>
          </nav>
        </div>
      </header>

      <main className="dashboard-main mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-10">
        <section className="dashboard-panel rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 lg:p-10">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
            <CircleUserRound aria-hidden="true" size={25} />
          </span>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
            Your account
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl" id="dashboard-profile">
            {heading}
          </h1>
          {requestUpdateNotice && (
            <div
              aria-atomic="true"
              aria-live="polite"
              className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
              role="status"
            >
              <p>{requestUpdateNotice}</p>
              <button
                aria-label="Dismiss ride request update"
                className="shrink-0 font-semibold underline underline-offset-2"
                onClick={() => setRequestUpdateNotice('')}
                type="button"
              >
                Dismiss
              </button>
            </div>
          )}
          {automaticRequestRefreshError && (
            <p
              aria-live="polite"
              className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              role="status"
            >
              {automaticRequestRefreshError}
            </p>
          )}
          {profileLoading && (
            <p aria-live="polite" className="mt-3 text-sm text-slate-600">
              Loading your account details…
            </p>
          )}
          {profile && !profileLoading && !profileError && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1.5 text-sm text-teal-800">
              <span className="font-medium">Account:</span>
              <span>{roleLabels[profile.role] || profile.role}</span>
            </p>
          )}
          {profile && !profileLoading && !profileError && (
            <form
              aria-labelledby="profile-details-title"
              className="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 sm:p-5"
              onSubmit={handleProfileSave}
            >
              <div className="sm:col-span-2">
                <h2 className="text-base font-semibold text-slate-900" id="profile-details-title">
                  Profile details
                </h2>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  Email and role are read-only. Your phone number is shared with the other participant only after a request is accepted.
                </p>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="dashboard-profile-name">
                  Full name
                </label>
                <input
                  autoComplete="name"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-100"
                  disabled={profileSaving}
                  id="dashboard-profile-name"
                  maxLength={100}
                  minLength={2}
                  onChange={(event) => {
                    setProfileName(event.target.value)
                    setProfileSaveError('')
                    setProfileSaveSuccess('')
                  }}
                  required
                  value={profileName}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="dashboard-profile-phone">
                  Mobile number <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  autoComplete="tel"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-100"
                  disabled={profileSaving}
                  id="dashboard-profile-phone"
                  inputMode="tel"
                  maxLength={25}
                  onChange={(event) => {
                    setProfilePhone(event.target.value)
                    setProfileSaveError('')
                    setProfileSaveSuccess('')
                  }}
                  type="tel"
                  value={profilePhone}
                />
              </div>
              <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="mb-1.5 text-sm font-medium text-slate-700">Email</p>
                  <p className="break-all text-sm text-slate-900">
                    {user?.email || 'Email unavailable'}
                  </p>
                </div>
                <div>
                  <p className="mb-1.5 text-sm font-medium text-slate-700">Role</p>
                  <p className="text-sm text-slate-900">
                    {profile.role === 'both'
                      ? 'Both'
                      : roleLabels[profile.role] || profile.role}
                  </p>
                </div>
              </div>
              {profileSaveError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:col-span-2" role="alert">
                  {profileSaveError}
                </p>
              )}
              {profileSaveSuccess && (
                <p className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900 sm:col-span-2" role="status">
                  {profileSaveSuccess}
                </p>
              )}
              <div className="flex justify-end sm:col-span-2">
                <button
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  disabled={
                    profileSaving ||
                    (profileName.trim() === (profile.full_name ?? '') &&
                      normalizePhoneNumber(profilePhone) ===
                        normalizePhoneNumber(profile.phone ?? ''))
                  }
                  type="submit"
                >
                  {profileSaving ? (
                    <>
                      <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />
                      Saving profile…
                    </>
                  ) : (
                    'Save profile'
                  )}
                </button>
              </div>
            </form>
          )}
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">
            What would you like to do today?
          </p>
          {(canSendRideRequests || canRegisterVehicle) && (
            <div className="dashboard-primary-actions mt-6">
              {canSendRideRequests && (
                <a className="dashboard-action-card dashboard-action-primary" href="#passenger-search-title">
                  <span className="dashboard-action-icon"><Search aria-hidden="true" size={25} /></span>
                  <span className="dashboard-action-copy">
                    <strong>Find a Ride</strong>
                    <span>Search for a ride going your way.</span>
                  </span>
                  <ArrowRight aria-hidden="true" className="dashboard-action-arrow" size={21} />
                </a>
              )}
              {canRegisterVehicle && (
                <a className="dashboard-action-card dashboard-action-secondary" href="#offer-commute-title">
                  <span className="dashboard-action-icon"><CarFront aria-hidden="true" size={25} /></span>
                  <span className="dashboard-action-copy">
                    <strong>Offer a Ride</strong>
                    <span>Share your regular work trip.</span>
                  </span>
                  <ArrowRight aria-hidden="true" className="dashboard-action-arrow" size={21} />
                </a>
              )}
            </div>
          )}
          {profileError && (
            <p className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
              We couldn’t load your profile: {profileError}
            </p>
          )}
          {!profileLoading && !profileError && !profile && (
            <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
              No profile was found for this account.
            </p>
          )}
          <section aria-labelledby="passenger-search-title" className="mt-8 border-t border-slate-200 pt-8">
            <div className="mb-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
                Find a ride
              </p>
              <h2 className="mt-2 text-xl font-semibold tracking-tight text-slate-900" id="passenger-search-title">
                Search daily commutes
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Tell us where you’re going and when you want to leave.
              </p>
              <p className="mt-2 text-xs leading-5 text-slate-500">
                Map matches are approximate and follow a straight line, not roads. You can also search by place names.
              </p>
            </div>

            <form
              className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
              noValidate
              onSubmit={handlePassengerSearchSubmit}
            >
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="passenger-pickup">
                    Pickup location
                  </label>
                  <input
                    autoComplete="street-address"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                    disabled={passengerSearchLoading}
                    id="passenger-pickup"
                    maxLength={150}
                    minLength={2}
                    name="pickup"
                    onChange={handlePassengerSearchChange}
                    placeholder="e.g. Jubilee Hills"
                    required={!hasBothPassengerSearchCoordinates}
                    value={passengerSearch.pickup}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="passenger-destination">
                    Destination
                  </label>
                  <input
                    autoComplete="off"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                    disabled={passengerSearchLoading}
                    id="passenger-destination"
                    maxLength={150}
                    minLength={2}
                    name="destination"
                    onChange={handlePassengerSearchChange}
                    placeholder="e.g. HITEC City"
                    required={!hasBothPassengerSearchCoordinates}
                    value={passengerSearch.destination}
                  />
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2 lg:col-span-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Choose search points on the map
                    </h3>
                    <p className="mt-1 text-sm leading-5 text-slate-600">
                      Choose both places on the map to find rides going near your route. Or search using place names only.
                    </p>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          aria-expanded={activePassengerSearchMap === 'pickup'}
                          className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
                          disabled={passengerSearchLoading}
                          onClick={() =>
                            setActivePassengerSearchMap((currentMap) =>
                              currentMap === 'pickup' ? '' : 'pickup',
                            )
                          }
                          type="button"
                        >
                          <MapPin aria-hidden="true" className="shrink-0 text-teal-700" size={16} />
                          {passengerSearchCoordinates.pickup
                            ? 'Change pickup point'
                            : 'Select pickup point'}
                        </button>
                        {passengerSearchCoordinates.pickup && (
                          <button
                            className="min-h-10 rounded-lg px-2 py-2 text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={passengerSearchLoading}
                            onClick={() => clearPassengerSearchLocation('pickup')}
                            type="button"
                          >
                            Clear pickup point
                          </button>
                        )}
                      </div>
                      <p className="mt-2 text-xs text-slate-600">
                        {passengerSearchCoordinates.pickup
                          ? `Selected: ${passengerSearchCoordinates.pickup.latitude.toFixed(6)}, ${passengerSearchCoordinates.pickup.longitude.toFixed(6)}`
                          : 'No pickup point selected.'}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          aria-expanded={activePassengerSearchMap === 'destination'}
                          className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
                          disabled={passengerSearchLoading}
                          onClick={() =>
                            setActivePassengerSearchMap((currentMap) =>
                              currentMap === 'destination' ? '' : 'destination',
                            )
                          }
                          type="button"
                        >
                          <MapPin aria-hidden="true" className="shrink-0 text-teal-700" size={16} />
                          {passengerSearchCoordinates.destination
                            ? 'Change destination point'
                            : 'Select destination point'}
                        </button>
                        {passengerSearchCoordinates.destination && (
                          <button
                            className="min-h-10 rounded-lg px-2 py-2 text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={passengerSearchLoading}
                            onClick={() => clearPassengerSearchLocation('destination')}
                            type="button"
                          >
                            Clear destination point
                          </button>
                        )}
                      </div>
                      <p className="mt-2 text-xs text-slate-600">
                        {passengerSearchCoordinates.destination
                          ? `Selected: ${passengerSearchCoordinates.destination.latitude.toFixed(6)}, ${passengerSearchCoordinates.destination.longitude.toFixed(6)}`
                          : 'No destination point selected.'}
                      </p>
                    </div>
                  </div>
                  <MapExpansion isOpen={activePassengerSearchMap === 'pickup'}>
                    <div className="map-expansion mt-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                      <h4 className="mb-2 text-sm font-semibold text-slate-900">
                        Choose your pickup location
                      </h4>
                      <Suspense
                        fallback={
                          <p aria-live="polite" className="py-4 text-sm text-slate-600">
                            Loading map…
                          </p>
                        }
                      >
                        <MapLocationPicker
                          initialLocation={passengerSearchCoordinates.pickup ?? undefined}
                          onSelect={(location, address) =>
                            handlePassengerSearchMapSelection('pickup', location, address)
                          }
                        />
                      </Suspense>
                    </div>
                  </MapExpansion>
                  <MapExpansion isOpen={activePassengerSearchMap === 'destination'}>
                    <div className="map-expansion mt-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                      <h4 className="mb-2 text-sm font-semibold text-slate-900">
                        Choose your destination
                      </h4>
                      <Suspense
                        fallback={
                          <p aria-live="polite" className="py-4 text-sm text-slate-600">
                            Loading map…
                          </p>
                        }
                      >
                        <MapLocationPicker
                          initialLocation={
                            passengerSearchCoordinates.destination ?? undefined
                          }
                          onSelect={(location, address) =>
                            handlePassengerSearchMapSelection('destination', location, address)
                          }
                        />
                      </Suspense>
                    </div>
                  </MapExpansion>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="passenger-time">
                    Preferred departure time
                  </label>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                    disabled={passengerSearchLoading}
                    id="passenger-time"
                    name="preferredTime"
                    onChange={handlePassengerSearchChange}
                    required
                    type="time"
                    value={passengerSearch.preferredTime}
                  />
                </div>
              </div>

              {passengerSearchError && (
                <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                  {passengerSearchError}
                </p>
              )}
              <button
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 focus:outline-none focus:ring-4 focus:ring-teal-200 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                disabled={passengerSearchLoading}
                type="submit"
              >
                {passengerSearchLoading ? (
                  <>
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />
                    Searching commutes…
                  </>
                ) : (
                  <>
                    <Search aria-hidden="true" size={17} />
                    Search rides
                  </>
                )}
              </button>
            </form>

            {passengerSearchLoading && (
              <div className="mt-5">
                <p aria-live="polite" className="mb-3 flex items-center gap-2 text-sm text-slate-600">
                  <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                  Looking for rides…
                </p>
                <LoadingSkeletonCards count={2} label="Loading available rides" />
              </div>
            )}
            {passengerVehicleNotice && (
              <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                {passengerVehicleNotice}
              </p>
            )}
            {passengerSearchAttempted &&
              !passengerSearchLoading &&
              !passengerSearchError &&
              passengerRoutes.length === 0 && (
              <div className="dashboard-empty-state mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-5" role="status">
                <Search aria-hidden="true" className="mb-2 text-teal-700" size={23} />
                <p className="font-semibold text-slate-900">No rides found yet.</p>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Try a nearby pickup, another destination, or a later time.
                </p>
              </div>
              )}
            {passengerRoutes.length > 0 && (
              <div aria-live="polite" className="mt-6">
                <p className="mb-3 text-sm font-semibold text-slate-700">
                  {passengerRoutes.length} matching {passengerRoutes.length === 1 ? 'commute' : 'commutes'}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {passengerRoutes.map((route) => {
                    const routeDays = (route.commute_days ?? [])
                      .map((day) => weekdays.find((weekday) => weekday.value === day)?.label)
                      .filter(Boolean)
                    const hasPendingRequest = myRequests.some(
                      (request) => request.route_id === route.id && request.status === 'pending',
                    )
                    const routeContributionNotSet =
                      route.contribution_per_passenger === null ||
                      route.contribution_per_passenger === undefined

                    return (
                      <article className="dashboard-card rounded-2xl border border-slate-200 bg-slate-50 p-5" key={route.id}>
                        <div className="grid grid-cols-[20px_1fr] gap-x-3 gap-y-3">
                          <MapPin aria-hidden="true" className="mt-0.5 text-teal-700" size={18} />
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pickup</p>
                            <p className="mt-0.5 font-semibold text-slate-900">{route.start_location}</p>
                          </div>
                          <MapPin aria-hidden="true" className="mt-0.5 text-slate-500" size={18} />
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Destination</p>
                            <p className="mt-0.5 font-semibold text-slate-900">{route.destination}</p>
                          </div>
                        </div>
                        <div className="mt-4 border-t border-slate-200 pt-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                              route.matchType === 'geographic'
                                ? 'bg-teal-100 text-teal-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {route.matchType === 'geographic' ? 'Nearby route' : 'Place-name match'}
                          </span>
                          {route.matchType === 'geographic' ? (
                            <div className="mt-2 space-y-1 text-sm text-slate-600">
                              <p>
                                Pickup is about{' '}
                                {formatCorridorDistance(route.pickupCorridorDistanceMeters)}
                                {' '}from the route line
                              </p>
                              <p>
                                Drop-off is about{' '}
                                {formatCorridorDistance(route.dropoffCorridorDistanceMeters)}
                                {' '}from the route line
                              </p>
                            </div>
                          ) : (
                            <p className="mt-2 text-xs leading-5 text-slate-600">
                              {route.matchReason}
                            </p>
                          )}
                        </div>
                        <div className="mt-4 border-t border-slate-200 pt-4">
                          {route.vehicle ? (
                            <p className="font-medium text-slate-800">
                              {route.vehicle.vehicle_model} · {route.vehicle.vehicle_color}
                            </p>
                          ) : (
                            <p className="text-sm text-slate-500">Vehicle details unavailable</p>
                          )}
                          <div className="mt-3 space-y-2 text-sm text-slate-600">
                            <p className="flex items-center gap-2">
                              <Clock3 aria-hidden="true" className="text-teal-700" size={16} />
                              Departs at {route.departure_time.slice(0, 5)}
                            </p>
                            <p>{route.available_seats} passenger seats available</p>
                            <p className="flex items-center gap-2">
                              <CalendarDays aria-hidden="true" className="text-teal-700" size={16} />
                              {routeDays.length > 0 ? routeDays.join(', ') : 'Commute days unavailable'}
                            </p>
                          </div>
                        </div>
                        <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 p-4">
                          <p className="text-xs font-semibold uppercase tracking-wide text-teal-900">
                            Estimated carpool contribution
                          </p>
                          <p className="mt-1 text-xl font-bold text-slate-950">
                            {route.contribution_per_passenger === null ||
                            route.contribution_per_passenger === undefined
                              ? 'Not set for this commute'
                              : `${formatContributionPerPassenger(route.contribution_per_passenger)} per passenger`}
                          </p>
                          <p className="mt-1 text-xs leading-5 text-slate-700">
                            Not a taxi fare or guaranteed fuel cost.
                          </p>
                        </div>
                        {canSendRideRequests && (
                          <div className="mt-4 border-t border-slate-200 pt-4">
                            {hasPendingRequest ? (
                              <p className="text-sm font-medium text-amber-800" role="status">
                                You already have a pending request for this commute.
                              </p>
                            ) : (
                              <button
                                className="min-h-10 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                                disabled={
                                  myRequestsLoading ||
                                  !route.available_seats ||
                                  (routeContributionNotSet &&
                                    passengerRequestRouteId !== route.id)
                                }
                                onClick={() => openPassengerRequestForm(route)}
                                type="button"
                              >
                                {passengerRequestRouteId === route.id
                                  ? 'Close request form'
                                  : routeContributionNotSet
                                    ? 'Contribution not set'
                                  : route.available_seats > 0
                                    ? 'Send Request'
                                    : 'No seats available'}
                              </button>
                            )}
                            {passengerRequestRouteId === route.id && !hasPendingRequest && (
                              <form
                                className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4"
                                noValidate
                                onSubmit={(event) => handlePassengerRequestSubmit(event, route)}
                              >
                                <p aria-live="polite" className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-950">
                                  <span className="font-semibold">Estimated contribution per passenger:</span>{' '}
                                  {route.contribution_per_passenger === null ||
                                  route.contribution_per_passenger === undefined
                                    ? 'not set'
                                    : formatContributionPerPassenger(route.contribution_per_passenger)}
                                  <br />
                                  <span className="font-semibold">Total for {Number(passengerRequestForm.requestedSeats) || 0} seats:</span>{' '}
                                  {formatContributionTotal(
                                    route.contribution_per_passenger,
                                    Number(passengerRequestForm.requestedSeats),
                                  )}
                                  <span className="mt-1 block text-xs text-slate-700">
                                    Total is the per-passenger amount multiplied by the number of seats requested.
                                  </span>
                                </p>
                                <div>
                                  <label
                                    className="mb-1.5 block text-sm font-medium text-slate-700"
                                    htmlFor={`request-pickup-${route.id}`}
                                  >
                                    Pickup location
                                  </label>
                                  <input
                                    autoComplete="street-address"
                                    className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                                    disabled={passengerRequestSubmitting}
                                    id={`request-pickup-${route.id}`}
                                    maxLength={150}
                                    minLength={2}
                                    name="pickupLocation"
                                    onChange={handlePassengerRequestFieldChange}
                                    required
                                    value={passengerRequestForm.pickupLocation}
                                  />
                                </div>
                                <div>
                                  <label
                                    className="mb-1.5 block text-sm font-medium text-slate-700"
                                    htmlFor={`request-drop-${route.id}`}
                                  >
                                    Drop location
                                  </label>
                                  <input
                                    autoComplete="off"
                                    className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                                    disabled={passengerRequestSubmitting}
                                    id={`request-drop-${route.id}`}
                                    maxLength={150}
                                    minLength={2}
                                    name="dropLocation"
                                    onChange={handlePassengerRequestFieldChange}
                                    required
                                    value={passengerRequestForm.dropLocation}
                                  />
                                </div>
                                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
                                  <div>
                                    <h4 className="text-sm font-semibold text-slate-900">
                                      Select pickup and drop-off points
                                    </h4>
                                    <p className="mt-1 text-sm leading-5 text-slate-600">
                                      Choose each passenger location on the map. Only one map is shown at a time.
                                    </p>
                                  </div>
                                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                    <div className="min-w-0">
                                      <button
                                        aria-expanded={activePassengerRequestMap === 'pickup'}
                                        className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
                                        disabled={passengerRequestSubmitting}
                                        onClick={() =>
                                          setActivePassengerRequestMap((currentMap) =>
                                            currentMap === 'pickup' ? '' : 'pickup',
                                          )
                                        }
                                        type="button"
                                      >
                                        <MapPin aria-hidden="true" className="shrink-0 text-teal-700" size={16} />
                                        {passengerRequestCoordinates.pickup
                                          ? 'Change pickup point'
                                          : 'Select pickup point'}
                                      </button>
                                      <p className="mt-2 text-xs text-slate-600">
                                        {passengerRequestCoordinates.pickup
                                          ? `Selected: ${passengerRequestCoordinates.pickup.latitude.toFixed(6)}, ${passengerRequestCoordinates.pickup.longitude.toFixed(6)}`
                                          : 'No pickup point selected.'}
                                      </p>
                                    </div>
                                    <div className="min-w-0">
                                      <button
                                        aria-expanded={activePassengerRequestMap === 'drop'}
                                        className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
                                        disabled={passengerRequestSubmitting}
                                        onClick={() =>
                                          setActivePassengerRequestMap((currentMap) =>
                                            currentMap === 'drop' ? '' : 'drop',
                                          )
                                        }
                                        type="button"
                                      >
                                        <MapPin aria-hidden="true" className="shrink-0 text-teal-700" size={16} />
                                        {passengerRequestCoordinates.drop
                                          ? 'Change drop-off point'
                                          : 'Select drop-off point'}
                                      </button>
                                      <p className="mt-2 text-xs text-slate-600">
                                        {passengerRequestCoordinates.drop
                                          ? `Selected: ${passengerRequestCoordinates.drop.latitude.toFixed(6)}, ${passengerRequestCoordinates.drop.longitude.toFixed(6)}`
                                          : 'No drop-off point selected.'}
                                      </p>
                                    </div>
                                  </div>
                                  <MapExpansion isOpen={activePassengerRequestMap === 'pickup'}>
                                    <div className="map-expansion mt-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                                      <h5 className="mb-2 text-sm font-semibold text-slate-900">
                                        Choose the passenger pickup location
                                      </h5>
                                      <Suspense
                                        fallback={
                                          <p aria-live="polite" className="py-4 text-sm text-slate-600">
                                            Loading map…
                                          </p>
                                        }
                                      >
                                        <MapLocationPicker
                                          initialLocation={
                                            passengerRequestCoordinates.pickup ?? undefined
                                          }
                                          onSelect={(location, address) =>
                                            handlePassengerRequestMapSelection(
                                              'pickup',
                                              location,
                                              address,
                                            )
                                          }
                                        />
                                      </Suspense>
                                    </div>
                                  </MapExpansion>
                                  <MapExpansion isOpen={activePassengerRequestMap === 'drop'}>
                                    <div className="map-expansion mt-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                                      <h5 className="mb-2 text-sm font-semibold text-slate-900">
                                        Choose the passenger drop-off location
                                      </h5>
                                      <Suspense
                                        fallback={
                                          <p aria-live="polite" className="py-4 text-sm text-slate-600">
                                            Loading map…
                                          </p>
                                        }
                                      >
                                        <MapLocationPicker
                                          initialLocation={
                                            passengerRequestCoordinates.drop ?? undefined
                                          }
                                          onSelect={(location, address) =>
                                            handlePassengerRequestMapSelection(
                                              'drop',
                                              location,
                                              address,
                                            )
                                          }
                                        />
                                      </Suspense>
                                    </div>
                                  </MapExpansion>
                                </div>
                                <div>
                                  <label
                                    className="mb-1.5 block text-sm font-medium text-slate-700"
                                    htmlFor={`request-seats-${route.id}`}
                                  >
                                    Requested seats
                                  </label>
                                  <input
                                    className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                                    disabled={passengerRequestSubmitting}
                                    id={`request-seats-${route.id}`}
                                    max={route.available_seats}
                                    min="1"
                                    name="requestedSeats"
                                    onChange={handlePassengerRequestFieldChange}
                                    required
                                    step="1"
                                    type="number"
                                    value={passengerRequestForm.requestedSeats}
                                  />
                                </div>
                                {passengerRequestError && (
                                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
                                    {passengerRequestError}
                                  </p>
                                )}
                                <button
                                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60 sm:justify-self-start"
                                  disabled={passengerRequestSubmitting}
                                  type="submit"
                                >
                                  {passengerRequestSubmitting ? (
                                    <>
                                      <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                                      Sending request…
                                    </>
                                  ) : (
                                    'Confirm request'
                                  )}
                                </button>
                              </form>
                            )}
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              </div>
            )}
            {passengerRequestSuccess && (
              <p className="dashboard-success mt-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900" role="status">
                <CheckCircle2 aria-hidden="true" className="mr-2 inline-block align-[-3px]" size={17} />
                {passengerRequestSuccess}
              </p>
            )}
          </section>
          {canSendRideRequests && (
            <section aria-labelledby="my-requests-title" className="mt-8 border-t border-slate-200 pt-8">
              <div className="mb-5">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
                  Passenger
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-semibold tracking-tight text-slate-900" id="my-requests-title">
                    My Requests
                  </h2>
                  {pendingMyRequestCount > 0 && (
                    <span className="rounded-full border border-amber-200 bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-950">
                      Pending: {pendingMyRequestCount}
                    </span>
                  )}
                  {acceptedMyRequestCount > 0 && (
                    <span className="rounded-full border border-emerald-200 bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-950">
                      Accepted: {acceptedMyRequestCount}
                    </span>
                  )}
                </div>
              </div>
              {(myRequestsLoading || dismissedRequestsLoading) && (
                <div className="mb-4">
                  <p aria-live="polite" className="mb-3 flex items-center gap-2 text-sm text-slate-600">
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                    Loading your requests…
                  </p>
                  <LoadingSkeletonCards count={2} label="Loading your ride requests" />
                </div>
              )}
              {dismissedRequestsError && (
                <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                  {dismissedRequestsError}
                </p>
              )}
              {myRequestsError && (
                <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                  {myRequestsError}
                </p>
              )}
              {myRequestsNotice && (
                <p className="dashboard-success mb-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900" role="status">
                  <CheckCircle2 aria-hidden="true" className="mr-2 inline-block align-[-3px]" size={17} />
                  {myRequestsNotice}
                </p>
              )}
              {!myRequestsLoading && !dismissedRequestsLoading && !myRequestsError && visibleMyRequests.length === 0 && (
                <div className="dashboard-empty-state rounded-2xl border border-slate-200 bg-slate-50 p-5" role="status">
                  <p className="font-semibold text-slate-900">
                    {myRequests.length > 0 ? 'No requests to show.' : 'No requests yet.'}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {myRequests.length > 0
                      ? 'Removed requests remain saved in your ride history.'
                      : 'Find a ride to get started. Your requests will show here.'}
                  </p>
                </div>
              )}
              {orderedMyRequests.length > 0 && (
                <CollapsibleRecordList
                  controls="my-requests-extra"
                  expanded={showAllMyRequests}
                  initialCount={3}
                  items={orderedMyRequests}
                  label="requests"
                  onToggle={() => setShowAllMyRequests((expanded) => !expanded)}
                  renderItem={(request) => {
                    const canCancel = ['pending', 'accepted'].includes(request.status)
                    const canDismiss = ['rejected', 'cancelled'].includes(request.status)
                    const hasAcceptedContribution =
                      request.accepted_contribution_per_passenger !== null &&
                      request.accepted_contribution_per_passenger !== undefined
                    const hasBeenAccepted =
                      request.status === 'accepted' || hasAcceptedContribution
                    const requestContribution = hasAcceptedContribution
                      ? request.accepted_contribution_per_passenger
                      : request.quoted_contribution_per_passenger
                    const contributionLabel = hasBeenAccepted
                      ? 'Agreed contribution'
                      : 'Quoted contribution'

                    return (
                      <article className="dashboard-card rounded-2xl border border-slate-200 bg-slate-50 p-5" key={request.id}>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {request.pickup_location} to {request.drop_location}
                            </p>
                            <p className="mt-2 text-sm text-slate-600">
                              {request.requested_seats} requested {request.requested_seats === 1 ? 'seat' : 'seats'}
                            </p>
                            <div className="mt-2 space-y-1 text-sm text-slate-700">
                              <p className="font-semibold text-teal-900">
                                {contributionLabel} per passenger:{' '}
                                {requestContribution === null || requestContribution === undefined
                                  ? hasBeenAccepted
                                    ? 'not recorded for this request'
                                    : 'not set for this request'
                                  : formatContributionPerPassenger(requestContribution)}
                              </p>
                              <p>
                                Total for {request.requested_seats}{' '}
                                {request.requested_seats === 1 ? 'seat' : 'seats'}:{' '}
                                {formatContributionTotal(requestContribution, request.requested_seats)}
                              </p>
                            </div>
                          </div>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${getRequestStatusClassName(request.status)}`}>
                            {formatRequestStatus(request.status)}
                          </span>
                        </div>
                        {renderAcceptedRequestContact(request, 'Driver')}
                        {canCancel && (
                          <button
                            className="mt-4 min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={Boolean(cancellingRequestId)}
                            onClick={() => handleCancelRideRequest(request)}
                            type="button"
                          >
                            {cancellingRequestId === request.id ? 'Cancelling…' : 'Cancel request'}
                          </button>
                        )}
                        {canDismiss && (
                          <button
                            className="mt-4 ml-2 min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={Boolean(dismissingRequestId || dismissedRequestsLoading)}
                            onClick={() => handleDismissRideRequest(request, 'passenger')}
                            type="button"
                          >
                            {dismissingRequestId === request.id ? 'Removing…' : 'Remove from my list'}
                          </button>
                        )}
                      </article>
                    )
                  }}
                />
              )}
            </section>
          )}
          {canRegisterVehicle && (
            <section aria-labelledby="vehicle-section-title" className="mt-8 border-t border-slate-200 pt-8">
              <div className="mb-5">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
                  Driver essentials
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-semibold tracking-tight text-slate-900" id="vehicle-section-title">
                    Your Vehicles
                  </h2>
                  {vehicles.length > 0 && (
                    <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
                      {vehicles.length} {vehicles.length === 1 ? 'vehicle' : 'vehicles'}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Add a vehicle to get ready to offer a commute.
                </p>
              </div>

              {vehiclesLoading && (
                <div className="mb-4">
                  <p aria-live="polite" className="mb-3 flex items-center gap-2 text-sm text-slate-600">
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                    Loading your vehicles…
                  </p>
                  <LoadingSkeletonCards count={2} label="Loading your vehicles" />
                </div>
              )}
              {vehiclesError && (
                <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                  {vehiclesError}
                </p>
              )}
              {!vehiclesLoading && !vehiclesError && vehicles.length === 0 && (
                <div className="dashboard-empty-state mb-6 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-5" role="status">
                  <CarFront aria-hidden="true" className="mt-0.5 text-teal-700" size={22} />
                  <p className="text-sm leading-6 text-slate-700">
                    No vehicles yet. Add a vehicle below when you’re ready to offer rides.
                  </p>
                </div>
              )}
              {vehicles.length > 0 && (
                <div className="mb-6">
                  <CollapsibleRecordList
                    controls="vehicle-list-extra"
                    expanded={showAllVehicles}
                    initialCount={2}
                    items={vehicles}
                    label="vehicles"
                    onToggle={() => setShowAllVehicles((expanded) => !expanded)}
                    renderItem={(vehicle) => (
                    <article className="dashboard-card rounded-2xl border border-slate-200 bg-slate-50 p-5" key={vehicle.id}>
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                          <CarFront aria-hidden="true" size={20} />
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-semibold text-slate-900">{vehicle.vehicle_model}</h3>
                          <p className="mt-1 text-sm text-slate-600">
                            {vehicle.vehicle_color} · {vehicle.total_seats} seats
                          </p>
                          <p className="mt-2 text-xs text-slate-500">
                            Registration number is stored privately.
                          </p>
                        </div>
                      </div>
                    </article>
                    )}
                  />
                </div>
              )}

              <form
                className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
                noValidate
                onSubmit={handleVehicleSubmit}
              >
                <h3 className="mb-4 text-base font-semibold text-slate-900">Add Your Vehicle</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="vehicle-model">
                      Vehicle model
                    </label>
                    <input
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                      disabled={vehicleSubmitting}
                      id="vehicle-model"
                      maxLength={100}
                      name="model"
                      onChange={handleVehicleFieldChange}
                      placeholder="e.g. Honda City"
                      required
                      value={vehicleForm.model}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="vehicle-registration">
                      Vehicle registration number
                    </label>
                    <input
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm uppercase text-slate-900 outline-none transition placeholder:normal-case placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                      disabled={vehicleSubmitting}
                      id="vehicle-registration"
                      maxLength={30}
                      name="registrationNumber"
                      onChange={handleVehicleFieldChange}
                      placeholder="e.g. TS09AB1234"
                      required
                      value={vehicleForm.registrationNumber}
                    />
                    <p className="mt-1.5 text-xs leading-5 text-slate-500">
                      This number is kept private and isn’t shown in your vehicle list.
                    </p>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="vehicle-color">
                      Vehicle colour
                    </label>
                    <input
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                      disabled={vehicleSubmitting}
                      id="vehicle-color"
                      maxLength={40}
                      name="color"
                      onChange={handleVehicleFieldChange}
                      placeholder="e.g. Pearl white"
                      required
                      value={vehicleForm.color}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="vehicle-seats">
                      Total seats
                    </label>
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                      disabled={vehicleSubmitting}
                      id="vehicle-seats"
                      min="1"
                      name="totalSeats"
                      onChange={handleVehicleFieldChange}
                      placeholder="e.g. 5"
                      required
                      step="1"
                      type="number"
                      value={vehicleForm.totalSeats}
                    />
                  </div>
                </div>

                {vehicleFormError && (
                  <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                    {vehicleFormError}
                  </p>
                )}
                {vehicleSuccess && (
                    <p className="dashboard-success mt-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900" role="status">
                      <CheckCircle2 aria-hidden="true" className="mr-2 inline-block align-[-3px]" size={17} />
                    {vehicleSuccess}
                  </p>
                )}
                <button
                  className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 focus:outline-none focus:ring-4 focus:ring-teal-200 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  disabled={vehicleSubmitting}
                  type="submit"
                >
                  {vehicleSubmitting ? (
                    <>
                      <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />
                      Saving vehicle…
                    </>
                  ) : (
                    <>
                      <Plus aria-hidden="true" size={17} />
                      Add Your Vehicle
                    </>
                  )}
                </button>
              </form>
            </section>
          )}
          {canRegisterVehicle && (
            <section aria-labelledby="offer-commute-title" className="mt-8 border-t border-slate-200 pt-8">
              <div className="mb-5">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
                  Share your commute
                </p>
                <h2 className="mt-2 text-xl font-semibold tracking-tight text-slate-900" id="offer-commute-title">
                  Offer a Commute
                </h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Publish your regular work trip for the days you travel.
                </p>
              </div>

              <div className="mb-5 flex items-start gap-3 rounded-2xl bg-teal-50 p-4">
                <CalendarDays aria-hidden="true" className="mt-0.5 shrink-0 text-teal-700" size={19} />
                <div>
                  <p className="text-sm font-semibold text-teal-950">Daily commute</p>
                  <p className="mt-1 text-sm leading-5 text-teal-900">
                    Share the work trip you usually make and choose the days you travel.
                  </p>
                </div>
              </div>

              {routesLoading && (
                <div className="mb-4">
                  <p aria-live="polite" className="mb-3 flex items-center gap-2 text-sm text-slate-600">
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                    Loading your shared rides…
                  </p>
                  <LoadingSkeletonCards count={2} label="Loading your published commutes" />
                </div>
              )}
              {routesError && (
                <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                  {routesError}
                </p>
              )}
              <div className="mb-4">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-xl font-semibold tracking-tight text-slate-900" id="my-commutes-title">
                    Your Commutes
                  </h3>
                  <span className="rounded-full border border-emerald-200 bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-950">
                    Active: {activeCommuteCount}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Pause a commute to hide it from passenger search, or reactivate it when you’re ready.
                </p>
              </div>
              {routeActionError && (
                <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                  {routeActionError}
                </p>
              )}
              {!routesLoading && !routesError && routes.length === 0 && (
                <div className="dashboard-empty-state mb-5 rounded-2xl border border-slate-200 bg-slate-50 p-5" role="status">
                  <p className="font-semibold text-slate-900">No commutes yet.</p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    Publish your regular work trip and it will appear here.
                  </p>
                </div>
              )}

              {orderedCommutes.length > 0 && (
                <div className="mb-6">
                  <CollapsibleRecordList
                    controls="commute-list-extra"
                    expanded={showAllCommutes}
                    initialCount={3}
                    items={orderedCommutes}
                    label="commutes"
                    onToggle={() => setShowAllCommutes((expanded) => !expanded)}
                    renderItem={(route) => {
                    const routeVehicle = vehicles.find((vehicle) => vehicle.id === route.vehicle_id)
                    const routeDays = (route.commute_days ?? [])
                      .map((day) => weekdays.find((weekday) => weekday.value === day)?.label)
                      .filter(Boolean)

                    return (
                      <article className="dashboard-card rounded-2xl border border-slate-200 bg-slate-50 p-5" key={route.id}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Route aria-hidden="true" className="shrink-0 text-teal-700" size={18} />
                              <h3 className="truncate font-semibold text-slate-900">
                                {route.start_location} to {route.destination}
                              </h3>
                            </div>
                            <p className="mt-2 text-sm text-slate-600">
                              {routeVehicle?.vehicle_model || 'Registered vehicle'}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                              route.is_active
                                ? 'border-emerald-200 bg-emerald-100 text-emerald-950'
                                : 'border-slate-300 bg-slate-200 text-slate-900'
                            }`}
                          >
                            {route.is_active ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <div className="mt-4 space-y-2 text-sm text-slate-600">
                          <p className="flex items-center gap-2">
                            <Clock3 aria-hidden="true" className="text-teal-700" size={16} />
                            {route.departure_time.slice(0, 5)}
                          </p>
                          <p className="flex items-center gap-2">
                            <CalendarDays aria-hidden="true" className="text-teal-700" size={16} />
                            {routeDays.join(', ')}
                          </p>
                          <p>{route.available_seats} passenger seats available</p>
                          <p>
                            Contribution per passenger: {formatContributionPerPassenger(route.contribution_per_passenger)}
                          </p>
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                              route.is_active
                                ? 'border-slate-300 text-slate-700 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900'
                                : 'border-teal-200 text-teal-800 hover:bg-teal-50'
                            }`}
                            disabled={Boolean(updatingRouteId || deletingRouteId)}
                            onClick={() => handleRouteStatusChange(route)}
                            type="button"
                          >
                            {updatingRouteId === route.id ? (
                              <>
                                <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                                {route.is_active ? 'Pausing…' : 'Reactivating…'}
                              </>
                            ) : route.is_active ? (
                              <>
                                <Pause aria-hidden="true" size={16} />
                                Pause commute
                              </>
                            ) : (
                              <>
                                <Play aria-hidden="true" size={16} />
                                Reactivate commute
                              </>
                            )}
                          </button>
                          {!route.is_active && (
                            <button
                              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-800 transition hover:bg-rose-50 focus:outline-none focus:ring-4 focus:ring-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                              disabled={Boolean(updatingRouteId || deletingRouteId)}
                              onClick={() => handleDeletePausedRoute(route)}
                              type="button"
                            >
                              {deletingRouteId === route.id ? (
                                <>
                                  <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                                  Deleting…
                                </>
                              ) : (
                                <>
                                  <Trash2 aria-hidden="true" size={16} />
                                  Delete paused commute
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </article>
                    )
                    }}
                  />
                </div>
              )}

              {routeSuccess && (
                <p className="dashboard-success mb-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900" role="status">
                  <CheckCircle2 aria-hidden="true" className="mr-2 inline-block align-[-3px]" size={17} />
                  {routeSuccess}
                </p>
              )}
              {vehiclesLoading ? (
                <p aria-live="polite" className="flex items-center gap-2 text-sm text-slate-600">
                  <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                  Loading your registered vehicles…
                </p>
              ) : vehiclesError ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                  Load your registered vehicles before publishing a commute.
                </p>
              ) : vehicles.length === 0 ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                  Add a vehicle above before publishing a commute.
                </p>
              ) : (
                <form
                  className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
                  noValidate
                  onSubmit={handleRouteSubmit}
                >
                  <h3 className="mb-4 text-base font-semibold text-slate-900">Daily commute details</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="route-vehicle">
                        Your vehicle
                      </label>
                      <select
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                        disabled={routeSubmitting}
                        id="route-vehicle"
                        name="vehicleId"
                        onChange={handleRouteFieldChange}
                        required
                        value={routeForm.vehicleId}
                      >
                        <option value="">Select a registered vehicle</option>
                        {vehicles.map((vehicle) => (
                          <option key={vehicle.id} value={vehicle.id}>
                            {vehicle.vehicle_model} · {Math.max(vehicle.total_seats - 1, 0)} passenger seats
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="route-start">
                        Starting location
                      </label>
                      <input
                        autoComplete="street-address"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                        disabled={routeSubmitting}
                        id="route-start"
                        maxLength={150}
                        name="startLocation"
                        onChange={handleRouteFieldChange}
                        placeholder="e.g. Jubilee Hills"
                        required
                        value={routeForm.startLocation}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="route-destination">
                        Destination
                      </label>
                      <input
                        autoComplete="off"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                        disabled={routeSubmitting}
                        id="route-destination"
                        maxLength={150}
                        name="destination"
                        onChange={handleRouteFieldChange}
                        placeholder="e.g. HITEC City"
                        required
                        value={routeForm.destination}
                      />
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">
                          Select locations on the map
                        </h4>
                        <p className="mt-1 text-sm leading-5 text-slate-600">
                          Choose a map point for each location. Only one map is shown at a time.
                        </p>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <button
                            aria-expanded={activeRouteMap === 'start'}
                            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={routeSubmitting}
                            onClick={() =>
                              setActiveRouteMap((currentMap) =>
                                currentMap === 'start' ? '' : 'start',
                              )
                            }
                            type="button"
                          >
                            <MapPin aria-hidden="true" className="text-teal-700" size={16} />
                            {routeCoordinates.start ? 'Change starting point' : 'Select starting point'}
                          </button>
                          <p className="mt-2 text-xs text-slate-600">
                            {routeCoordinates.start
                              ? `Selected: ${routeCoordinates.start.latitude.toFixed(6)}, ${routeCoordinates.start.longitude.toFixed(6)}`
                              : 'No starting point selected.'}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <button
                            aria-expanded={activeRouteMap === 'destination'}
                            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={routeSubmitting}
                            onClick={() =>
                              setActiveRouteMap((currentMap) =>
                                currentMap === 'destination' ? '' : 'destination',
                              )
                            }
                            type="button"
                          >
                            <MapPin aria-hidden="true" className="text-teal-700" size={16} />
                            {routeCoordinates.destination
                              ? 'Change destination point'
                              : 'Select destination point'}
                          </button>
                          <p className="mt-2 text-xs text-slate-600">
                            {routeCoordinates.destination
                              ? `Selected: ${routeCoordinates.destination.latitude.toFixed(6)}, ${routeCoordinates.destination.longitude.toFixed(6)}`
                              : 'No destination point selected.'}
                          </p>
                        </div>
                      </div>
                      <MapExpansion isOpen={activeRouteMap === 'start'}>
                        <div className="map-expansion mt-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4" id="route-start-map">
                          <h5 className="mb-2 text-sm font-semibold text-slate-900">
                            Choose the starting location
                          </h5>
                          <Suspense
                            fallback={
                              <p aria-live="polite" className="py-4 text-sm text-slate-600">
                                Loading map…
                              </p>
                            }
                          >
                            <MapLocationPicker
                              initialLocation={routeCoordinates.start ?? undefined}
                              onSelect={(location, address) =>
                                handleRouteMapSelection('start', location, address)
                              }
                            />
                          </Suspense>
                        </div>
                      </MapExpansion>
                      <MapExpansion isOpen={activeRouteMap === 'destination'}>
                        <div className="map-expansion mt-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4" id="route-destination-map">
                          <h5 className="mb-2 text-sm font-semibold text-slate-900">
                            Choose the destination
                          </h5>
                          <Suspense
                            fallback={
                              <p aria-live="polite" className="py-4 text-sm text-slate-600">
                                Loading map…
                              </p>
                            }
                          >
                            <MapLocationPicker
                              initialLocation={routeCoordinates.destination ?? undefined}
                              onSelect={(location, address) =>
                                handleRouteMapSelection('destination', location, address)
                              }
                            />
                          </Suspense>
                        </div>
                      </MapExpansion>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="route-departure">
                        Departure time
                      </label>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                        disabled={routeSubmitting}
                        id="route-departure"
                        name="departureTime"
                        onChange={handleRouteFieldChange}
                        required
                        type="time"
                        value={routeForm.departureTime}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="route-seats">
                        Available passenger seats
                      </label>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                        disabled={routeSubmitting}
                        id="route-seats"
                        max={
                          vehicles.find((vehicle) => vehicle.id === routeForm.vehicleId)
                            ? Math.max(
                                vehicles.find((vehicle) => vehicle.id === routeForm.vehicleId).total_seats - 1,
                                0,
                              )
                            : undefined
                        }
                        min="1"
                        name="availableSeats"
                        onChange={handleRouteFieldChange}
                        required
                        step="1"
                        type="number"
                        value={routeForm.availableSeats}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="route-contribution">
                        Contribution per passenger (₹)
                      </label>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:bg-slate-50"
                        disabled={routeSubmitting}
                        id="route-contribution"
                        max="9999999999.99"
                        min="0"
                        name="contributionPerPassenger"
                        onChange={handleRouteFieldChange}
                        required
                        step="0.01"
                        type="number"
                        value={routeForm.contributionPerPassenger}
                      />
                      <p className="mt-1.5 text-xs leading-5 text-slate-600">
                        Fixed for each passenger. Enter 0 for a free ride. This is an estimated carpool contribution, not a taxi fare or guaranteed fuel cost.
                      </p>
                    </div>
                    <fieldset className="min-w-0 border-0 p-0 sm:col-span-2" disabled={routeSubmitting}>
                      <legend className="mb-2 text-sm font-medium text-slate-700">Commute days</legend>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {weekdays.map(({ label, value }) => (
                          <label
                            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 transition hover:border-teal-300 hover:bg-slate-50"
                            key={value}
                          >
                            <input
                              checked={routeForm.commuteDays.includes(value)}
                              className="h-4 w-4 accent-teal-700"
                              onChange={(event) => handleCommuteDayChange(value, event.target.checked)}
                              type="checkbox"
                              value={value}
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </div>

                  {routeFormError && (
                    <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                      {routeFormError}
                    </p>
                  )}
                  <button
                    className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 focus:outline-none focus:ring-4 focus:ring-teal-200 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    disabled={routeSubmitting}
                    type="submit"
                  >
                    {routeSubmitting ? (
                      <>
                        <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />
                        Publishing commute…
                      </>
                    ) : (
                      <>
                        <Plus aria-hidden="true" size={17} />
                        Publish Daily Commute
                      </>
                    )}
                  </button>
                </form>
              )}
            </section>
          )}
          {canRegisterVehicle && (
            <section aria-labelledby="incoming-requests-title" className="mt-8 border-t border-slate-200 pt-8">
              <div className="mb-5">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
                  Driver
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-semibold tracking-tight text-slate-900" id="incoming-requests-title">
                    Incoming Requests
                  </h2>
                  {pendingIncomingRequestCount > 0 && (
                    <span className="rounded-full border border-amber-200 bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-950">
                      Pending: {pendingIncomingRequestCount}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Review requests for your published commutes. Passenger profiles and contact details are not shown.
                </p>
              </div>
              {(incomingRequestsLoading || dismissedRequestsLoading) && (
                <div className="mb-4">
                  <p aria-live="polite" className="mb-3 flex items-center gap-2 text-sm text-slate-600">
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                    Loading new requests…
                  </p>
                  <LoadingSkeletonCards count={2} label="Loading incoming ride requests" />
                </div>
              )}
              {dismissedRequestsError && (
                <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                  {dismissedRequestsError}
                </p>
              )}
              {incomingRequestsError && (
                <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                  {incomingRequestsError}
                </p>
              )}
              {driverRequestActionError && (
                <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                  {driverRequestActionError}
                </p>
              )}
              {driverRequestActionSuccess && (
                <p className="dashboard-success mb-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900" role="status">
                  <CheckCircle2 aria-hidden="true" className="mr-2 inline-block align-[-3px]" size={17} />
                  {driverRequestActionSuccess}
                </p>
              )}
              {!incomingRequestsLoading &&
                !dismissedRequestsLoading &&
                !incomingRequestsError &&
                visibleIncomingRequests.length === 0 && (
                  <div className="dashboard-empty-state rounded-2xl border border-slate-200 bg-slate-50 p-5" role="status">
                    <p className="font-semibold text-slate-900">
                      {incomingRequests.length > 0
                        ? 'No requests to show.'
                        : routes.length > 0
                          ? 'No ride requests yet.'
                          : 'No commutes yet.'}
                    </p>
                    <p className="mt-1 text-sm leading-6 text-slate-600">
                      {incomingRequests.length > 0
                        ? 'Requests you removed remain saved in the passenger’s ride history.'
                        : routes.length > 0
                          ? 'New requests for your commutes will appear here.'
                          : 'Publish a commute to start receiving requests.'}
                    </p>
                  </div>
                )}
              {visibleIncomingRequests.length > 0 && (
                <CollapsibleRecordList
                  controls="incoming-requests-extra"
                  expanded={showAllIncomingRequests}
                  initialCount={3}
                  items={orderedIncomingRequests}
                  label="requests"
                  onToggle={() => setShowAllIncomingRequests((expanded) => !expanded)}
                  renderItem={(request) => {
                    const requestRoute = routes.find((route) => route.id === request.route_id)
                    const isPending = request.status === 'pending'
                    const canDismiss = ['rejected', 'cancelled'].includes(request.status)
                    const hasAcceptedContribution =
                      request.accepted_contribution_per_passenger !== null &&
                      request.accepted_contribution_per_passenger !== undefined
                    const hasBeenAccepted =
                      request.status === 'accepted' || hasAcceptedContribution
                    const requestContribution = hasAcceptedContribution
                      ? request.accepted_contribution_per_passenger
                      : request.quoted_contribution_per_passenger

                    return (
                      <article className="dashboard-card rounded-2xl border border-slate-200 bg-slate-50 p-5" key={request.id}>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-900">Passenger</p>
                            {requestRoute && (
                              <p className="mt-1 text-sm text-slate-600">
                                {requestRoute.start_location} to {requestRoute.destination}
                              </p>
                            )}
                          </div>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${getRequestStatusClassName(request.status)}`}>
                            {formatRequestStatus(request.status)}
                          </span>
                        </div>
                        <div className="mt-4 space-y-2 text-sm text-slate-600">
                          <p><span className="font-medium text-slate-700">Pickup:</span> {request.pickup_location}</p>
                          <p><span className="font-medium text-slate-700">Drop:</span> {request.drop_location}</p>
                          <p>
                            <span className="font-medium text-slate-700">Seats:</span> {request.requested_seats}
                          </p>
                          <p>
                            <span className="font-medium text-slate-700">
                              {hasBeenAccepted ? 'Agreed contribution' : 'Quoted contribution'} per passenger:
                            </span>{' '}
                            {requestContribution === null || requestContribution === undefined
                              ? hasBeenAccepted
                                ? 'not recorded for this request'
                                : 'not set for this request'
                              : formatContributionPerPassenger(requestContribution)}
                          </p>
                          <p>
                            <span className="font-medium text-slate-700">
                              Total for {request.requested_seats}{' '}
                              {request.requested_seats === 1 ? 'seat' : 'seats'}:
                            </span>{' '}
                            {formatContributionTotal(requestContribution, request.requested_seats)}
                          </p>
                        </div>
                        {renderAcceptedRequestContact(request, 'Passenger')}
                        {isPending && (
                          <div className="mt-4 flex flex-wrap gap-2">
                            <button
                              className="min-h-10 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                              disabled={Boolean(driverRequestActionId)}
                              onClick={() => handleDriverRequestAction(request, 'accept')}
                              type="button"
                            >
                              {driverRequestActionId === request.id ? 'Processing…' : 'Accept'}
                            </button>
                            <button
                              className="min-h-10 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-60"
                              disabled={Boolean(driverRequestActionId)}
                              onClick={() => handleDriverRequestAction(request, 'reject')}
                              type="button"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                        {canDismiss && (
                          <button
                            className="mt-4 min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={Boolean(dismissingRequestId || dismissedRequestsLoading)}
                            onClick={() => handleDismissRideRequest(request, 'driver')}
                            type="button"
                          >
                            {dismissingRequestId === request.id ? 'Removing…' : 'Remove from my list'}
                          </button>
                        )}
                      </article>
                    )
                  }}
                />
              )}
            </section>
          )}
          <section aria-labelledby="dashboard-help-title" className="dashboard-help mt-10 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6" id="dashboard-help">
            <div className="flex items-start gap-3">
              <CircleHelp aria-hidden="true" className="mt-0.5 shrink-0 text-teal-700" size={22} />
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-slate-900" id="dashboard-help-title">
                  Need help?
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-700">
                  To find a ride, choose where you’ll be picked up and where you’re going, then tap “Search rides.”
                  To offer a ride, add your vehicle and share your usual work trip.
                </p>
                <p className="mt-2 text-sm leading-6 text-slate-700">
                  The app is currently shown in English. Telugu and Hindi are planned, but translations are not ready yet.
                  Audio guidance may be considered in the future.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  {canSendRideRequests && (
                    <a className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100" href="#passenger-search-title">
                      Go to Find a Ride
                    </a>
                  )}
                  {canRegisterVehicle && (
                    <a className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100" href="#offer-commute-title">
                      Go to Offer a Ride
                    </a>
                  )}
                </div>
              </div>
            </div>
          </section>
          {error && (
            <p className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
              {error}
            </p>
          )}
        </section>
      </main>
    </div>
  )
}

export default DashboardPage
