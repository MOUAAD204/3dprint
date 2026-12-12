-- Public catalog access for the browser client
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.public_products_view TO anon, authenticated;

-- Customer-owned profile and address access
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE favorites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can read own profile" ON profiles;
CREATE POLICY "Customers can read own profile" ON profiles
  FOR SELECT USING (id = auth.uid());

DROP POLICY IF EXISTS "Customers can update own profile" ON profiles;
CREATE POLICY "Customers can update own profile" ON profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "Customers manage own addresses" ON addresses;
CREATE POLICY "Customers manage own addresses" ON addresses
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Customers manage own favorites" ON favorites;
CREATE POLICY "Customers manage own favorites" ON favorites
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
