import { createApp } from "vue";
import { createPinia } from "pinia";
import "./styles/main.css";
import "./plugins/dayjs";
import App from "./App.vue";
import { i18n } from "./plugins/i18n";
import { router } from "./router";
import { stagger } from "./directives/stagger";
import { media } from "./directives/media";
import { installBackButton } from "./services/backButton";
import { registerServiceWorker } from "./services/pwa";
import { initPushDeepLink } from "./services/push";

const app = createApp(App).use(createPinia()).use(i18n).use(router);
app.directive("stagger", stagger);
app.directive("media", media);
installBackButton(router);
app.mount("#app");
registerServiceWorker();
// Bind the notification-tap listener immediately so a cold start launched from
// a push tap is not missed while the app boots and the user signs in.
void initPushDeepLink();
