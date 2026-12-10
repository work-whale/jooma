-- ── "Moved to Free" email for a failed card payment ─────────────────────────
-- Sent by hand from Admin, Payments & invoices ("Email teacher") when the
-- payment failed and the plan has already ended. The row makes it show in
-- Admin, Emails & templates, where the subject and body can be edited and the
-- email paused. Wording approved by the owner on 2026-12-10.
--
-- Insert only if missing, so a re-run keeps an admin's edits.

insert into email_templates (key, name, trigger_description, subject, live, sort)
select 'payment_failed_plan_ended', 'Payment failed, moved to Free',
       'Sent by an admin from Payments & invoices when a card payment failed and the plan has already ended. Says the account is on Free, nothing is owed, and links to the plans page.',
       'Your payment didn''t go through', true, 24
where not exists (select 1 from email_templates where key = 'payment_failed_plan_ended');
