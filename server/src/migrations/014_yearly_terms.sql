-- Plans are sold for 12 months or more (12, 24, 36 or 48 months). The free trial is 5 days.
-- payments.months records how many months a payment buys; old monthly/yearly payments keep cycle.

ALTER TABLE payments ADD COLUMN IF NOT EXISTS months integer CHECK (months IS NULL OR months BETWEEN 1 AND 120);

UPDATE platform_settings SET value = '5' WHERE key = 'trialDays';

-- Term options and optional extra discount per term (in %), editable in Admin › Plans.
INSERT INTO platform_settings (key, value) VALUES ('planTerms', '{"months":[12,24,36,48],"discounts":{"12":0,"24":0,"36":0,"48":0}}')
ON CONFLICT (key) DO NOTHING;

UPDATE support_qa SET answer = 'Starter, Growth and Pro, each with a 5-day free trial. After the trial you buy at least 12 months (or 24, 36, 48 months). Compare plans and features in More tools › Subscription.'
WHERE label = 'What plans are there?';
