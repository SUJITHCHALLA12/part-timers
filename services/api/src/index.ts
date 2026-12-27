import { createApp } from "./app";
import { loadConfig } from "./config";

const config = loadConfig();
const app = createApp(config);
app.listen(config.port, () => {
  console.log(JSON.stringify({ level: "info", msg: "api listening", port: config.port, env: config.nodeEnv }));
});
