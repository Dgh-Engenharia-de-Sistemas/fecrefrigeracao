CREATE TABLE IF NOT EXISTS services (
  id text PRIMARY KEY,
  category text NOT NULL,
  name text NOT NULL,
  price numeric(10,2) NOT NULL CHECK (price >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS service_requests (
  id text PRIMARY KEY,
  category text NOT NULL,
  service text NOT NULL,
  service_id text,
  estimate numeric(10,2) NOT NULL CHECK (estimate >= 0),
  customer text NOT NULL,
  phone text NOT NULL,
  brand text NOT NULL DEFAULT '',
  model text NOT NULL DEFAULT '',
  service_date date NOT NULL,
  period text NOT NULL,
  address text NOT NULL,
  problem text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Agendamento solicitado',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_requests_created_at_idx ON service_requests (created_at DESC);
CREATE INDEX IF NOT EXISTS service_requests_date_idx ON service_requests (service_date, period);

CREATE TABLE IF NOT EXISTS admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
