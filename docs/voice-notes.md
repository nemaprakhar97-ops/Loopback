# Voice notes and people search

A candidate says how an interview went. Loopback fills in the tracker form, asks which LinkedIn profile belongs to each person they named, and saves only after they check it.

## How it works

1. The browser records up to 5 minutes (or reads a saved voice note), converts it to 16 kHz mono WAV and cuts it into parts of under a minute at quiet moments (`lib/wav.ts`).
2. `POST /api/voice/transcribe` turns each part into text with Workers AI (`whisper-large-v3-turbo`). It detects the language, so Hindi and mixed speech are accepted.
3. `POST /api/voice/extract` turns the text into fields with Workers AI (`llama-3.3-70b-instruct-fp8-fast`). `cleanDetails` in `lib/voice.ts` then checks every value: choices must be on Loopback's lists, dates must be real, and a person's name must have been said.
4. `POST /api/people` looks each name up and returns up to five LinkedIn profiles.
5. The form opens filled in. The words go to the entry's private notes. Audio is never stored.

Star ratings are filled only when the candidate gives a score or a clear verdict on that person.

## Cost

| Service      | Free allowance                      | Loopback's limits per day                                       |
| ------------ | ----------------------------------- | --------------------------------------------------------------- |
| Workers AI   | 10,000 neurons a day, then it stops | 15 audio parts (up to about a minute each) and 8 notes a person |
| Brave Search | $5 credit a month, then it charges  | 10 searches a person, 30 for everyone                           |

A two-minute note should use roughly 300 to 400 neurons, so the free plan covers around 25 to 30 notes a day across all users. This is an estimate from [Cloudflare's price list](https://developers.cloudflare.com/workers-ai/platform/pricing/), not a measurement. On the free plan Cloudflare refuses further calls instead of charging, and Loopback says when the allowance resets (5:30 AM India time).

## LinkedIn

LinkedIn's [API terms](https://developer.linkedin.com/legal/api-terms-of-use) forbid scraping, and no open LinkedIn API finds people by name. So Loopback never contacts LinkedIn. It searches the web for `site:linkedin.com/in <name> <company>` through [Brave Search](https://api-dashboard.search.brave.com/documentation/pricing), and keeps only the profile link the candidate picks. Brave's terms forbid storing its results.

The same search runs in the interview form and the "how did it go?" pop-up, about a second after a full name is typed (`components/loopback/profile-finder.tsx`). A single result that matches the full name and mentions the company is filled in; anything less certain is offered as a choice.

Without a key, each person shows a "Search on LinkedIn" button (LinkedIn's own search, in the candidate's own account) and a box to paste the link.

## Turning on profile suggestions

1. Create an account at <https://api-dashboard.search.brave.com> and choose the Search plan. It asks for a card and gives $5 of credit every month.
2. Set the usage limit to $5 so it can never charge.
3. Create an API key and add it to the GitHub repository as the secret `BRAVE_SEARCH_KEY` (Settings, Secrets and variables, Actions).
4. Run the "Deploy to Cloudflare" workflow.

## Local development

`npm run dev` and `npm run preview` work without Workers AI, but voice notes return an error. To use the real models in `npm run dev`, run `npx wrangler login` and start it with `LOOPBACK_REMOTE_AI=1`. That uses the live daily allowance.
