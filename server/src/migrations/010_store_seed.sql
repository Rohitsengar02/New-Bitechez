-- Starter catalogue for the BiteChez supplies store: 4 categories and 10 products.
-- Runs only when the store has no products yet, so it never touches a catalogue the admin built.
DO $$
DECLARE pack uuid; paper uuid; clean uuid; kitchen uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM store_products) THEN RETURN; END IF;
  INSERT INTO store_categories (name, icon, sort) VALUES ('Packaging', 'box', 1) RETURNING id INTO pack;
  INSERT INTO store_categories (name, icon, sort) VALUES ('Printer paper', 'printer', 2) RETURNING id INTO paper;
  INSERT INTO store_categories (name, icon, sort) VALUES ('Cleaning', 'clean', 3) RETURNING id INTO clean;
  INSERT INTO store_categories (name, icon, sort) VALUES ('Kitchen', 'chef', 4) RETURNING id INTO kitchen;
  INSERT INTO store_products (category_id, name, description, unit, price, mrp, gst_pct, min_qty, max_qty, step, stock, featured, sort) VALUES
    (pack,    'Round food container 500 ml', 'Leak-proof black base with clear lid, microwave safe.', 'pack of 50', 349, 449, 18, 1, 40, 1, 500, true, 1),
    (pack,    'Round food container 750 ml', 'Leak-proof black base with clear lid, microwave safe.', 'pack of 50', 429, 549, 18, 1, 40, 1, 400, false, 2),
    (pack,    'Kraft paper carry bag (medium)', 'Strong brown paper bag with twisted handles.', 'pack of 100', 599, 749, 18, 1, 20, 1, 300, true, 3),
    (pack,    'Wooden cutlery set', 'Spoon, fork and napkin in a paper sleeve.', 'pack of 100', 399, 499, 18, 1, 30, 1, 250, false, 4),
    (paper,   'Thermal paper roll 79 mm', 'For 80 mm bill and KOT printers, 50 m long, BPA free.', 'box of 25 rolls', 899, 1150, 18, 1, 20, 1, 200, true, 5),
    (paper,   'Thermal paper roll 57 mm', 'For 2-inch handheld and card machines, 25 m long.', 'box of 50 rolls', 749, 950, 18, 1, 20, 1, 200, false, 6),
    (clean,   'Food-safe surface sanitiser 5 L', 'Alcohol-free, no rinse needed on prep tables.', 'can', 649, 799, 18, 1, 10, 1, 120, false, 7),
    (clean,   'Nitrile gloves (food grade)', 'Powder-free, blue, size M.', 'box of 100', 449, 599, 12, 1, 30, 1, 300, true, 8),
    (kitchen, 'Aluminium foil roll 72 m', 'Heavy-duty 18 micron foil for wrapping and baking.', 'roll', 529, 650, 18, 1, 20, 1, 150, false, 9),
    (kitchen, 'Disposable hair net caps', 'Non-woven, elastic edge, for kitchen hygiene.', 'pack of 100', 199, 299, 12, 1, 50, 1, 400, false, 10);
END $$;
