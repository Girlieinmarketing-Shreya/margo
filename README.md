# Margo

A weekly assistant for product marketing. Margo finds problems in your numbers and deadlines, suggests solutions, tracks the ones you choose, and checks whether they worked.

Interview portfolio project by Shreya Navlakha. Not affiliated with or endorsed by Blueprint Test Preparation. The sample data is made up.

```bash
npm install
npm run dev
```

`npm test` checks the logic. `npm run build` creates `dist/`, ready for any static host. Live answers need Vercel. `npm run build:single` creates one HTML file that works offline.

## Put it online

There are two ways. Both start by uploading everything in this folder to a GitHub repository.

### With live Claude answers (GitHub + Vercel)

GitHub Pages can only serve files, so it has nowhere safe to keep an API key. Vercel hosts the page from the same repository and keeps the key on its server, in `api/ask.js`.

1. In the [Claude Console](https://platform.claude.com), add a little credit, set a low monthly spend limit and create an API key.
2. In Vercel, choose Add New, then Project, and import the repository. Keep the suggested settings.
3. Under Environment Variables, add `ANTHROPIC_API_KEY` with your key as the value. Never put the key in a file or in GitHub.
4. Deploy. Open the Vercel link and ask a question. Claude's replies say "Written by Claude from your facts".

Anyone with the link can ask questions, and each one uses your credit. The function accepts 8 questions a minute per visitor and about 200 a day (change this with `DAILY_LIMIT`). Those limits are approximate, so rely on the Console spend limit as the real cap.

### Free, with built-in answers (GitHub Pages)

1. In the repository, open Settings, then Pages. Under "Deploy from a branch", choose `main` and `/docs`, then Save.
2. After a minute or two, the page is at `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.

Margo answers from its own rules: email drafts, subject lines, headlines, product comparisons, causes to check, channels and priorities. Rewriting with Claude and live competitor search need the Vercel setup.

To give the GitHub Pages address live answers too, first set up Vercel, then:

1. In `docs/margo-config.json`, put your Vercel address between the quotes: `"answers": "https://YOUR-PROJECT.vercel.app"`.
2. In Vercel, add the environment variable `ALLOWED_ORIGINS` with the value `https://YOUR-USERNAME.github.io`, then redeploy.

After changing the code, run `npm run pages` and upload the new `docs/index.html`.

## The week

1. Monday: load last week's spreadsheet. Margo ranks the problems and follows up on earlier actions.
2. During the week: start fixes, tick off campaign steps.
3. Win back students: see who left and where, edit and approve a drafted email for each, then follow them to enrollment.
4. Friday: edit and send the update, then file the week.

The spreadsheet needs a week or date, visitors, checkouts started, enrollments and revenue. Product, channel and device are optional.

## Win-back emails

The page never sends real email. With sample students, sending is simulated and replies are made up. With your own list, approved emails download as a CSV to import into your CRM. Margo holds back anyone without permission, anyone who left today, anyone whose exam has passed and anyone who has had all three emails in their set. Margo shows the clue and reasoning behind its guess at why each student stopped, and you can correct it. Each journey step, and each known reason for leaving, has its own three-email set with the thinking behind it. Those reasons are judgement, not test results. The time-saved figures are starting guesses to replace with your own.

## AI and data

Problems, rankings and solutions come from fixed, tested rules, so they work without AI. Where live answers are switched on, open questions go to Claude with the facts on the page, and competitor search uses the web and lists its sources. Without them, Margo gives a built-in answer and says so. Numbers in Claude's answers that aren't in your data are marked. There are no API keys in the code. Margo leaves student names and emails out of the facts and drafts it sends to Claude, but whatever you type in the ask bar is sent as written. Work, including any student list, is stored in the browser, with backup and restore.

## Limits

It shows what moved, not why. It doesn't connect to analytics, Asana or Jira directly: it reads a spreadsheet and creates files and text to paste. One person's work isn't shared with teammates. It doesn't adjust for exam dates or holidays.
