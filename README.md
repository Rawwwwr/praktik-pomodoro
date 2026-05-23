# Interval Focus

Static pomodoro timer with a task manager and access-code authorization.

## Local Preview

For the full authorization flow, use Vercel locally because access codes are checked by `/api/verify-code`.

```bash
vercel dev
```

Create `.env.local` from `.env.example` and set:

```bash
ACCESS_CODES=INT-8U2V-Q8C4,INT-A26B-SZE9
```

You can paste all codes from `access-codes.private.txt`. That file is ignored by git.

## Deploy To Vercel

1. Push the project to GitHub.
2. Import the GitHub repo in Vercel.
3. Use the default static project settings:
   - Build Command: empty
   - Output Directory: `.`
4. Add an environment variable in Vercel:
   - Name: `ACCESS_CODES`
   - Value: comma-separated access codes from `access-codes.private.txt`
5. Deploy.

## Access Codes

Access codes are not stored in frontend JavaScript. The browser sends the entered code to `/api/verify-code`, and the Vercel Function checks it against `process.env.ACCESS_CODES`.

After a valid code is entered once, the browser stores authorization in `localStorage`.
