# Launching Penny Radar (free)

You'll set up three free accounts and paste in a few values. Plan on about an hour.
Nothing here costs money. Do the steps in order.

What you end up with:
- **pennyradar.netlify.app** (or similar): the public website. Anyone can open it, no sign-in.
- **Supabase**: saves finds, deals, flags, watch lists, names, and handles email sign-in.
- **GitHub**: holds the code and refreshes the penny list every hour.

---

## Step 1: GitHub (holds the code)

1. Go to **github.com** and sign up (free).
2. Click **+** (top right) → **New repository**.
   - Name: `pennyradar`
   - Choose **Public** (unlimited free hourly runs) or **Private** (also fine: about 2,000 free minutes a month, and the hourly job uses roughly 750).
   - Click **Create repository**.
3. Unzip `pennyradar.zip` on your computer.
4. On the new repository page, click **uploading an existing file**. Drag in these from the unzipped folder: the `site`, `scripts` and `supabase` folders, and the files `netlify.toml`, `LAUNCH.md`, `README.md`. Click **Commit changes**.
5. **The hourly job file is in a hidden folder**, so add it by hand:
   - Click **Add file** → **Create new file**.
   - In the name box type exactly: `.github/workflows/penny-list.yml`
   - Open `penny-list.yml` from the unzipped folder (it's in `.github/workflows/`; on a Mac press **Cmd+Shift+.** in Finder to show hidden folders), copy everything, and paste it in.
   - Click **Commit changes**.

## Step 2: Supabase (the database and sign-in)

1. Go to **supabase.com** → **Start your project** → sign up (you can use your GitHub account).
2. **New project**. Name: `pennyradar`. Make up a strong database password and save it somewhere. Region: **East US**. Plan: **Free**. Click **Create**. Wait a minute or two.
3. Left menu → **SQL Editor** → **New query**. Open `supabase/schema.sql`, copy all of it, paste, click **Run**. You should see "Success".
4. **New query** again. Paste all of `supabase/seed.sql` (the 15 checked deals), click **Run**.
5. Left menu → **Project Settings** (gear) → **API**. Keep this page open. You need three things from it:
   - **Project URL** (like `https://abcd1234.supabase.co`)
   - **anon public** key
   - **service_role** key. **Keep this one secret.** It can change anything in your database. Never put it in the website files.

## Step 3: Connect the website to Supabase

1. In GitHub, open `site/config.js` → click the ✏️ pencil to edit.
2. Replace `YOUR_SUPABASE_URL` with your **Project URL** and `YOUR_SUPABASE_ANON_KEY` with the **anon public** key. Keep the quotes.
3. Click **Commit changes**.

## Step 4: Turn on the hourly penny list

1. In GitHub, open your repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
   - Name `SUPABASE_URL`, value: your Project URL. **Add secret**.
   - Name `SUPABASE_SERVICE_ROLE_KEY`, value: the **service_role** key. **Add secret**.
2. Click the **Actions** tab. If asked, click **I understand my workflows, go ahead and enable them**.
3. Click **Refresh penny list** → **Run workflow** → **Run workflow**.
4. After a minute it should show a green ✓. Click it to see "saved ### items". From now on it runs by itself every hour.

## Step 5: Netlify (puts the website online)

1. Go to **netlify.com** → sign up **with GitHub**.
2. **Add new site** → **Import an existing project** → **GitHub** → pick `pennyradar`.
3. Leave the settings as they are (the `netlify.toml` file already tells Netlify the site is in the `site` folder). Click **Deploy**.
4. When it's done: **Site configuration** → **Change site name** → type `pennyradar` (or another name if it's taken). Your address is now **https://pennyradar.netlify.app**.
5. From now on, every change you commit on GitHub goes live automatically in about a minute.

## Step 6: Let sign-in emails link back to your site

1. Supabase → **Authentication** → **URL Configuration**.
2. **Site URL**: `https://pennyradar.netlify.app` (your address from Step 5).
3. **Redirect URLs** → **Add URL**: the same address. **Save**.

## Step 7: Make yourself the admin

1. Open your site, tap **Sign in**, enter your email, and tap the link in the email. Pick a leaderboard name.
2. Supabase → **SQL Editor** → **New query**, paste this with **your** email, and **Run**:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```
3. Reload the site. You can now delete any report, and you'll see the 🚩 Flagged reports box when people flag something.

## Step 8: Quick test

- The penny list loads with photos, and the countdown shows the next update.
- Pick your store with your ZIP code.
- Check a SKU, add a find, share a deal, flag a report from a second account.
- On a phone: the 📸 button reads a price tag. The first scan takes a few seconds to load the reader.
- Deals tab shows the checked deals with meters and end dates.

---

## Good to know

- **Sign-in emails:** Supabase's built-in email sender only allows a few emails per hour. That's fine for testing. Before you announce the site, set up free custom email: make a free **Resend** account (resend.com), then in Supabase go to **Authentication** → **Emails** → **SMTP Settings** and follow their guide.
- **Supabase free plan** can pause a project that gets no use for about a week. The hourly job uses the database every hour, which should keep it awake. If it ever pauses, click **Restore** in Supabase.
- **The penny list still comes from PennyCentral.** You chose to keep it for now. Before charging money, get their OK or switch to your own users' finds.
- **Deals** are the 15 checked on Nov 29. Users can add more themselves. Ask Claude any time to check new deals and update them.
- **Product photos** for list items load from Home Depot's image site. Your 62 saved photos are in `site/thumbs`.
- **The old Claude version** still exists, and its hourly update still runs and uses your Claude plan. Once this site is live, ask Claude to turn that update off.

## Making changes later

Easiest: in claude.ai **Settings → Connectors**, connect **GitHub** and give Claude access to the `pennyradar` repository. Then just ask for changes, and Claude can commit them directly. They go live on Netlify automatically.
