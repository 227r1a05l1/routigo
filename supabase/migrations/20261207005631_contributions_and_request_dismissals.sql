ALTER TABLE public.commute_routes
  ADD COLUMN IF NOT EXISTS contribution_per_passenger numeric(12, 2);

ALTER TABLE public.ride_requests
  ADD COLUMN IF NOT EXISTS accepted_contribution_per_passenger numeric(12, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'commute_routes_contribution_nonnegative'
      AND conrelid = 'public.commute_routes'::regclass
  ) THEN
    ALTER TABLE public.commute_routes
      ADD CONSTRAINT commute_routes_contribution_nonnegative
      CHECK (
        contribution_per_passenger IS NULL
        OR contribution_per_passenger >= 0
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ride_requests_accepted_contribution_nonnegative'
      AND conrelid = 'public.ride_requests'::regclass
  ) THEN
    ALTER TABLE public.ride_requests
      ADD CONSTRAINT ride_requests_accepted_contribution_nonnegative
      CHECK (
        accepted_contribution_per_passenger IS NULL
        OR accepted_contribution_per_passenger >= 0
      );
  END IF;
END;
$$;

GRANT SELECT (contribution_per_passenger)
  ON TABLE public.commute_routes
  TO authenticated;
GRANT INSERT (contribution_per_passenger)
  ON TABLE public.commute_routes
  TO authenticated;
GRANT SELECT (accepted_contribution_per_passenger)
  ON TABLE public.ride_requests
  TO authenticated;

CREATE OR REPLACE FUNCTION public.require_commute_contribution()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
    IF NEW.contribution_per_passenger IS NULL THEN
        RAISE EXCEPTION 'A contribution per passenger is required for new commutes.'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.contribution_per_passenger < 0 THEN
        RAISE EXCEPTION 'The contribution per passenger cannot be negative.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.require_commute_contribution()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS commute_routes_require_contribution
  ON public.commute_routes;

CREATE TRIGGER commute_routes_require_contribution
  BEFORE INSERT OR UPDATE OF contribution_per_passenger
  ON public.commute_routes
  FOR EACH ROW
  EXECUTE FUNCTION public.require_commute_contribution();

DROP POLICY IF EXISTS commute_routes_delete_own
  ON public.commute_routes;

CREATE POLICY commute_routes_delete_own
  ON public.commute_routes
  FOR DELETE
  TO authenticated
  USING (
    driver_id = (SELECT auth.uid())
    AND is_active IS FALSE
    AND NOT EXISTS (
      SELECT 1
      FROM public.ride_requests AS request
      WHERE request.route_id = commute_routes.id
    )
  );

CREATE TABLE IF NOT EXISTS public.ride_request_dismissals (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ride_request_id uuid NOT NULL
    REFERENCES public.ride_requests(id) ON DELETE CASCADE,
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ride_request_id)
);

ALTER TABLE public.ride_request_dismissals
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ride_request_dismissals
  FROM PUBLIC, anon, authenticated;
GRANT SELECT (user_id, ride_request_id)
  ON TABLE public.ride_request_dismissals
  TO authenticated;

DROP POLICY IF EXISTS ride_request_dismissals_select_own
  ON public.ride_request_dismissals;

CREATE POLICY ride_request_dismissals_select_own
  ON public.ride_request_dismissals
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.dismiss_ride_request(p_request_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    requesting_user_id uuid := auth.uid();
    request_row public.ride_requests%ROWTYPE;
    route_driver_id uuid;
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

    IF request_row.status NOT IN ('rejected', 'cancelled') THEN
        RAISE EXCEPTION 'Only rejected or cancelled requests can be removed from a list.'
            USING ERRCODE = '55000';
    END IF;

    IF request_row.passenger_id IS DISTINCT FROM requesting_user_id THEN
        SELECT route.driver_id
        INTO route_driver_id
        FROM public.commute_routes AS route
        WHERE route.id = request_row.route_id;

        IF route_driver_id IS DISTINCT FROM requesting_user_id THEN
            RAISE EXCEPTION 'Only the passenger or route driver can remove this request from their own list.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    INSERT INTO public.ride_request_dismissals (user_id, ride_request_id)
    VALUES (requesting_user_id, request_row.id)
    ON CONFLICT (user_id, ride_request_id) DO NOTHING;

    RETURN request_row.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.dismiss_ride_request(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dismiss_ride_request(uuid)
  TO authenticated;
