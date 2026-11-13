export interface SmsMessage {
  to: string;
  templateCode: string; // provider template name for token messages, otherwise the SMS-xx code (informational)
  text: string;
  token?: string; // present => OTP-style template lookup
}
export interface SmsProvider {
  send(msg: SmsMessage): Promise<{ providerMessageId?: string }>;
}
export const SMS_PROVIDER = Symbol('SMS_PROVIDER');
