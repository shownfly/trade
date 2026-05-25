export class TelegramNotifier {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
  }

  async send(text, { disableNotification = false } = {}) {
    if (this.config.dryRun) {
      this.logger.info("Telegram dry-run message", { text });
      return;
    }

    const url = `https://api.telegram.org/bot${this.config.telegram.token}/sendMessage`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: this.config.telegram.chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        disable_notification: disableNotification
      })
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.ok === false) {
      throw new Error(`Telegram sendMessage failed: HTTP ${response.status} ${JSON.stringify(payload)}`);
    }
  }
}

export function htmlEscape(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
