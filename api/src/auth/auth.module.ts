import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { MailDeliveryService } from "./mail-delivery.service";

@Module({
  controllers: [AuthController],
  providers: [AuthService, MailDeliveryService],
  exports: [AuthService, MailDeliveryService],
})
export class AuthModule {}
