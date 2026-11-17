-- Contact & help: a tap-only help chat built from questions and answers the BiteChez team writes in Admin,
-- and queries a restaurant raises from that chat, which the team answers from Admin › Contact.

-- One row per option the owner can tap. Tapping shows the answer and then the child options.
-- A row with raise = true offers "Send this to the BiteChez team" after its answer.
CREATE TABLE support_qa (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id  uuid REFERENCES support_qa(id) ON DELETE CASCADE,
  label      text NOT NULL,               -- what the owner taps, like "My printer is not printing"
  answer     text NOT NULL DEFAULT '',    -- what the help chat says back
  icon       text NOT NULL DEFAULT '',    -- a short emoji for top-level topics
  raise      boolean NOT NULL DEFAULT true,
  sort       integer NOT NULL DEFAULT 0,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_qa_parent_idx ON support_qa(parent_id, sort);

-- A query raised by a restaurant: the topic it came from, and the conversation with the team.
CREATE TABLE support_queries (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  qa_id         uuid REFERENCES support_qa(id) ON DELETE SET NULL,
  topic         text NOT NULL,
  path          jsonb NOT NULL DEFAULT '[]',   -- labels tapped to get here
  status        text NOT NULL DEFAULT 'open',  -- open, answered, closed
  user_unread   integer NOT NULL DEFAULT 0,
  admin_unread  integer NOT NULL DEFAULT 1,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_queries_restaurant_idx ON support_queries(restaurant_id, updated_at DESC);
CREATE INDEX support_queries_status_idx ON support_queries(status, updated_at DESC);

CREATE TABLE support_messages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  query_id   uuid NOT NULL REFERENCES support_queries(id) ON DELETE CASCADE,
  author     text NOT NULL,          -- user, admin, bot
  author_id  uuid,
  name       text NOT NULL DEFAULT '',
  text       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()  -- keeps order inside one transaction
);
CREATE INDEX support_messages_query_idx ON support_messages(query_id, created_at);

-- Starter questions and answers. The team can edit, hide or delete any of them in Admin › Contact.
DO $$
DECLARE t uuid;
BEGIN
  INSERT INTO support_qa (label, answer, icon, raise, sort) VALUES ('Billing and orders', 'Sure, what do you need help with in billing?', '🧾', false, 1) RETURNING id INTO t;
  INSERT INTO support_qa (parent_id, label, answer, sort) VALUES
    (t, 'How do I cancel or void an item?', 'Open Orders, tap the order, then tap the item and choose Void. Cancelling a whole order is under More actions. Both ask for a reason, and a manager PIN if your staff role needs approval.', 1),
    (t, 'How do I split or settle a bill?', 'On the POS tap Pay (F10). Choose Cash, UPI, Card or Split, enter the amounts and tap Settle. Open bills can also be settled later from Orders › Live.', 2),
    (t, 'A bill shows the wrong tax', 'Tax comes from each item. Check the GST rate on the item in Item menu and the tax setup in Settings. New bills use the fixed rate right away.', 3),
    (t, 'My bills are not syncing to the cloud', 'Billing keeps working offline. Check that the counter has internet, then check the cloud sign in the top bar. Waiting bills send by themselves once the internet is back. If they do not, send this to us.', 4);

  INSERT INTO support_qa (label, answer, icon, raise, sort) VALUES ('Printers', 'Printers can be fussy. Which one is the problem?', '🖨️', false, 2) RETURNING id INTO t;
  INSERT INTO support_qa (parent_id, label, answer, sort) VALUES
    (t, 'My printer is not printing', 'Check that it is on, has paper and is connected. Then open More tools › Printers (Alt+P), pick the printer and tap Test print. On the desktop app, choose the right COM or USB port.', 1),
    (t, 'KOT goes to the wrong printer', 'In More tools › Printers, open the kitchen printer and choose which categories it prints. Items from other categories go to the other kitchen printers.', 2),
    (t, 'The bill print is cut off or too wide', 'Pick the paper width (58 mm or 80 mm) in the printer settings and print a test page. The bill template is under Printers › Bill design.', 3);

  INSERT INTO support_qa (label, answer, icon, raise, sort) VALUES ('WhatsApp', 'What is happening with WhatsApp?', '💬', false, 3) RETURNING id INTO t;
  INSERT INTO support_qa (parent_id, label, answer, sort) VALUES
    (t, 'How do I connect WhatsApp?', 'Open WhatsApp from the menu, tap Connect and scan the QR code with WhatsApp on your phone (Linked devices › Link a device). Keep the phone online.', 1),
    (t, 'Messages are not being sent', 'Check that WhatsApp shows Connected and that your plan still has messages left this month. If the phone was logged out, connect again with the QR code.', 2),
    (t, 'I need more WhatsApp messages', 'Each plan has a monthly message limit. Upgrade your plan from Subscription, or send this to us and we can help.', 3);

  INSERT INTO support_qa (label, answer, icon, raise, sort) VALUES ('Plans and payments', 'Happy to help with your plan.', '💳', false, 4) RETURNING id INTO t;
  INSERT INTO support_qa (parent_id, label, answer, sort) VALUES
    (t, 'What plans are there?', 'Starter ₹599, Growth ₹1,199 and Pro ₹1,999 per month, plus GST, each with a 14-day free trial. You can compare them in Subscription.', 1),
    (t, 'I paid but my plan is not active', 'Payments usually show within a few minutes. Open Subscription and pull to refresh. If it still shows unpaid, send this to us and we will check it with the payment gateway.', 2),
    (t, 'I need a GST invoice', 'Paid invoices are listed in Subscription. Add your GSTIN in Settings so it shows on the invoice. If you need an older one, send this to us.', 3);

  INSERT INTO support_qa (label, answer, icon, raise, sort) VALUES ('Account and staff', 'What do you want to change?', '👥', false, 5) RETURNING id INTO t;
  INSERT INTO support_qa (parent_id, label, answer, sort) VALUES
    (t, 'Add a staff member or change a PIN', 'Open More tools › Staff & Roles, add the person with a role and a 4-digit PIN. Each person signs in to the counter with their own PIN.', 1),
    (t, 'I forgot my password', 'On the sign-in screen tap Forgot password and use the OTP sent to your mobile. Staff PINs can be reset by the owner in Staff.', 2),
    (t, 'Add a new outlet', 'Owners can add outlets from Outlets. Each outlet gets its own menu, tables and printers, and you can switch between them from the top bar.', 3);

  INSERT INTO support_qa (label, answer, icon, raise, sort) VALUES ('Desktop and Android app', 'Which app?', '📲', false, 6) RETURNING id INTO t;
  INSERT INTO support_qa (parent_id, label, answer, sort) VALUES
    (t, 'Where do I download the app?', 'The latest Windows and Android download links are shown at the top of this page under Downloads.', 1),
    (t, 'How do I update the desktop app?', 'The desktop app updates itself when a new version is out. You can also download the latest installer from the Downloads links on this page.', 2);

  INSERT INTO support_qa (label, answer, icon, raise, sort) VALUES ('Something else', 'No problem. Send this to the BiteChez team and we will reply here, usually within a few hours.', '🙋', true, 7);
END $$;
