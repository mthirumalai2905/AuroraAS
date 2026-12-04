# Forwards this PC's port 5432 to Postgres on the company VPS.
# Keep this window open while you run `npm run dev`.
ssh -N -L 5432:127.0.0.1:5432 morph@187.126.114.68
