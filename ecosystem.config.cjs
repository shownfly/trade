module.exports = {
  apps: [
    {
      name: "bsc-meme-alert-bot",
      script: "src/index.js",
      interpreter: "node",
      time: true,
      max_memory_restart: "300M",
      env: {
        NODE_ENV: "production"
      }
    }
  ]
};
