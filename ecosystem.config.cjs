module.exports = {
  apps: [
    {
      name: 'thulasi-billing-api',
      cwd: './server',
      script: 'dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'production',
        PORT: 5037,
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 5037,
      },
    },
  ],
};
