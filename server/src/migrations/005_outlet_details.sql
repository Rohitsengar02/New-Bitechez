-- Outlet details the owner manages from More tools > Outlets (shown on that outlet's bills).
ALTER TABLE outlets ADD COLUMN IF NOT EXISTS address text NOT NULL DEFAULT '';
ALTER TABLE outlets ADD COLUMN IF NOT EXISTS phone text NOT NULL DEFAULT '';
ALTER TABLE outlets ADD COLUMN IF NOT EXISTS gstin text NOT NULL DEFAULT '';
