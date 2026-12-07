CREATE OR REPLACE FUNCTION public.get_accepted_ride_request_contact(
p_request_id uuid
)
RETURNS TABLE (contact_phone text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
SELECT contact.phone
FROM public.ride_requests AS request
JOIN public.commute_routes AS route
ON route.id = request.route_id
LEFT JOIN public.profiles AS contact
ON contact.id = CASE
WHEN request.passenger_id = (SELECT auth.uid())
THEN route.driver_id
ELSE request.passenger_id
END
WHERE request.id = p_request_id
AND request.status = 'accepted'
AND (
request.passenger_id = (SELECT auth.uid())
OR route.driver_id = (SELECT auth.uid())
)
AND request.passenger_id IS DISTINCT FROM route.driver_id;
$function$;

ALTER FUNCTION public.get_accepted_ride_request_contact(uuid)
OWNER TO postgres;

REVOKE ALL ON FUNCTION public.get_accepted_ride_request_contact(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_accepted_ride_request_contact(uuid)
TO authenticated;
