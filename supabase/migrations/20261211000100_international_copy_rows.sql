-- Jooma for teachers everywhere (11 December 2026). The hero eyebrow's
-- admin-editable copy block on both staging and production still says
-- "Built for the UK curriculum", and a published row wins over the code
-- default in app/lib/copy.ts. Only replaced while it still says the old thing,
-- so an edit made in /admin/copy in the meantime is kept.
update copy_blocks
   set value = 'Built for your curriculum, wherever you teach', updated_at = now()
 where key = 'home.hero.eyebrow'
   and value = 'Built for the UK curriculum';

-- The admin description of the quiet-month email: the month off now follows
-- where the ambassador teaches (app/lib/ambassador-country.ts holidayMonth()).
update email_templates
   set trigger_description = 'An ambassador on agreement 0.4 or later goes one full calendar month (not their summer holiday month: August, or January in the southern hemisphere) with no new subscriber. A heads-up only: nothing else happens.'
 where key = 'ambassador_quiet_month'
   and trigger_description = 'An ambassador on agreement 0.4 or later goes one full calendar month (not August) with no new subscriber. A heads-up only: nothing else happens.';
