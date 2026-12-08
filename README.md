# myBluenest

A static frontend for SPCK/GitHub/Vercel with Supabase authentication, database-backed accounts, and private messaging.

## Important
This project cannot work as a multi-user website until connected to a Supabase project. A static website cannot securely store shared user accounts and cross-device chats by itself. You must configure the backend once; after that, refreshes and redeployments will not erase accounts or messages.

## Setup (one-time)
1. Create a project at https://supabase.com.
2. In Supabase SQL Editor, run all of `supabase/schema.sql`.
3. Open Project Settings -> API. Copy the Project URL and anon/publishable key into `config.js`.
4. In Authentication settings, set your site's URL and redirect URL (your Vercel domain). Enable email/password sign-in and email confirmations as desired.
5. In Database -> Publications, enable Realtime for `public.messages`.
6. Open myBluenest in your browser and create your admin account using `ruelareja1219@gmail.com`.
7. In Supabase SQL Editor, run:
   `update public.profiles set role='admin' where lower(email)='ruelareja1219@gmail.com';`
8. Deploy the folder to GitHub and import the repository into Vercel. No build command is needed; output directory is the project root.

## Login
The login field accepts username or email. The admin uses the same login form; choose the Admin tab. Create the admin account first as a normal account, then assign its role using the SQL command above. Set a strong account password in the signup form. The earlier PIN `141103` is not used as a browser-side secret because that would be insecure.

## Chat logout behavior
Each message has a separate visibility flag for its sender and recipient. On logout, the current account's visible copies are cleared while the other participant's copy remains. Refresh does not run the logout cleanup. This implements per-account deletion, not deletion of the shared message row.

## Security notes / current scope
- Row Level Security protects message reads and writes.
- Passwords are managed by Supabase Auth and are never displayed in the admin table.
- Admin can view profiles and delete non-admin accounts through a database function; the Auth account and related data are deleted together.
- For production, add server-side admin deletion (Supabase Edge Function) and consider rate limiting and username/email enumeration protections.


## Login screen
The login screen uses only the requested Username and Password fields. The User/Admin tabs switch the login mode. The Admin tab requires a database account whose profile role is `admin`.

## Important SPCK preview note
The login button cannot authenticate until `config.js` contains a real Supabase Project URL and public anon/publishable key and the SQL setup has been run. Opening `index.html` before configuring Supabase will show a setup message instead of silently doing nothing. Use the Vercel HTTPS URL or a local web preview after configuration; do not use a Supabase service-role key in frontend files.
