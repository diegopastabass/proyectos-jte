module.exports = {
  apps: [
    {
      // Revisar con `pm2 list` el nombre con que corre hoy en el servidor antes
      // de usar este archivo (si es otro, borrar el proceso anterior).
      name: 'api-villacarmen',
      script: 'dist/main.js',
      instances: 1,
      autorestart: true,
      watch: false,
      env: {
        NODE_ENV: 'production',
        PORT: 3030,
      },
    },
  ],
};
