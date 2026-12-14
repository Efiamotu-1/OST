# Our Small Thing

Two daily games for two people: **Yarn Am** and **Our Gist**.

In Yarn Am you guess the word missing from a sentence (English or Pidgin), with four tries and a new clue after each miss. Play as many rounds as you like. You can write puzzles for your person, with a private note that opens only if they solve it. If nobody has sent one, the app uses its own words, from `supabase/seed.sql` and the fourth migration. **Both files show answers.** Our Gist stays one question a day. A new day starts at midnight Africa/Lagos.

> **Keep the GitHub repository private.** `supabase/seed.sql` lists every answer.

## 1. Create the Supabase project

1. Create a project at [supabase.com](https://supabase.com/dashboard). Note the project ref (the ID in its URL) and the database password.
2. Check the words in `supabase/seed.sql`, especially those marked `UNSURE`. Edit them before the next step.
3. From this folder:

```sh
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase db push --include-seed
```

To change a word later, use the dashboard's SQL editor. To add one:

```sql
insert into private.words (word, meaning, example) values ('ABCDE', 'Meaning.', 'Example.');
```

## How players are recognised

There is no sign-in, so there is nothing to set up in Supabase Authentication. Each browser makes a random secret, keeps it, and the player types a nickname. The database stores only a hash of the secret.

- Clearing site data, using private browsing or changing phone starts a new player, and the old streak, history and pairing can't be recovered.
- A link opened inside WhatsApp may use a different browser. Open the app in Safari or Chrome and keep using that one.
- Anyone who has your app's address can start a player of their own. They can't see your answers or join a full pair.

## 2. Run it on your machine

```sh
cp .env.example .env   # fill in from Project Settings → API
npm install
npm run dev
```

## 3. Push to GitHub and deploy on Vercel

```sh
git init && git add . && git commit -m "Our Small Thing"
gh repo create our-small-thing --private --source=. --push
```

In Vercel: **Add New → Project**, import the repository (it detects Vite), add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables, and deploy.

Only use the anon / publishable key. Never put the `service_role` or secret key in the app or in Vercel.

## 4. Check before you share it

Open the app in a normal window and a private window:

- [ ] Each can enter a nickname and reach the home screen.
- [ ] One creates an invite code and the other joins.
- [ ] After only the first answers, the second sees that they answered but not what they said.
- [ ] After both answer, both see everything.
- [ ] One sends a Yarn Am puzzle; the other gets it, and the note appears only after solving it. Sharing works on your phone.

Then delete your test data in the SQL editor, **before your person joins**:

```sql
delete from public.pairs;
delete from public.profiles;
```

That removes every player, so your own browser asks for your nickname again.

## Tests

```sh
npm test
```

The database tests apply the real migrations to an in-process Postgres (PGlite), with Supabase's roles and request headers faked. They cover scoring, hidden answers, streaks, the Lagos day boundary, pairing and the reveal rule. They don't cover a hosted project, which is what step 4 is for.
