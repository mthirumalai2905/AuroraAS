// pm2 process file for Aurora on the VPS.
// Start:  cd /opt/aurora/app && pm2 start deploy/ecosystem.config.cjs && pm2 save
// Env vars are read by Next.js from /opt/aurora/app/.env.local (chmod 600, outside any web root).
module.exports = {
  apps: [
    {
      name: "aurora",
      cwd: "/opt/aurora/app",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000 -H 127.0.0.1",
      env: { NODE_ENV: "production" },
      instances: 1,
      autorestart: true,
      max_memory_restart: "1G",
      out_file: "/opt/aurora/logs/app.out.log",
      error_file: "/opt/aurora/logs/app.err.log",
      time: true,
    },
  ],
};
