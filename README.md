# Print3D

Print3D is an Arabic-first, mobile-friendly storefront for made-to-order FDM 3D-printed products in Morocco. It includes a 100-product catalog, French and English interface options, cash-on-delivery checkout, customer order confirmation and tracking, custom-print requests, customer accounts, and a protected owner interface backed by Supabase.

## Local development

```sh
npm ci
```

Copy `.env.example` to `.env.local`, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then run:

```sh
npm run dev
```

Without Supabase keys, the bundled catalog is available in read-only mode; accounts, checkout, tracking, quotes, and admin operations stay disabled.

## Supabase setup

1. In the Supabase SQL Editor, run `supabase/migrations/001_initial_schema.sql`, `supabase/migrations/002_auth_profiles.sql`, `supabase/migrations/002_public_api_access.sql`, `supabase/migrations/003_storefront_commerce.sql`, and `supabase/migrations/004_atomic_order_confirmation.sql`, in that order. If the earlier migrations are already applied, run only `004_atomic_order_confirmation.sql`.
2. Run `python scripts/generate_storefront_seed.py`, then run `supabase/seed_storefront.sql` in the SQL Editor. The seed contains the 100 products and configurable Morocco shipping zones.
3. Add a GitHub Actions repository secret named `SUPABASE_ACCESS_TOKEN` using a Supabase personal access token. The workflow deploys `create-order` on pushes to `main` when its source changes; you can also run it manually from Actions. Do not send or commit this token. The Edge Function itself must have the project's `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` configured in Supabase Function Secrets; never put the service-role key in frontend code or GitHub Actions.

4. Configure email and/or SMS authentication in Supabase. Register the owner account, then promote that account's profile to the `admin` role in the SQL Editor:

   ```sql
   UPDATE public.profiles
   SET role_id = (SELECT id FROM public.roles WHERE name = 'admin')
   WHERE id = 'YOUR_AUTH_USER_UUID';
   ```

   Replace the placeholder with the UUID shown for the owner in Authentication → Users. Customer sign-up cannot grant itself admin rights.
   The owner signs in at `/admin`; `/admin/orders` opens the order-confirmation workspace. Customers can look up an order at `/track` using its order number and phone number.
5. Add repository Actions secrets `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under Settings → Secrets and variables → Actions. These are the public client URL and anon/publishable key only.

## GitHub Pages

The workflow in `.github/workflows/deploy-pages.yml` builds and deploys `web-dist` on pushes to `main`. In repository Settings → Pages, choose **GitHub Actions** as the build and deployment source. The Vite build uses `/3dprint/` as the project-site base and includes a 404 fallback for client-side routes.

The expected Pages URL is <https://mouaad204.github.io/3dprint/>. GitHub Pages must be enabled for the repository before the Actions deployment can publish. Pages can host the read-only bundled catalog without Supabase; checkout and account features need the Supabase setup above.

## Catalog and pricing

`data/Print3D_catalog_100.csv` is the 100-product source. Run `python scripts/generate_storefront_seed.py` to regenerate the bundled fallback and `supabase/seed_storefront.sql`. The price calculator applies material cost, 15% waste, machine time, labor, packaging, a 55% target margin, upward rounding to 5 MAD, and a 45-MAD minimum. Internal costs are reserved for the admin interface and are excluded from the public product view.
