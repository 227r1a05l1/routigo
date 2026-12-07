CREATE OR REPLACE FUNCTION public.cm_can_delete_paused_commute(p_route_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.commute_routes AS route
    WHERE route.id = p_route_id
      AND route.driver_id = (SELECT auth.uid())
      AND route.is_active IS FALSE
      AND NOT EXISTS (
        SELECT 1
        FROM public.ride_requests AS request
        WHERE request.route_id = route.id
      )
  );
$function$;

ALTER FUNCTION public.cm_can_delete_paused_commute(uuid)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION public.cm_can_delete_paused_commute(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cm_can_delete_paused_commute(uuid)
  TO authenticated;

DROP POLICY IF EXISTS commute_routes_delete_own
  ON public.commute_routes;

CREATE POLICY commute_routes_delete_own
  ON public.commute_routes
  FOR DELETE
  TO authenticated
  USING (public.cm_can_delete_paused_commute(id));
