DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'commute_routes'
      AND column_name = 'contribution_per_passenger'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'ride_requests'
      AND column_name = 'accepted_contribution_per_passenger'
  ) THEN
    RAISE EXCEPTION
      'Apply the contributions and request dismissals migration before this migration.';
  END IF;
END;
$$;

ALTER TABLE public.ride_requests
  ADD COLUMN IF NOT EXISTS quoted_contribution_per_passenger numeric(12, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ride_requests_quoted_contribution_nonnegative'
      AND conrelid = 'public.ride_requests'::regclass
  ) THEN
    ALTER TABLE public.ride_requests
      ADD CONSTRAINT ride_requests_quoted_contribution_nonnegative
      CHECK (
        quoted_contribution_per_passenger IS NULL
        OR quoted_contribution_per_passenger >= 0
      );
  END IF;
END;
$$;

GRANT SELECT (quoted_contribution_per_passenger)
  ON TABLE public.ride_requests
  TO authenticated;
GRANT INSERT (quoted_contribution_per_passenger)
  ON TABLE public.ride_requests
  TO authenticated;

CREATE OR REPLACE FUNCTION public.set_ride_request_contribution_quote()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    route_contribution numeric(12, 2);
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.route_id IS DISTINCT FROM OLD.route_id THEN
            RAISE EXCEPTION 'The route for a ride request cannot be changed after submission.'
                USING ERRCODE = '42501';
        END IF;
        IF NEW.quoted_contribution_per_passenger
            IS DISTINCT FROM OLD.quoted_contribution_per_passenger THEN
            RAISE EXCEPTION 'The contribution quote cannot be changed after request submission.'
                USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    SELECT route.contribution_per_passenger
    INTO route_contribution
    FROM public.commute_routes AS route
    WHERE route.id = NEW.route_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Commute route not found.'
            USING ERRCODE = '23503';
    END IF;

    IF route_contribution IS NULL THEN
        RAISE EXCEPTION 'A ride request cannot be sent for a commute without a contribution.'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.quoted_contribution_per_passenger IS NULL THEN
        NEW.quoted_contribution_per_passenger := route_contribution;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_ride_request_contribution_quote()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS ride_requests_contribution_quote_snapshot
  ON public.ride_requests;

CREATE TRIGGER ride_requests_contribution_quote_snapshot
  BEFORE INSERT OR UPDATE OF route_id, quoted_contribution_per_passenger
  ON public.ride_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_ride_request_contribution_quote();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'ride_requests'
      AND policyname = 'ride_requests_insert_own'
      AND cmd = 'INSERT'
      AND permissive = 'PERMISSIVE'
      AND 'authenticated' = ANY(roles)
  ) THEN
    RAISE EXCEPTION
      'The existing permissive ride_requests_insert_own policy is required.';
  END IF;
END;
$$;

DROP POLICY IF EXISTS ride_requests_quoted_contribution_matches_route
  ON public.ride_requests;

CREATE POLICY ride_requests_quoted_contribution_matches_route
  ON public.ride_requests
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.commute_routes AS route
      WHERE route.id = ride_requests.route_id
      AND route.contribution_per_passenger IS NOT NULL
      AND route.contribution_per_passenger =
        ride_requests.quoted_contribution_per_passenger
    )
  );

CREATE OR REPLACE FUNCTION public.accept_ride_request(p_request_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    requesting_user_id uuid := auth.uid();
    request_row public.ride_requests%ROWTYPE;
    route_row public.commute_routes%ROWTYPE;
    vehicle_row public.vehicles%ROWTYPE;
BEGIN
    IF requesting_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.'
            USING ERRCODE = '28000';
    END IF;

    SELECT request.*
    INTO request_row
    FROM public.ride_requests AS request
    WHERE request.id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ride request not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF request_row.status <> 'pending' THEN
        RAISE EXCEPTION 'Only pending ride requests can be accepted.'
            USING ERRCODE = '55000';
    END IF;

    SELECT route.*
    INTO route_row
    FROM public.commute_routes AS route
    WHERE route.id = request_row.route_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Commute route not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF route_row.driver_id <> requesting_user_id THEN
        RAISE EXCEPTION 'Only the route driver can accept this request.'
            USING ERRCODE = '42501';
    END IF;

    IF request_row.passenger_id = requesting_user_id THEN
        RAISE EXCEPTION 'You cannot accept your own ride request.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT route_row.is_active THEN
        RAISE EXCEPTION 'This commute route is not active.'
            USING ERRCODE = '55000';
    END IF;

    IF route_row.available_seats < request_row.requested_seats THEN
        RAISE EXCEPTION 'There are not enough available seats.'
            USING ERRCODE = '23514';
    END IF;

    SELECT vehicle.*
    INTO vehicle_row
    FROM public.vehicles AS vehicle
    WHERE vehicle.id = route_row.vehicle_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Route vehicle not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF route_row.available_seats > vehicle_row.total_seats THEN
        RAISE EXCEPTION 'Route seat count exceeds vehicle capacity.'
            USING ERRCODE = '23514';
    END IF;

    UPDATE public.commute_routes
    SET available_seats = available_seats - request_row.requested_seats
    WHERE id = route_row.id;

    UPDATE public.ride_requests
    SET status = 'accepted',
        accepted_vehicle_id = vehicle_row.id,
        accepted_vehicle_registration_number = vehicle_row.registration_number,
        accepted_contribution_per_passenger =
          request_row.quoted_contribution_per_passenger
    WHERE id = request_row.id
      AND status = 'pending';

    RETURN request_row.id;
END;
$function$;

DO $$
BEGIN
  IF NOT has_function_privilege(
    'authenticated',
    'public.accept_ride_request(uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION
      'Authenticated EXECUTE permission for accept_ride_request must be retained.';
  END IF;
END;
$$;
