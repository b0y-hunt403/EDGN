import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as net from "node:net";
import * as tls from "node:tls";
import { logStructured } from "../common/request-logger.middleware";

export interface EmailDispatchResult {
  delivered: boolean;
  mode: "SMTP" | "NOT_CONFIGURED";
  message: string;
}

@Injectable()
export class MailDeliveryService {
  constructor(private readonly config: ConfigService) {}

  isSmtpConfigured(): boolean {
    return Boolean(this.config.get<string>("SMTP_HOST")?.trim());
  }

  async sendTransactionalEmail(input: {
    to: string;
    subject: string;
    textBody: string;
    correlationId?: string;
  }): Promise<EmailDispatchResult> {
    const host = this.config.get<string>("SMTP_HOST")?.trim();
    const port = Number(this.config.get<string>("SMTP_PORT") ?? 587);
    const from = this.config.get<string>("SMTP_FROM")?.trim() || "no-reply@ngelp.local";

    if (!host) {
      logStructured("info", "email_delivery_not_configured", {
        to: input.to,
        subject: input.subject,
        correlationId: input.correlationId ?? null,
      });
      return {
        delivered: false,
        mode: "NOT_CONFIGURED",
        message: "SMTP delivery provider is not configured; token persisted securely for administrator/sandbox retrieval.",
      };
    }

    try {
      await this.dispatchSimpleSmtp({
        host,
        port,
        from,
        to: input.to,
        subject: input.subject,
        body: input.textBody,
      });
      return {
        delivered: true,
        mode: "SMTP",
        message: "Email delivered via configured SMTP relay.",
      };
    } catch (error) {
      logStructured("error", "email_delivery_failed", {
        to: input.to,
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        delivered: false,
        mode: "SMTP",
        message: "SMTP relay failed to accept message.",
      };
    }
  }

  private dispatchSimpleSmtp(params: {
    host: string;
    port: number;
    from: string;
    to: string;
    subject: string;
    body: string;
  }): Promise<void> {
    return new Promise((resolve, reject) => {
      const useDirectTls = params.port === 465;
      const socket: net.Socket = useDirectTls
        ? tls.connect({ host: params.host, port: params.port, timeout: 5000 })
        : net.createConnection({ host: params.host, port: params.port });

      socket.setTimeout(5000);
      const commands = [
        `EHLO ngelp.local\r\n`,
        `MAIL FROM:<${params.from}>\r\n`,
        `RCPT TO:<${params.to}>\r\n`,
        `DATA\r\n`,
        `From: ${params.from}\r\nTo: ${params.to}\r\nSubject: ${params.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${params.body}\r\n.\r\n`,
        `QUIT\r\n`,
      ];
      let step = 0;

      socket.on("data", (chunk) => {
        const line = chunk.toString("utf8");
        const code = Number(line.slice(0, 3));
        if (code >= 400) {
          socket.destroy();
          reject(new Error(`SMTP error ${line.trim()}`));
          return;
        }
        if (step < commands.length) {
          socket.write(commands[step]);
          step += 1;
        } else {
          socket.end();
          resolve();
        }
      });
      socket.on("timeout", () => {
        socket.destroy();
        reject(new Error("SMTP connection timed out"));
      });
      socket.on("error", (err) => reject(err));
    });
  }
}
