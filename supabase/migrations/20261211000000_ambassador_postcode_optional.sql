-- Ambassadors outside the UK (11 December 2026).
--
-- Some countries have no postcodes (the United Arab Emirates, Hong Kong and
-- others), so the postcode on an ambassador application may now be empty.
-- The app still requires one for an address in the UK, Jersey, Guernsey or
-- the Isle of Man (app/lib/ambassador-country.ts ukAddress()); the database
-- only keeps the upper bound. Not null stays: an empty postcode is ''.
--
-- submit_ambassador_application() and update_my_ambassador_details() store
-- upper(btrim(payload->>'postcode')) and need no change.

alter table public.ambassador_applications
  drop constraint if exists ambassador_applications_postcode_check;

alter table public.ambassador_applications
  add constraint ambassador_applications_postcode_check
  check (length(btrim(postcode)) <= 12);
